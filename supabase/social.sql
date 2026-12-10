-- North Desk, 10 Dec 2026: where the Threads token lives once it has renewed itself.
-- Run once in Supabase > SQL editor (project "north"). Safe to run again.
--
-- Threads tokens last 60 days. When the stored token is more than 20 days old the Desk swaps it for a fresh one
-- (graph.threads.net/refresh_access_token) and saves it here with the time it was issued. THREADS_TOKEN in Vercel is the
-- fallback; env_hash remembers which THREADS_TOKEN the stored one grew from, so pasting a new one in Vercel wins.
-- (desk_kv already exists for the login lock with a different shape, so this is its own table.)

create table if not exists public.desk_secrets (
  key text primary key,
  value text not null,
  issued_at timestamptz not null,
  env_hash text not null default '',
  updated_at timestamptz not null default now()
);

-- Nobody but the server (service role) may read or write it.
alter table public.desk_secrets enable row level security;
revoke all on public.desk_secrets from anon, authenticated;
grant select, insert, update, delete on public.desk_secrets to service_role;
