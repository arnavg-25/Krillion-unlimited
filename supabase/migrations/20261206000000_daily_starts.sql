-- Phase 5: Daily Dive.
--
-- daily_starts records when the server first showed a player each daily
-- prompt, so refreshing the page can't restart the 25-second clock.
-- Written and read only by the server (service role): RLS is on and no
-- policy grants clients anything.

create table public.daily_starts (
  user_id    uuid not null references auth.users (id) on delete cascade,
  daily_date date not null,
  prompt_id  bigint not null references public.prompts (id) on delete cascade,
  started_at timestamptz not null default now(),
  primary key (user_id, daily_date, prompt_id)
);

alter table public.daily_starts enable row level security;

-- Daily plays are looked up per player and date when a run resumes.
create index plays_user_daily_idx on public.plays (user_id, daily_date) where mode = 'daily';
