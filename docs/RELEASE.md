# Releasing Twins Locs Arena safely

A plain-English guide to "staging" (where you try changes) and "production"
(the real salon site) for this app.

## What production is today

- **Host:** Cloudflare Workers. The app is everything in `cf/`: shop, bookings,
  client portal and the staff Operations Hub.
- **Address:** https://www.twinslocsarena.com (also reachable on its
  `*.workers.dev` address, because `workers_dev = true` in `cf/wrangler.toml`).
- **Data:** Cloudflare D1 database `twins-locs-arena` (binding `DB`) and R2 bucket
  `twins-locs-arena-files` (binding `FILES`: photos, receipts, documents, nightly
  backups). Both are named in `cf/wrangler.toml`.
- **Deploys today:** by hand from your computer: `cd cf && npm run deploy`.
- **Old Netlify app:** the files at the repo root (`index.html`, `netlify/`,
  `netlify.toml`) are the earlier version. If that Netlify site is still online,
  it serves the whole repository as files (`publish = "."`), this guide included.
  Check in Netlify and delete the site if it is no longer used.

## What staging will be

A second Worker, `twins-locs-arena-staging`, with its **own** D1 database and R2
bucket, reached on its `workers.dev` address (or `staging.twinslocsarena.com`).
`develop` is deployed there; `main` is deployed to production.

## One-time setup (owner)

1. **GitHub:** create a `develop` branch from `main` (branch list → New branch).
   Dependabot opens its update PRs against `develop`, so it must exist.
2. **GitHub → Settings → Branches → Add rule** for `main`: require a pull request
   and require the `checks` status to pass.
3. **Cloudflare, from `cf/` on your computer:**
   - `npx wrangler d1 create twins-locs-arena-staging` (note the database id it prints)
   - `npx wrangler r2 bucket create twins-locs-arena-files-staging`
4. **Add the staging block** below to `cf/wrangler.toml` with that database id
   (a small PR to `develop`). Then:
   - `npx wrangler d1 execute twins-locs-arena-staging --remote --file=./schema.sql --env staging`
   - apply `migrations/0001-gallery.sql` and `migrations/0002-service-photos.sql`
     the same way
   - secrets: `npx wrangler secret put SESSION_SECRET --env staging`, and the same
     for `OWNER_SETUP_CODE` and `OWNER_EMAIL`. Use **different** values from
     production. Do not set `CALLMEBOT_*`; use a test `RESEND_API_KEY` and your
     own `NOTIFY_EMAIL`, so staging never messages real clients.
   - `npx wrangler deploy --env staging`, open the staging address, create the
     owner account with the staging setup code.
5. **Cloudflare dashboard (optional, for automatic deploys):** Workers & Pages →
   `twins-locs-arena` → Settings → Builds → connect the GitHub repo, root
   directory `cf`, production branch `main`. Check in Cloudflare's docs how to
   deploy `develop` with `--env staging`; until then deploy staging by hand.

### Staging block for `cf/wrangler.toml`

Named environments do not inherit bindings or vars, so they are repeated. Check
against Cloudflare's wrangler docs before deploying (especially that `routes`,
`triggers` and `assets` behave as commented).

```toml
[env.staging]
name = "twins-locs-arena-staging"
workers_dev = true
routes = []            # never take over the real domain

[env.staging.triggers]
crons = []             # no nightly jobs / reminder emails from staging

[[env.staging.d1_databases]]
binding = "DB"
database_name = "twins-locs-arena-staging"
database_id = "<id printed by wrangler d1 create>"

[[env.staging.r2_buckets]]
binding = "FILES"
bucket_name = "twins-locs-arena-files-staging"

[env.staging.vars]
SITE_NAME = "Twins Locs Arena (staging)"
SITE_ORIGIN = "https://twins-locs-arena-staging.<your-subdomain>.workers.dev"
SUPPORT_PHONE_1 = "+254 113 394402"
SUPPORT_PHONE_2 = "+254 741 569288"
SUPPORT_EMAIL = "support@twinslocsarena.com"
SALES_EMAIL = "sales@twinslocsarena.com"
BOOKINGS_EMAIL = "bookings@twinslocsarena.com"
NOTIFY_FROM = "Twins Locs Arena <no-reply@twinslocsarena.com>"
```

Handy scripts to add to `cf/package.json` at the same time:
`"deploy:staging": "wrangler deploy --env staging"` and
`"db:init:staging": "wrangler d1 execute twins-locs-arena-staging --remote --env staging --file=./schema.sql"`.

## Before merging this branch (`claude/staging-and-safety`)

Nothing to set. What changes for people:
- Signing up with an email that already has an account (for example one made
  with Google) is refused; they sign in with Google or use "Forgot password".
- The client portal shows only visits linked to the account (or made with its
  email once the email is verified), never by phone number.
- Staff still on a temporary password can only change it; the hub refuses
  everything else until they do.

## Everyday flow

1. Make a branch from `develop` (e.g. `feature/new-service`). Open a pull request
   into `develop`; the `checks` workflow runs the tests.
2. Merge, then `cd cf && npx wrangler deploy --env staging`. Try it on staging:
   book a session, place an order, sign in to the portal and the hub.
3. When happy: back up (next section), open a pull request `develop` → `main`,
   merge, then `cd cf && npm run deploy`.

## Backups

- Automatic: every night at 02:17 UTC the app writes a JSON copy of the main
  tables to R2 `backups/<date>.json` (kept 30 days; passwords stripped). It is in
  the same bucket as the live files, so also keep your own copy.
- Before every release, and always before a database change:
  `cd cf && npx wrangler d1 export twins-locs-arena --remote --output=backup-YYYY-MM-DD.sql`
  Keep the file private (it holds client details); never commit it.

## Rolling back

- **Code:** `cd cf && npx wrangler rollback` (or Cloudflare dashboard → Workers →
  `twins-locs-arena` → Deployments → pick the last good one). Then fix forward.
- **Data:** D1 Time Travel can restore the database to a past minute:
  `npx wrangler d1 time-travel restore twins-locs-arena --timestamp=<time>`
  (check how far back your plan allows), or re-import your `.sql` export.
- Note: `migrations/0002-service-photos.sql` adds a column and cannot be undone
  without rebuilding the table, so back up before any similar change.
