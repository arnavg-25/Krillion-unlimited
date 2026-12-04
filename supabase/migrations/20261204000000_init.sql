-- Fathom: initial schema (SPEC.md §3)
--
-- Security model:
--   * RLS is on for every table.
--   * Points are decided server-side only. Clients can't insert plays or
--     room answers; the server writes them with the service role after scoring.
--   * The answer bank (answers, aliases) is not readable by clients, so
--     nobody can look up the gem or deep cuts ahead of time.
--   * Daily sets are readable only once their date has arrived (America/Chicago).

-- ---------------------------------------------------------------- types

create domain public.tier_key as text
  check (value in ('plankton', 'red_herring', 'shoal', 'rare_catch', 'deep_cut', 'leviathan'));

-- ---------------------------------------------------------------- profiles

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  username    text unique check (username ~ '^[a-z0-9_]{3,20}$'),
  avatar_fish text,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------- content

create table public.prompts (
  id                bigint generated always as identity primary key,
  text              text not null check (char_length(text) between 3 and 140),
  pack              text not null,
  difficulty        smallint not null default 2 check (difficulty between 1 and 3),
  is_daily_eligible boolean not null default true,
  created_at        timestamptz not null default now(),
  unique (pack, text)
);

create table public.answers (
  id             bigint generated always as identity primary key,
  prompt_id      bigint not null references public.prompts (id) on delete cascade,
  canonical      text not null check (char_length(canonical) between 1 and 80),
  seed_tier      public.tier_key not null,
  is_gem         boolean not null default false,
  is_red_herring boolean not null default false,
  unique (prompt_id, canonical),
  unique (id, prompt_id),
  check (not (is_gem and is_red_herring))
);

-- Exactly-one-gem is checked by scripts/validate-seed.ts; the DB enforces at most one.
create unique index answers_one_gem_per_prompt on public.answers (prompt_id) where is_gem;

create table public.aliases (
  id        bigint generated always as identity primary key,
  answer_id bigint not null,
  prompt_id bigint not null,
  alias     text not null check (char_length(alias) between 1 and 80),
  foreign key (answer_id, prompt_id) references public.answers (id, prompt_id) on delete cascade,
  unique (prompt_id, alias)
);

create index aliases_answer_id_idx on public.aliases (answer_id);

-- ---------------------------------------------------------------- daily sets

