# Deploy JobRadar on free plans

This guide prepares a personal portfolio deployment with one private owner. It requires a Git repository and accounts on [Vercel Hobby](https://vercel.com/docs/plans/hobby), [Render Free](https://render.com/docs/free) and [Neon Free](https://neon.com/pricing). Keep each account on its free plan and check the quoted cost before creating any resource. No VPS, purchased domain, paid disk or additional worker is required.

| Component | Location | Connection |
| --- | --- | --- |
| Next.js | Vercel, project root `frontend/` | Browsers use the dashboard origin for Google, logout and profile edits. Private server reads go to Render over HTTPS. |
| NestJS | One Render web service, root `backend/` | Handles authentication, ingestion, matching and the notification queue. |
| PostgreSQL | One Neon project | Stores vacancies, sessions, profile revisions and notifications. Only the backend needs database credentials. |
| Scraper | Owner's MacBook | Sends results directly to Render over HTTPS. No inbound connection to the laptop is required. |

After 15 minutes without incoming traffic [Render Free can sleep](https://render.com/docs/free). The next request can take about a minute. A sleeping instance cannot process queued notifications. Retries resume after wake-up. There is no always-on guarantee. Check the providers' usage dashboards for compute, storage, builds and transfer. A running notification worker polls PostgreSQL, which can increase [Neon compute usage](https://neon.com/pricing). Avoid synthetic keep-alive traffic.

## 1. Prepare the release

Run the [local checks](../README.md#verification) with synthetic credentials. Verify that local environment files, personal profiles and diagnostics stay out of Git. The production database starts empty. Do not run local data validators against it.

Choose the stable Vercel production hostname and the Render service name before entering credentials. Examples below use `https://my-jobs.vercel.app` and `https://my-api.onrender.com`. Substitute the assigned names everywhere. If a name changes after creation, update the configuration and redeploy before signing in. Never use a temporary preview domain for OAuth.

## 2. Create storage and owner credentials

1. Create a Neon Free PostgreSQL project near Frankfurt. Pick the same branch, role and database for [both connection strings](https://neon.com/docs/guides/prisma). Keep the encoded credentials intact. Replace the query strings with the exact options below. The runtime uses the pooled endpoint. Prisma migrations use the direct connection.
2. Create a Google OAuth web client and register exactly `https://my-jobs.vercel.app/api/v1/auth/google/callback`. For a client in testing, allow the owner account. Follow the [Google owner instructions](../backend/README.md#google-owner-sign-in) to obtain the stable subject.
3. Generate a fresh shared key with `openssl rand -hex 32`. Store it in Render and on the MacBook. Keep it separate from database passwords and local credentials.
4. Prepare a compact, private JSON profile based on [the example](../backend/matching-profile.example.json). On macOS, copy your existing profile to the clipboard with `node -p "JSON.stringify(require('./backend/matching-profile.local.json'))" | pbcopy` from the repository root. Paste it only into the Render secret field and clear the clipboard afterward.

## 3. Configure Render

Create a [Blueprint](https://render.com/docs/blueprint-spec) from [render.yaml](../render.yaml) at the repository root. Confirm one **Free** web service in Frankfurt. Enter the following values when prompted. The examples illustrate the format only.

| Render variable | Value |
| --- | --- |
| `DATABASE_URL` | `postgresql://USER:PASSWORD@ep-example-pooler.eu-central-1.aws.neon.tech/jobs?sslmode=verify-full` |
| `DATABASE_URL_UNPOOLED` | `postgresql://USER:PASSWORD@ep-example.eu-central-1.aws.neon.tech/jobs?sslmode=require` |
| `FRONTEND_URL` | `https://my-jobs.vercel.app` without a trailing slash |
| `GOOGLE_REDIRECT_URI` | `https://my-jobs.vercel.app/api/v1/auth/google/callback` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_OWNER_SUB` | The web client credentials and owner's subject |
| `INTERNAL_API_KEY` | The new 64-character lowercase hex key |
| `MATCHING_PROFILE_JSON` | The compact JSON object without surrounding shell quotes |

Leave `JOBS_READ_API_KEY`, `JOBRADAR_DEPLOYMENT` and `MATCHING_PROFILE_PATH` unset. Render supplies the port. Swagger, telemetry and notifications start disabled. Automatic deployments are off. Review changes before deploying a commit.

The build installs dependencies, generates Prisma Client and compiles NestJS. On each start, `npm run start:hosted` checks the environment, applies pending migrations through the direct URL, upserts the source registry and starts the API. A failed check stops startup before migration. The registry preserves enablement. On first initialization the backend inserts one profile in `owner_profiles`. Later starts preserve the saved row even if the bootstrap value changes. Keep a valid bootstrap value configured. Edit skills in the dashboard.

## 4. Configure Vercel

Import the repository with **Root Directory** set to `frontend`, Next.js defaults and the Hobby plan. Set these two variables for **Production** at build time and runtime, then deploy. Keep preview environments separate.

```dotenv
JOBRADAR_API_URL=/api/v1
JOBRADAR_INTERNAL_API_URL=https://my-api.onrender.com/api/v1
```

The [external rewrites](https://vercel.com/docs/rewrites) cover only `/auth/google`, `/auth/google/callback`, `/auth/logout` and `/profile` under `/api/v1`. The browser receives host-only secure cookies on the Vercel origin. Server Components forward only the session to the trusted backend. Never add Google, scraper, database, Observe or delivery secrets to Vercel. Rebuild after changing either URL.

## 5. Verify and start collection

1. Open `https://my-api.onrender.com/api/v1` to check routing and wake the backend. Verify that `/api/docs` returns 404 and unauthenticated `/api/v1/jobs` returns 401. The root greeting alone does not test storage.
2. Sign in on the stable Vercel URL. Check the empty dashboard, change a skill under Profile, reload, and verify the change after a backend restart. Sign out and confirm that private pages require a session.
3. On the MacBook, copy the [scraper template](scraper.env.example) to the ignored `scraper/.env.production`. Set the assigned Render URL and shared key. Keep local development credentials in their existing files. Run the following from the repository root in a shell without conflicting exported variables.

```sh
cp -n deploy/scraper.env.example scraper/.env.production
# Edit scraper/.env.production before running these commands.
npm --prefix scraper run build
cd scraper
node --env-file=.env.production dist/main.js plan
node --env-file=.env.production dist/main.js once DJINNI DOU
```

4. Keep notifications off for the first import. Verify the list, matching evidence and job details. A repeated import should update existing jobs without duplicating them.
5. Configure [Resend and/or Telegram](../backend/README.md#owner-notifications) in Render, then change `NOTIFICATIONS_ENABLED` to `true` in the Blueprint and deploy. Check provider requirements before opting in. Alerts apply to new eligible jobs at **50 or above**. Verify delivery on the next qualifying vacancy. Optional [Observe](../README.md#optional-telemetry) credentials belong only on the backend. Keep non-secret flags in the Blueprint consistent with Render settings.
6. To start scheduled collection, set `SCRAPER_SCHEDULER_ENABLED=true` in the MacBook production file and run `node --env-file=.env.production dist/main.js schedule` from `scraper/`. The template uses a 60-minute interval. Collection pauses while the MacBook sleeps or the process is stopped.

## Updates and recovery

Before changing the schema, take a private database backup and verify that it can be restored. Keep the scraper stopped during incompatible releases. Deploy the backend first and verify sign-in and database access before updating Vercel. If a release fails, inspect the failing step, keep notifications disabled during recovery and redeploy a compatible revision. Reverting an application deployment does not undo migrations. Never run a database reset against the hosted project.
