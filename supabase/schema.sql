-- NorthTech Desk: the visit store. Run once in Supabase > SQL editor (it is safe to run again).
-- Privacy: no IP addresses and no cookies. "visitor" is a one-way hash with a salt that changes every day (SAST),
-- so one person counts once per day and can't be followed across days.

create table if not exists public.events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  type text not null check (type in ('pv', 'brief')),
  path text not null default '/',
  source text not null default 'direct',
  ref text not null default '',
  campaign text not null default '',
  medium text not null default '',
  country text not null default '??',
  city text not null default '',
  device text not null default '',
  browser text not null default '',
  visitor text not null default ''
);
create index if not exists events_at_idx on public.events (at desc);
create index if not exists events_campaign_idx on public.events (campaign, at desc) where campaign <> '';

create table if not exists public.live_visitors (
  visitor text primary key,
  last_seen timestamptz not null default now()
);
create index if not exists live_visitors_seen_idx on public.live_visitors (last_seen desc);

create table if not exists public.salts (
  day date primary key,
  salt text not null
);

create table if not exists public.desk_kv (
  key text primary key,
  n integer not null default 0,
  expires timestamptz not null
);

-- Nobody but the server (service role) may read or write any of this.
alter table public.events enable row level security;
alter table public.live_visitors enable row level security;
alter table public.salts enable row level security;
alter table public.desk_kv enable row level security;
revoke all on public.events, public.live_visitors, public.salts, public.desk_kv from anon, authenticated;
-- The server's key (service_role) needs these even when "grant API access to new tables" is off.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.events, public.live_visitors, public.salts, public.desk_kv to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Everything the Desk shows for a range (1, 7, 30 or 90 days), in Johannesburg time, in one call.
create or replace function public.desk_stats(range_days int)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  z constant text := 'Africa/Johannesburg';
  today_l timestamp := date_trunc('day', now() at time zone z);
  start_l timestamp := today_l - make_interval(days => greatest(range_days, 1) - 1);
  today_t timestamptz := today_l at time zone z;
  start_t timestamptz := start_l at time zone z;
  yest_t timestamptz := (today_l - interval '1 day') at time zone z;