create table public.daily_sets (
  date       date primary key,
  prompt_ids bigint[] not null check (cardinality(prompt_ids) = 7),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- rooms (Versus)

create table public.rooms (
  id                   uuid primary key default gen_random_uuid(),
  -- 5 letters/digits with no ambiguous O/0/I/1
  code                 char(5) not null unique check (code ~ '^[A-HJ-NP-Z2-9]{5}$'),
  mode                 text not null default 'versus',
  settings             jsonb not null default '{}'::jsonb,
  prompt_ids           bigint[] not null default '{}',
  status               text not null default 'lobby' check (status in ('lobby', 'playing', 'finished')),
  host_id              uuid not null references auth.users (id) on delete cascade,
  current_prompt_index integer not null default 0,
  round_started_at     timestamptz,
  -- answers for prompt_index <= revealed_through are visible to all members
  revealed_through     integer not null default -1,
  created_at           timestamptz not null default now()
);

create table public.room_players (
  room_id      uuid not null references public.rooms (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 24),
  score        integer not null default 0,
  is_ready     boolean not null default false,
  joined_at    timestamptz not null default now(),
  primary key (room_id, user_id)
);

create index room_players_user_id_idx on public.room_players (user_id);

create table public.room_answers (
  room_id      uuid not null references public.rooms (id) on delete cascade,
  prompt_index integer not null check (prompt_index >= 0),
  user_id      uuid not null references auth.users (id) on delete cascade,
  raw_input    text not null default '' check (char_length(raw_input) <= 80),
  answer_id    bigint references public.answers (id) on delete set null,
  tier         public.tier_key,
  points       integer not null default 0,
  created_at   timestamptz not null default now(),
  primary key (room_id, prompt_index, user_id)
);

-- ---------------------------------------------------------------- plays

create table public.plays (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  prompt_id  bigint not null references public.prompts (id) on delete cascade,
  answer_id  bigint references public.answers (id) on delete set null,
  raw_input  text not null default '' check (char_length(raw_input) <= 80),
  tier       public.tier_key,            -- null = timeout / not on the chart
  points     integer not null default 0 check (points >= 0),
  mode       text not null check (mode in ('daily', 'unlimited', 'party', 'versus', 'archive')),
  daily_date date,                       -- set for daily + archive plays
  room_id    uuid references public.rooms (id) on delete set null,
  created_at timestamptz not null default now(),
  check ((mode in ('daily', 'archive')) = (daily_date is not null))
);

-- One daily play per user per prompt of a daily set. Unlimited/party: no limits.
create unique index plays_one_daily_per_prompt
  on public.plays (user_id, daily_date, prompt_id) where mode = 'daily';

create index plays_user_created_idx on public.plays (user_id, created_at desc);
create index plays_prompt_answer_idx on public.plays (prompt_id, answer_id);

-- Basic rate limit: max 1 scored submission per user per 2 seconds.
-- Party (pass-and-play on one device) is exempt: several players share one account.
create function public.enforce_play_rate_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.mode <> 'party' and exists (
    select 1 from public.plays p
    where p.user_id = new.user_id
      and p.mode <> 'party'
      and p.created_at > now() - interval '2 seconds'
  ) then
    raise exception 'rate_limited: one scored answer every 2 seconds'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger plays_rate_limit
  before insert on public.plays
  for each row execute function public.enforce_play_rate_limit();

-- ---------------------------------------------------------------- crowd stats

-- Per (prompt, answer) valid-play counts plus the prompt total. Aggregates only,
-- so it runs with the owner's rights to count every player's plays.
create view public.answer_stats
with (security_invoker = false) as
select
  p.prompt_id,
  p.answer_id,
  count(*)::integer as plays,
  (sum(count(*)) over (partition by p.prompt_id))::integer as prompt_total
from public.plays p
where p.answer_id is not null
group by p.prompt_id, p.answer_id;

-- ---------------------------------------------------------------- social

create table public.friendships (
  user_id    uuid not null references auth.users (id) on delete cascade,
  friend_id  uuid not null references auth.users (id) on delete cascade,
  status     text not null default 'pending' check (status in ('pending', 'accepted', 'blocked')),
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);

create index friendships_friend_id_idx on public.friendships (friend_id);

create table public.answer_suggestions (
  id         bigint generated always as identity primary key,
  prompt_id  bigint not null references public.prompts (id) on delete cascade,
  raw_input  text not null check (char_length(raw_input) between 1 and 80),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  resolved   boolean not null default false
);

create index answer_suggestions_open_idx on public.answer_suggestions (created_at) where not resolved;

-- ---------------------------------------------------------------- helpers

-- Membership check used by room policies. SECURITY DEFINER avoids RLS recursion
-- on room_players.
create function public.is_room_member(target_room uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.room_players rp
    where rp.room_id = target_room and rp.user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_room_member(uuid) from public;
grant execute on function public.is_room_member(uuid) to authenticated;

-- ---------------------------------------------------------------- RLS

alter table public.profiles           enable row level security;
alter table public.prompts            enable row level security;
alter table public.answers            enable row level security;
alter table public.aliases            enable row level security;
alter table public.daily_sets         enable row level security;
alter table public.rooms              enable row level security;
alter table public.room_players       enable row level security;
alter table public.room_answers       enable row level security;
alter table public.plays              enable row level security;
alter table public.friendships        enable row level security;
alter table public.answer_suggestions enable row level security;

-- profiles: any signed-in player can see usernames (friend search); edit only your own.
create policy "profiles readable by players" on public.profiles
  for select to authenticated using (true);
create policy "insert own profile" on public.profiles
  for insert to authenticated with check (id = (select auth.uid()));
create policy "update own profile" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- prompts: text is readable; answers/aliases have no client policies (server only).
create policy "prompts readable by players" on public.prompts
  for select to authenticated using (true);

-- daily sets: today and earlier only (America/Chicago).
create policy "past and current daily sets readable" on public.daily_sets
  for select to authenticated
  using (date <= (now() at time zone 'America/Chicago')::date);

-- plays: read your own. Inserts happen server-side after scoring.
create policy "read own plays" on public.plays
  for select to authenticated using (user_id = (select auth.uid()));

-- rooms + players: members only. Creating/joining goes through the server.
create policy "members read room" on public.rooms
  for select to authenticated using (public.is_room_member(id));
create policy "members read room players" on public.room_players
  for select to authenticated using (public.is_room_member(room_id));

-- room answers: your own any time; everyone's once that round is revealed.
create policy "members read revealed room answers" on public.room_answers
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (
      public.is_room_member(room_id)
      and prompt_index <= (select r.revealed_through from public.rooms r where r.id = room_id)
    )
  );

-- friendships: either side can see; requester creates pending; recipient accepts; either removes.
create policy "see own friendships" on public.friendships
  for select to authenticated
  using ((select auth.uid()) in (user_id, friend_id));
create policy "send friend request" on public.friendships
  for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'pending');
create policy "recipient answers request" on public.friendships
  for update to authenticated
  using (friend_id = (select auth.uid()))
  with check (friend_id = (select auth.uid()) and status in ('accepted', 'blocked'));
create policy "remove friendship" on public.friendships
  for delete to authenticated
  using ((select auth.uid()) in (user_id, friend_id));

-- answer suggestions: submit and see your own; admins review server-side.
create policy "submit suggestion" on public.answer_suggestions
  for insert to authenticated
  with check (user_id = (select auth.uid()) and resolved = false);
create policy "read own suggestions" on public.answer_suggestions
  for select to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------- grants

-- Signed-out visitors (anon role) get nothing; players use anonymous sign-in.
revoke all on all tables in schema public from anon;

-- Clients read crowd stats only through the server, not directly.
revoke all on public.answer_stats from anon, authenticated;
