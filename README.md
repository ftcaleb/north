# north · NorthTech Desk

The private, live dashboard for northtech.africa: who is on the site now, where visits come from (platform, post
campaign), pages, countries, devices, enquiries from the lead sheet, Instagram/Facebook post numbers, Google Search
Console and speed. Same design language as the-studio (graphite underwater, glass cards; styles/tokens.css is a copy).

## How it works
- northtech.africa (the-studio) mounts `components/ui/Beacon.tsx`, which posts each page view (and a 30 s heartbeat)
  to this app's `/api/collect`. Cookieless; the IP address is never stored, only a one-way hash with a daily salt.
- Visits are stored in Supabase (project "north"); `supabase/schema.sql` creates the tables and `desk_stats()`.
- The page polls `/api/stats` every 5 s and `/api/sources` every 5 min (Meta, lead sheet, Search Console, PageSpeed,
  each cached server-side).
- Everything except `/login`, `/api/login` and `/api/collect` needs the Desk password (signed httpOnly cookie).

## Setup
1. Supabase: run `supabase/schema.sql` in the SQL editor.
2. Vercel project "north": add the variables in `.env.example` (never commit real values).
3. the-studio (Vercel): set `NEXT_PUBLIC_DESK_COLLECT_URL=https://<north domain>/api/collect` and redeploy.
4. Lead sheet: paste the-studio's `docs/leads/Code.gs` into the sheet's Apps Script and deploy a new version.

## Develop
`npm install`, `npm run dev`, `npm run typecheck`, `npm run build`.