begin
  return jsonb_build_object(
    'liveNow', (select count(*) from live_visitors where last_seen > now() - interval '5 minutes'),
    'today', (select jsonb_build_object(
        'pv', count(*) filter (where type = 'pv'),
        'uv', count(distinct nullif(visitor, '')) filter (where type = 'pv'),
        'briefs', count(*) filter (where type = 'brief'))
      from events where at >= today_t),
    'yesterday', (select jsonb_build_object(
        'pv', count(*) filter (where type = 'pv'),
        'uv', count(distinct nullif(visitor, '')) filter (where type = 'pv'),
        'briefs', count(*) filter (where type = 'brief'))
      from events where at >= yest_t and at < today_t),
    'total', (select jsonb_build_object(
        'pv', count(*) filter (where type = 'pv'),
        'uv', count(distinct nullif(visitor, '')) filter (where type = 'pv'),
        'briefs', count(*) filter (where type = 'brief'))
      from events where at >= start_t),
    'series', case when range_days = 1 then (
        select coalesce(jsonb_agg(jsonb_build_object('label', to_char(h, 'HH24') || ':00', 'pv', coalesce(c.pv, 0), 'uv', coalesce(c.uv, 0)) order by h), '[]'::jsonb)
        from generate_series(today_l, today_l + interval '23 hours', interval '1 hour') h
        left join (
          select date_trunc('hour', at at time zone z) hh, count(*) pv, count(distinct nullif(visitor, '')) uv
          from events where type = 'pv' and at >= today_t group by 1
        ) c on c.hh = h)
      else (
        select coalesce(jsonb_agg(jsonb_build_object('label', to_char(d, 'MM-DD'), 'pv', coalesce(c.pv, 0), 'uv', coalesce(c.uv, 0)) order by d), '[]'::jsonb)
        from generate_series(start_l, today_l, interval '1 day') d
        left join (
          select date_trunc('day', at at time zone z) dd, count(*) pv, count(distinct nullif(visitor, '')) uv
          from events where type = 'pv' and at >= start_t group by 1
        ) c on c.dd = d)
      end,
    'pages', (select coalesce(jsonb_agg(jsonb_build_object('key', k, 'n', n) order by n desc), '[]'::jsonb) from (
        select path k, count(*) n from events where type = 'pv' and at >= start_t group by 1 order by 2 desc limit 12) x),
    'sources', (select coalesce(jsonb_agg(jsonb_build_object('key', k, 'n', n, 'briefs', b) order by n desc, b desc), '[]'::jsonb) from (
        select source k, count(*) filter (where type = 'pv') n, count(*) filter (where type = 'brief') b
        from events where at >= start_t group by 1 order by 2 desc, 3 desc limit 12) x),
    'referrers', (select coalesce(jsonb_agg(jsonb_build_object('key', k, 'n', n) order by n desc), '[]'::jsonb) from (
        select ref k, count(*) n from events where type = 'pv' and at >= start_t and ref not in ('', 'direct') group by 1 order by 2 desc limit 12) x),
    'campaigns', (select coalesce(jsonb_agg(jsonb_build_object('key', k, 'n', n, 'briefs', b) order by n desc, b desc), '[]'::jsonb) from (
        select campaign k, count(*) filter (where type = 'pv') n, count(*) filter (where type = 'brief') b
        from events where at >= start_t and campaign <> '' group by 1 order by 2 desc, 3 desc limit 20) x),
    'countries', (select coalesce(jsonb_agg(jsonb_build_object('key', k, 'n', n) order by n desc), '[]'::jsonb) from (
        select country k, count(*) n from events where type = 'pv' and at >= start_t group by 1 order by 2 desc limit 12) x),
    'devices', (select coalesce(jsonb_agg(jsonb_build_object('key', k, 'n', n) order by n desc), '[]'::jsonb) from (
        select device k, count(*) n from events where type = 'pv' and at >= start_t group by 1 order by 2 desc limit 6) x),
    'browsers', (select coalesce(jsonb_agg(jsonb_build_object('key', k, 'n', n) order by n desc), '[]'::jsonb) from (
        select browser k, count(*) n from events where type = 'pv' and at >= start_t group by 1 order by 2 desc limit 10) x),
    'feed', (select coalesce(jsonb_agg(f order by f.at desc), '[]'::jsonb) from (
        select type t, (extract(epoch from at) * 1000)::bigint "at", path, source, ref, campaign camp, medium med, country, city,
               device dev, browser br, left(visitor, 6) v
        from events order by events.at desc limit 40) f)
  );
end;
$$;
revoke all on function public.desk_stats(int) from anon, authenticated, public;
grant execute on function public.desk_stats(int) to service_role;

-- Housekeeping (run daily by pg_cron if enabled, or by the Desk's cron route): old presence rows and salts.
create or replace function public.desk_cleanup()
returns void language sql security definer set search_path = public as $$
  delete from live_visitors where last_seen < now() - interval '1 hour';
  delete from salts where day < (now() at time zone 'Africa/Johannesburg')::date - 2;
  delete from desk_kv where expires < now();
$$;
revoke all on function public.desk_cleanup() from anon, authenticated, public;
grant execute on function public.desk_cleanup() to service_role;

-- Threads token store (10 Dec 2026): see supabase/social.sql (run that file on an existing database).
create table if not exists public.desk_secrets (
  key text primary key,
  value text not null,
  issued_at timestamptz not null,
  env_hash text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.desk_secrets enable row level security;
revoke all on public.desk_secrets from anon, authenticated;
grant select, insert, update, delete on public.desk_secrets to service_role;
