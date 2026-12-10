# Social views + comments (10 Dec 2026)

What's new on the Desk:

- **views · socials**: all-time and 30-day views per platform (Instagram, Facebook, Threads). TikTok, X and LinkedIn show "not connected (posted via Buffer)".
- **posts · last 30 days**: date, platform, first line of the caption, views, likes, comments, site visits, enquiries, link. Newest first; the three with the most views are marked "top".
- **comments · socials**: comments on the last 20 Instagram posts, 20 Facebook Page posts and 20 Threads posts, unanswered first. Click one for three suggested replies (built in, no AI), edit, press send, then confirm "Post this reply publicly on …?". Nothing is posted without that click.

Where the numbers come from (checked against the live accounts on 10 Dec 2026):

- Instagram: `/{media}/insights?metric=views,reach,likes,comments,saved,shares,total_interactions` (works with the new Page token).
- Facebook: `/{page}/posts` + `/{post}/insights?metric=post_media_view` (views). `post_impressions_unique`, `post_impressions` and video `total_video_views` are refused for this Page, so they're not used. Likes = reactions, comments from the post's summary.
- Threads: `/me/threads` (reposts of other people's posts left out) + `/{id}/insights?metric=views,likes,replies,…`.
- Cached about 10 minutes (Next's fetch cache); comments 3 minutes (cleared after you send a reply).

## 1. Add in Vercel (north > Settings > Environment Variables)

| name | value |
| --- | --- |
| `THREADS_TOKEN` | the long-lived Threads user token (threads_basic, threads_manage_insights, threads_read_replies, threads_manage_replies) |

`META_PAGE_TOKEN`, `META_PAGE_ID` and `META_IG_USER_ID` stay as they are. Redeploy after adding it.

## 2. Run once in Supabase (SQL editor, project "north")

The SQL is in `supabase/social.sql`:

```sql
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
```

Why: Threads tokens last 60 days. When the token is more than 20 days old the Desk renews it
(`refresh_access_token`) and keeps the new one here, with when it was issued. `THREADS_TOKEN` is the fallback, and a
new token pasted in Vercel wins over the stored one. Without this table the Desk still works, but says the token can't
renew itself and you'd paste a fresh one every 60 days. (`desk_kv` already exists for the login lock, so this is a
separate table.) Tokens are never logged or sent to the page, and error text is scrubbed of anything token-like.

## 3. How to test

1. After the redeploy, open the Desk. **views · socials** should show real numbers for Instagram, Facebook and Threads
   (on 10 Dec: Instagram 437, Facebook 38, Threads 2 views all time). The connections card shows Threads as live.
2. In Supabase, `select key, issued_at, updated_at from desk_secrets;` should show one `threads_token` row after the
   first load (don't select `value`).
3. Comments: post a test comment on one of our Instagram posts from another account, wait ~3 minutes (or reload), it
   appears first with "need a reply". Click it, pick a suggestion, edit, press send, then "yes, post it". The reply shows
   under the comment on Instagram and the comment moves to answered. Same for Facebook and a Threads reply.
4. Replies are only sent by `POST /api/comments/reply` (Desk login + same-origin check).
