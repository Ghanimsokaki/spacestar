-- Spacestar cloud saves and leaderboard.
-- Run this once in the Supabase SQL editor (or apply it as a migration).

-- One save per player. Row Level Security keeps every save private to its owner.
create table if not exists public.spacestar_saves (
  user_id uuid primary key references auth.users (id) on delete cascade,
  commander text not null default 'Commander' check (char_length(commander) between 1 and 24),
  data jsonb not null check (pg_column_size(data) < 600000),
  saved_at bigint not null default 0,          -- client clock (ms), used to pick the newest copy
  updated_at timestamptz not null default now()
);

alter table public.spacestar_saves enable row level security;

drop policy if exists "spacestar: read own save" on public.spacestar_saves;
create policy "spacestar: read own save" on public.spacestar_saves
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "spacestar: insert own save" on public.spacestar_saves;
create policy "spacestar: insert own save" on public.spacestar_saves
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "spacestar: update own save" on public.spacestar_saves;
create policy "spacestar: update own save" on public.spacestar_saves
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "spacestar: delete own save" on public.spacestar_saves;
create policy "spacestar: delete own save" on public.spacestar_saves
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Public leaderboard: anyone can read it, players can only write their own row.
create table if not exists public.spacestar_leaderboard (
  user_id uuid primary key references auth.users (id) on delete cascade,
  commander text not null check (char_length(commander) between 1 and 24),
  kills integer not null default 0 check (kills >= 0),
  waves integer not null default 0 check (waves >= 0),
  ships integer not null default 0 check (ships >= 0),
  updated_at timestamptz not null default now()
);

alter table public.spacestar_leaderboard enable row level security;

drop policy if exists "spacestar: leaderboard is public" on public.spacestar_leaderboard;
create policy "spacestar: leaderboard is public" on public.spacestar_leaderboard
  for select to anon, authenticated using (true);

drop policy if exists "spacestar: insert own score" on public.spacestar_leaderboard;
create policy "spacestar: insert own score" on public.spacestar_leaderboard
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "spacestar: update own score" on public.spacestar_leaderboard;
create policy "spacestar: update own score" on public.spacestar_leaderboard
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create index if not exists spacestar_leaderboard_kills_idx on public.spacestar_leaderboard (kills desc);
