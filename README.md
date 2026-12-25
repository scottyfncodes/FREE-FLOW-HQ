# Free Flow HQ

Less paperwork. More flow. The business operating system for Free Flow Gutters: lead, estimate, proposal, approval, schedule, job, invoice, payment and review request, with nothing typed twice.

| Module | Where |
| --- | --- |
| GutterQuote | Estimates and proposals: `/estimates`, customer link `/p/<token>` |
| GutterCalc | `src/lib/calc.ts`, fed by the price book: `/pricebook` |
| GutterOps | Pipeline, customers, schedule, jobs, invoices |
| GutterVision | Color previews on a house photo: `/vision` |
| GutterGrowth | Follow-ups on Today, message templates, `/numbers` |

## How it fits together

Next.js (App Router), Postgres. Photos go to a private Vercel Blob store when one is connected, otherwise into Postgres. No ORM, UI kit or CSS framework.

- `db/migrations` is the schema. Every business table has an `org_id`, composite foreign keys that can't point at another company, and row-level security. The app connects as `ffhq_app`, which has no way around those rules.
- `src/server` holds the business rules. `src/actions` is the only way to change anything: each action checks sign-in, role and input, then runs in one transaction scoped to one company.
- An estimate keeps its own copy of the prices and rates it was made with, so changing the price book never changes an old quote.
- A blank price, cost or rate means "not set". It is shown as missing and never counted as zero.
- Messages open in the owner's own Messages or Mail app. The app never contacts a customer by itself.
- Roles: **owner**, **office** (everything but business settings and invites) and **crew** (schedule and jobs, no dollar figures).

### Visit counts

HaveAnApp Pulse counts visits as `free-flow-hq`: anonymous, no cookies, production only. `src/components/pulse.tsx` puts it on the sign-in page and the signed-in app. The demo, invite links and the pages customers open never load it. A new route with a secret in its address needs a mask there; `tests/unit/pulse.test.ts` fails until it has one.

## Run it locally

Needs Node 22 and a local Postgres with a `postgres` superuser (password from `PGPASSWORD`, default `postgres`).

```sh
npm install
npm run db:local                                       # creates ffhq_dev and .env.local
node --env-file=.env.local scripts/invite.mjs "My Gutters" # one-time link to open a company
npm run dev
```

`DEMO_MODE=1` turns a deployment into the public demo: each visitor gets a private sandbox of made-up data that is deleted after two days. Use a separate database for it.

## Test it

```sh
npm test                          # calculations with known answers, workflow and tenant isolation
npm run build && npm run test:e2e # the whole business on an iPhone screen, then break-in attempts
```

The browser test needs Playwright (`npm i --no-save playwright` if it isn't installed).

## Deploy

On Vercel, set `DATABASE_URL_OWNER` (the database owner), `DATABASE_URL` (same host and database, user `ffhq_app`, a password you choose). Optionally connect a **private** Blob store for photos; without one they are kept in the database. Production builds run pending migrations first, which also creates the `ffhq_app` role with that password. See `.env.example`.

Open the first company with a one-time link:

```sh
DATABASE_URL_OWNER=… npm run invite -- "Free Flow Gutters" https://your-site free-flow-gutters
```

The last word is optional and puts artwork from `db/brand` on the new company's paperwork.
