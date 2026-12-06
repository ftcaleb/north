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
  Public files (images, fonts) pass the guard (`proxy.ts` matcher).
- The bell (`components/Notify.tsx`): new visitors, site enquiries, new leads, new IG/FB posts and connections going
  down or back, worked out in the browser from what the page already loads. Read state lives in this browser only
  (localStorage `nt-desk-notify-v1`). Pop-ups while open; optional desktop alerts; polling slows to 30 s in the background.
- Platform icons: `SocialIcon` in `components/bits.tsx`.
- The login background (`components/Caustic.tsx`) is northtech.africa's home-page footer light, the-studio's
  `components/graphics/specimens/caustic.ts` shader copied as is; `public/graphics/caustic-wide-*.avif` is its still.

- Phones: under 720px the tables become cards and the header stacks; the page can't pan sideways (overflow-x clip),
  fields are 16px (iOS Safari zooms smaller ones), safe areas respected (viewport-fit=cover).
- "all site visits": Vercel Web Analytics for the-studio (since 28 Nov 2026), `lib/sources/vercel.ts` + `/api/vercel`,
  following the Desk's range. Needs `VERCEL_TOKEN` (a token scoped to the-studio project); it uses the web-analytics
  endpoints Vercel's dashboard uses, which aren't in the documented API.

## Connections (Google Cloud project `northtech-desk`, account caleb19scott@gmail.com)
- PageSpeed: API key `north-desk-pagespeed` (PageSpeed API only) in `PAGESPEED_API_KEY`.
- Search Console: service account `north-desk-search@northtech-desk.iam.gserviceaccount.com`, a Restricted user on
  `sc-domain:northtech.africa`; its JSON key in `GSC_SERVICE_ACCOUNT_JSON`.
- Meta: the never-expiring Page token autopost uses, in `META_PAGE_TOKEN` (no insights scopes, so FB numbers and IG
  views/reach show "—"; likes and comments show).

## Setup
1. Supabase: run `supabase/schema.sql` in the SQL editor.
2. Vercel project "north": add the variables in `.env.example` (never commit real values).
3. the-studio (Vercel): set `NEXT_PUBLIC_DESK_COLLECT_URL=https://<north domain>/api/collect` and redeploy.
4. Lead sheet: paste the-studio's `docs/leads/Code.gs` into the sheet's Apps Script and deploy a new version.

## Develop
`npm install`, `npm run dev`, `npm run typecheck`, `npm run build`.
