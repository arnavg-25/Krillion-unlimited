-- Fathom: online rooms for Puffer Party and Versus (SPEC.md §5).
--
-- The server owns every room's game state. It lives in room_state, which
-- no client can read: it holds things players must not see early (the
-- hidden fuse, answers before the reveal, future prompts). Clients get a
-- per-player view through the API and a "something changed" ping on the
-- Realtime broadcast channel room:<CODE>.

-- Rooms now host either mode.
update public.rooms set mode = 'versus' where mode not in ('party', 'versus');
alter table public.rooms
  add constraint rooms_mode_check check (mode in ('party', 'versus'));

-- Puffer Party allows up to 10 players; Versus up to 8 (enforced by the server).

create table public.room_state (
  room_id    uuid primary key references public.rooms (id) on delete cascade,
  -- Bumped on every write; writers compare-and-set on it.
  version    integer not null default 0,
  state      jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.room_state enable row level security;
-- No policies: only the server (service role) reads or writes it.
revoke all on public.room_state from anon, authenticated;
