# TagInbox

A bilingual GitHub and ClickUp inbox with a personal planner built with the Next.js App Router, strict TypeScript, Tailwind, Radix Dialog and Supabase. It turns GitHub and ClickUp tags into tasks, next to the ones you add yourself. GitHub **sign-in** is separate from the GitHub **connection** that reads tags. The connections are optional: without their settings, the app is a manual planner.

## Daily workflow

- **Home** puts overdue work first, oldest first, followed by today and up to three further sprint picks. A source item appears once. Dates use the calendar in Settings. An unresolved GitHub request, mention, assignment or review before today is overdue. Approvals are informational. ClickUp uses due dates and unhandled tags. A task can be due today and already overdue because of an earlier tag. Completed and snoozed work never counts as late.
- **GitHub** groups pending requests, feedback on your PRs (including approvals, changes and inline discussions without a mention), issues and remaining mentions. Follow the title to the source. The inbox uses one current card per issue or PR. Submitted requests, closed items and merged PRs leave the active feed. Existing planner entries remain available.
- **ClickUp → Sprints** discovers lists with “sprint” in the list or folder name, ignoring case. It starts with the newest list, “ready for dev” and your assignments. Select multiple lists and statuses or switch to unassigned or everyone. The server pages through subtasks and closed statuses too. Use **Add to my tasks** to save an individual result. Changing sprint filters or switching list/card layout saves your preferences to your account.
- **Refresh** (R) checks both sources and rereads the sprint selection. It skips the automatic cooldown but honors locks and API backoff. The header reports each source separately. Background tag sync continues every minute in a visible tab.
- **My tasks** contains the original planner, including manual ordering, snoozing and labels. Use / to search the current inbox or planner.

## Local preview

Use Node 22.21 or a compatible newer LTS release. Run from this directory.

```sh
npm ci
TAGINBOX_DEMO=true npm run dev -- --hostname 127.0.0.1
```

