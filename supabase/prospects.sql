-- North Desk Prospects, 12 Dec 2026: businesses we could help, what we found, what we sent, and who never to contact.
-- Run once in Supabase > SQL editor (project "north"). Safe to run again.
--
-- prospects          one row per business (domain is unique; businesses with no website are unique by name + city)
-- prospect_signals   why a business showed up: a site check, a tender, a job post, an Instagram profile, added by hand
-- prospect_messages  every email or DM drafted or sent, with its tracking key
-- suppression        addresses, domains and numbers we never contact again (opt-outs, bounces). Never cleared.

create table if not exists public.prospects (
  id bigint generated always as identity primary key,
  name text not null default '',
  domain text unique,
  website text not null default '',
  email text not null default '',
  phone text not null default '',
  whatsapp text not null default '',
  instagram text not null default '',
  city text not null default '',
  sector text not null default '',
  source text not null default 'manual',
  source_url text not null default '',
  status text not null default 'new'
    check (status in ('new', 'checked', 'shortlisted', 'drafted', 'sent', 'replied', 'meeting', 'won', 'later', 'not_fit', 'do_not_contact')),
  score int,
  reasons jsonb not null default '[]'::jsonb,
  audit jsonb,
  checked_at timestamptz,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists prospects_nosite_key on public.prospects (lower(name), lower(city)) where domain is null;
create unique index if not exists prospects_instagram_key on public.prospects (lower(instagram)) where instagram <> '';
create index if not exists prospects_status_score on public.prospects (status, score desc);
create index if not exists prospects_unchecked on public.prospects (checked_at nulls first, created_at);

create table if not exists public.prospect_signals (
  id bigint generated always as identity primary key,
  prospect_id bigint not null references public.prospects(id) on delete cascade,
  kind text not null check (kind in ('site_check', 'no_website', 'tender', 'job_post', 'instagram', 'comment', 'manual', 'search')),
  detail text not null default '',
  url text not null default '',
  found_at timestamptz not null default now()
);
create index if not exists prospect_signals_prospect on public.prospect_signals (prospect_id);

create table if not exists public.prospect_messages (
  id bigint generated always as identity primary key,
  prospect_id bigint not null references public.prospects(id) on delete cascade,
  channel text not null check (channel in ('email', 'instagram', 'whatsapp', 'linkedin')),
  subject text not null default '',
  body text not null default '',
  status text not null default 'draft' check (status in ('draft', 'queued', 'sent', 'failed', 'skipped')),
  track_key text unique,
  thread_id text not null default '',
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists prospect_messages_prospect on public.prospect_messages (prospect_id);

create table if not exists public.suppression (
  value text primary key, -- a lower-case email, domain or phone number in +27 form
  kind text not null check (kind in ('email', 'domain', 'phone', 'instagram')),
  reason text not null default '',
  added_at timestamptz not null default now()
);

-- Replies and calls (part 3): how warm a prospect is, what they said, and how often we tried to call.
alter table public.prospects add column if not exists heat text not null default '' check (heat in ('', 'hot', 'warm', 'later', 'out'));
alter table public.prospects add column if not exists last_reply text not null default '';
alter table public.prospects add column if not exists replied_at timestamptz;
alter table public.prospects add column if not exists call_attempts int not null default 0;
create index if not exists prospects_heat on public.prospects (heat, replied_at desc) where heat <> '';

-- Settings the Desk changes (sending on/off and the daily cap, the comment-to-DM switch). Sending starts OFF.
create table if not exists public.prospect_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
insert into public.prospect_settings (key, value) values
  ('sending', '{"mode": "off", "cap": 5, "pauseFrom": "2026-12-19", "pauseUntil": "2027-01-04"}'::jsonb),
  ('comment_dm', '{"auto": false, "keyword": "SITE"}'::jsonb)
on conflict (key) do nothing;

-- Businesses marked "not a fit" that were never contacted are removed after 90 days (keep only data we use).
create or replace function public.prospects_cleanup() returns void language sql security definer as $$
  delete from public.prospects p
  where p.status = 'not_fit' and p.created_at < now() - interval '90 days'
    and not exists (select 1 from public.prospect_messages m where m.prospect_id = p.id and m.status = 'sent');
$$;

-- Nobody but the server (service role) may read or write any of it.
alter table public.prospects enable row level security;
alter table public.prospect_signals enable row level security;
alter table public.prospect_messages enable row level security;
alter table public.suppression enable row level security;
alter table public.prospect_settings enable row level security;
revoke all on public.prospects, public.prospect_signals, public.prospect_messages, public.suppression, public.prospect_settings from anon, authenticated;
grant select, insert, update, delete on public.prospects, public.prospect_signals, public.prospect_messages, public.suppression, public.prospect_settings to service_role;
revoke all on function public.prospects_cleanup() from anon, authenticated;