Open [the preview](http://127.0.0.1:3000). It works only on localhost or 127.0.0.1 with both Supabase variables unset. The preview uses fictional tasks and stores changes in localStorage under `taginbox-preview-v2`. Clear that key to reset. It has no authentication, server persistence or account isolation. Do not enter confidential data. Leave preview disabled on any deployment.

## Connect Supabase

1. Create a Supabase project in an approved region. In the SQL Editor, run [the initial migration](supabase/migrations/0001_planner.sql) once in a fresh project. It creates profiles and todos with authenticated grants, ownership policies and cascading deletes. Alternatively apply the migration using the Supabase CLI against a linked, empty project.
2. Copy `.env.example` to `.env.local`. Set `SUPABASE_URL` to the project API URL and `SUPABASE_PUBLISHABLE_KEY` to its publishable key. Do not use a service role key. Set `APP_ORIGIN` to the exact browser origin with no trailing slash, e.g. `http://localhost:3000` locally. Keep `TAGINBOX_DEMO=false`. Restart the server after changes.
3. In Authentication → URL Configuration, set Site URL to the application origin. Allow the exact callback `http://localhost:3000/auth/callback` locally and `https://YOUR-HOST/auth/callback` for production. Use HTTPS in production, do not wildcard preview domains. Use the configured hostname when signing in.
4. Enable email signup. Keep the standard magic link template using the Supabase confirmation URL. Open the link in the same browser that requested it. Only the latest sign-in attempt is active. Built-in email delivery is restricted to project members and currently two messages per hour. Configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) before inviting others. With [Resend](https://resend.com/pricing), verify an owned sending domain and add its DNS records. Enter SMTP details in Supabase, never in client code. Free limits are 100/day and 3,000/month. Set appropriate Auth rate limits before opening registration.
5. Create a [GitHub OAuth App](https://github.com/settings/developers) named TagInbox Login. Homepage is your app origin. Authorization callback is `https://PROJECT-REF.supabase.co/auth/v1/callback` for hosted Supabase. Copy the exact callback displayed by the [GitHub provider](https://supabase.com/docs/guides/auth/social-login/auth-github) in Supabase. Enable GitHub there and enter the client ID and secret **there only**. Use the default email scope `user:email`. No repo scopes or webhooks. Organization access for capture is a separate future registration.
6. Run `npm run dev`. Test email signup, GitHub sign-in, a task save, reload, sign-out and a second account in an isolated browser profile. Confirm the second account sees an empty list. Verify changes persist across sign-in. If an email link fails, request a fresh link in the same browser and check redirect allowlists and SMTP delivery.

## Deploy to Vercel

1. Create the Supabase project and run the migration (steps 1 and 2 of Connect Supabase).
2. [Import this repository](https://vercel.com/new/import?s=https://github.com/MohamedOubouabdellah1/taginbox). Keep the detected Next.js settings.
3. Add `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` for Production, then deploy. Do not set `TAGINBOX_DEMO`.
4. In Supabase, set the Site URL to the production address and allow `https://YOUR-HOST/auth/callback`.
5. Optionally set `APP_ORIGIN` to the exact HTTPS address, with no trailing slash, and redeploy. Without it, the app uses `VERCEL_PROJECT_PRODUCTION_URL`, which requires access to system environment variables in the project settings.

Sign-in works only on the production address, not on preview deployments. Vercel's [Hobby plan](https://vercel.com/docs/plans/hobby) is free; check its [fair use terms](https://vercel.com/docs/limits/fair-use-guidelines) before any commercial use.

## Connect GitHub and ClickUp

Replace `YOUR-HOST` with the production hostname.

1. Run [the second migration](supabase/migrations/0002_connections.sql) in the Supabase SQL Editor, after the first. Then run [0003_inbox.sql](supabase/migrations/0003_inbox.sql) before deploying the inbox. Existing installations through 0002 need only 0003. Keep the existing encryption key and server variables.
2. Add these server variables, for Production only: `SUPABASE_SECRET_KEY` (Supabase, API Keys, Secret key), `TOKEN_ENCRYPTION_KEY` (`openssl rand -base64 32`) and `CRON_SECRET` (`openssl rand -hex 32`). Never prefix them with `NEXT_PUBLIC_`.
3. **Personal tokens.** Open **Connections** and use the token links. Paste each value only into its password field, then choose **Check and connect**. Verify the login and sync time. If access expires, use **Reconnect**.
   - Prefer a [fine-grained GitHub token](https://github.com/settings/personal-access-tokens/new?name=TagInbox&issues=read&pull_requests=read). Choose one owner and the repositories to follow. Grant read-only **Issues** and **Pull requests**, with automatic read-only **Metadata**. If you need multiple owners or the organization blocks fine-grained access, the [classic repo token](https://github.com/settings/tokens/new?scopes=repo&description=TagInbox) also grants write access. TagInbox only reads GitHub data.
   - Use a [ClickUp personal token](https://app.clickup.com/settings/apps) starting with `pk_`. ClickUp offers no read-only token. The only ClickUp writes are for TagInbox's own webhooks.
   - Working tokens with sufficient access need no renewal. Revoke unused tokens at the provider. For personal tokens skip to step 6.
4. **GitHub App (read-only).** [Register one](https://github.com/settings/apps/new) with callback `https://YOUR-HOST/api/connect/github/callback`, setup URL `https://YOUR-HOST/?connections=open`, webhook `https://YOUR-HOST/api/webhooks/github` and a webhook secret. Permissions: Issues and Pull requests, read-only. Events: Issues, Issue comment, Pull request, Pull request review, Pull request review comment. Make it public so that owners of other accounts can install it. Set `GITHUB_APP_SLUG` (the name in its URL), `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` and `GITHUB_WEBHOOK_SECRET`. The app sees only repositories whose owner installed it.
   - **Without the owner's installation:** register a classic [OAuth App](https://github.com/settings/applications/new) with the same callback instead, and leave `GITHUB_APP_SLUG` and `GITHUB_WEBHOOK_SECRET` empty. GitHub has no read-only scope for private repositories, so its `repo` scope also permits writing, though TagInbox only reads. There are no webhooks: tags arrive with the next sync.
5. **ClickUp app.** As a workspace owner or admin, [create an app](https://app.clickup.com/settings/apps) with redirect URL `https://YOUR-HOST/api/connect/clickup/callback`. Set `CLICKUP_CLIENT_ID` and `CLICKUP_CLIENT_SECRET`. ClickUp has no read-only access; TagInbox writes only its own webhooks, which it creates by itself.
6. Redeploy, open **Connections** in the sidebar and connect.

Webhooks deliver tags within seconds. A sync also runs every minute while the app is open, and once a day from Vercel. To catch up more often, enable `pg_cron` and `pg_net` in Supabase, then run:

```sql
select cron.schedule('taginbox-sync', '*/5 * * * *', $$
 select net.http_get(
  url := 'https://YOUR-HOST/api/cron',
  headers := '{"Authorization":"Bearer YOUR_CRON_SECRET"}'::jsonb,
  timeout_milliseconds := 60000)
$$);
```

Behaviour and limits:

- One task per issue or ClickUp task. A new tag updates it, and reopens it if it was done. A deleted task returns only with a new tag. Your own tags are ignored.
- Your title, due date and priority edits last until that field changes at the source. Placement is always yours.
- Initial tag history starts 14 days before connection. Pending GitHub reviews are searched without an age cutoff. If the timeline lacks a request timestamp, the PR creation date is used. Existing GitHub connections replay discovery from the initial history window on upgrade. ClickUp allows about 100 requests a minute, so each tag sync checks comments on at most 60 ClickUp tasks and a busy workspace imports over several syncs.
- GitHub team mentions are not detected. A ClickUp assignment found by the catch-up, not the webhook, does not say who made it.
- Tokens are encrypted with AES-256-GCM in a table that browsers cannot read. Every item is read with the user's own token, so a tag never reveals something its owner cannot open. Disconnecting deletes the token and webhooks and keeps the tasks.

## Alternative: Netlify

[Netlify explicitly permits commercial projects on Free](https://www.netlify.com/blog/introducing-netlify-free-plan/). Its [Next.js adapter](https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/) supports App Router. Use the project directory as the site root, Node 22, Next.js framework detection and `npm run build`. Keep the default adapter and publish directory. Configure the four environment settings for the production runtime and build. Do not use static export. Register the final HTTPS hostname in Supabase before testing. Keep company code and work data private and obtain approval for hosting and processing first.

This route has not been live-tested. [Free includes 300 credits per month](https://www.netlify.com/pricing/pro-vs-free/). Production deployments cost 15 credits each, with traffic and compute also [metered](https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/how-credits-work/). Exhaustion pauses sites. [Supabase Free](https://supabase.com/pricing) includes 500 MB database storage, 50,000 MAUs and 5 GB egress. Projects may pause after a week without activity. A sending domain may cost money. Verify current quotas and terms before going live.

For a portable Node deployment, use `npm ci`, `npm run build`, then `npm start` behind HTTPS. Avoid logging cookies, request bodies, magic links or callback query strings. Keep authenticated API responses out of shared caches.

## Planning behavior

- No date or due later this week goes to This week. Today includes urgent, due today and overdue tasks. The rest go to Later. Explicit placement persists through edits. Use Move to → Automatic to clear it.
- Dates are calendar days in the selected time zone. Snoozes are instants. The form rejects ambiguous and nonexistent times during DST transitions. A sleeping tab updates on focus and the planner checks the date every 15 seconds. An unfinished Today task carries over without a scheduled job.
- Drag the left grip in manual order, or use Move up/down in the actions menu. Ranking is shared between views. A label view shows unfinished, awake tasks. Search includes completed and snoozed items. This is local task search, not teammate discovery.
- Press N to add, / to search, Ctrl/Cmd+K for commands, J/K to select, Enter to edit, Space to complete or reopen, M to move, S to snooze and ? for shortcuts. Use Settings to change language, first weekday, time zone and appearance. Task text remains as written.
- The saved time indicates the last successful load or write in this browser. Reload to see another device's changes. Version checks reject stale task writes. Simultaneous settings edits use the last successful write.

## Verification

```sh
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run e2e
```

Alternatively set `CHROME_BIN` to an installed Chrome executable instead of downloading Chromium. Playwright uses loopback ports 3407–3409 and a temporary browser profile. It tests both the local preview and server routes with simulated Supabase responses. PostgreSQL tests run the actual migration in PGlite with simulated Supabase roles and auth.uid(). These are separate tests. They do not certify live SMTP, GitHub authorization, hosted PostgREST or hosting limits.

Supabase Auth manages GitHub authorization. The application exchanges the PKCE code on the server and discards provider credentials. Only the verifier and Supabase application session tokens use HttpOnly cookies. The data API uses the signed-in user's access token, checks request origin and owner on writes, and relies on PostgreSQL RLS. Profiles and todos are removed when the auth user is deleted. Self-service account deletion, abuse hardening and production monitoring are future work.
