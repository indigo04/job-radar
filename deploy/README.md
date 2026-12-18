# Deploy JobRadar on free plans

This guide prepares a personal portfolio deployment with one private owner. It requires a Git repository and accounts on [Vercel Hobby](https://vercel.com/docs/plans/hobby), [Railway Free](https://docs.railway.com/pricing/free-plan) and [Neon Free](https://neon.com/pricing). Keep each account on its free plan and check the quoted cost before creating any resource. No VPS, purchased domain, paid disk or additional worker is required.

| Component | Location | Connection |
| --- | --- | --- |
| Next.js | Vercel, project root `frontend/` | Browsers use the dashboard origin for Google, logout and profile edits. Private server reads go to Railway over HTTPS. |
| NestJS | One Railway web service, root `backend/` | Handles authentication, ingestion, matching and the notification queue. |
| PostgreSQL | One Neon project | Stores vacancies, sessions, profile revisions and notifications. Only the backend needs database credentials. |
| Scraper | Owner's MacBook | Sends results directly to Railway over HTTPS. No inbound connection to the laptop is required. |

### Resource limits

The [Railway Free plan](https://docs.railway.com/pricing/free-plan) includes a monthly usage allowance and 0.5 GB RAM per service. Check the plan and remaining allowance in the workspace. A new account can start on a time-limited trial. Select Free when the trial ends. Limited Trial accounts may restrict outbound access to Neon. Check connectivity before enabling the scraper. If usage runs out, services stop until the next cycle.

An idle container can sleep after 5–10 minutes without outbound traffic. PostgreSQL also has a [compute allowance](https://neon.com/pricing). The notification worker drains committed deliveries, then stops querying an empty queue. It resumes on startup, after new jobs commit or when a pending retry becomes due. Sleep may postpone a timer until the next startup. Leave telemetry disabled initially because periodic exports can prevent idle sleep. Avoid synthetic keep-alives.

## 1. Prepare the release

Run the [local checks](../README.md#verification) with synthetic credentials. Verify that local environment files, personal profiles and diagnostics stay out of Git. The production database starts empty. Do not run local data validators against it.

Use the stable Vercel production hostname and the generated public Railway hostname. Examples below use `https://my-jobs.vercel.app` and `https://my-api.up.railway.app`. Substitute the assigned names everywhere. If a name changes after creation, update the configuration and redeploy before signing in. Never use a temporary preview domain for OAuth.

## 2. Create storage and owner credentials

1. Reuse the existing JobRadar database. For a new installation, create a Neon Free PostgreSQL project near Frankfurt. Pick the same branch, role and database for [both connection strings](https://neon.com/docs/guides/prisma). Keep the encoded credentials intact. Replace the query strings with the exact options below. The runtime uses the pooled endpoint. Prisma migrations use the direct connection.
2. Create a Google OAuth web client and register exactly `https://my-jobs.vercel.app/api/v1/auth/google/callback`. For a client in testing, allow the owner account. Follow the [Google owner instructions](../backend/README.md#google-owner-sign-in) to obtain the stable subject.
3. Generate a fresh shared key with `openssl rand -hex 32`. Store it in Railway and on the MacBook. Keep it separate from database passwords and local credentials.
4. Prepare a compact, private JSON profile based on [the example](../backend/matching-profile.example.json). On macOS, copy your existing profile to the clipboard with `node -p "JSON.stringify(require('./backend/matching-profile.local.json'))" | pbcopy` from the repository root. Paste it only into the Railway secret field and clear the clipboard afterward.

## 3. Configure Railway

1. Select a free workspace and create an empty project with one empty service. Connect the GitHub repository and select `main`. Stage configuration changes together before starting the first deployment. Keep the frontend and scraper out of this service.
2. Set **Root Directory** to `/backend`. If the integration accepts **Config File**, specify [`/backend/railway.json`](../backend/railway.json) relative to the repository root. If it rejects the file, use the service settings below. The Docker build uses the backend's default final stage. Leave the start command unset, use a single replica and enable sleeping when idle.

   | Service setting | Value |
   | --- | --- |
   | Dockerfile path relative to the service root | `Dockerfile` |
   | Pre-deploy command | `npm run migrate:hosted` |
   | Health check path and timeout | `/api/v1`, 120 seconds |
   | Restart policy | On failure, up to 3 retries |

   Keep these settings in sync with the JSON file. If the service is pinned to a commit, update the pin explicitly on the next release. A push to `main` alone will leave the pinned backend unchanged.
3. In **Networking**, generate a public domain for the API. Railway assigns a `*.up.railway.app` hostname. Use this exact hostname on Vercel and the MacBook. Do not use a private Railway hostname. If Vercel assigns a different production URL, update the two frontend URLs below and the Google client together.
4. Enter the following variables in the Railway service. Keep credentials out of the repository, logs and browser bundle. Use the production environment only.

| Railway variable | Value |
| --- | --- |
| `DATABASE_URL` | `postgresql://USER:PASSWORD@ep-example-pooler.eu-central-1.aws.neon.tech/jobs?sslmode=verify-full` |
| `DATABASE_URL_UNPOOLED` | `postgresql://USER:PASSWORD@ep-example.eu-central-1.aws.neon.tech/jobs?sslmode=require` |
| `FRONTEND_URL` | `https://my-jobs.vercel.app` without a trailing slash |
| `GOOGLE_REDIRECT_URI` | `https://my-jobs.vercel.app/api/v1/auth/google/callback` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_OWNER_SUB` | The web client credentials and owner's subject |
| `INTERNAL_API_KEY` | The new 64-character lowercase hex key |
| `MATCHING_PROFILE_JSON` | The compact JSON object without surrounding shell quotes |
| `SWAGGER_ENABLED`, `OBSERVE_ENABLED`, `NOTIFICATIONS_ENABLED` | Set each to `false` for the initial deployment |
| `NOTIFICATION_MIN_SCORE` | `50` |

Leave `JOBS_READ_API_KEY`, `JOBRADAR_DEPLOYMENT`, `MATCHING_PROFILE_PATH` and `PORT` unset. The image sets `NODE_ENV=production`. Railway supplies the port.

5. Review the [deployment configuration](https://docs.railway.com/reference/config-as-code). The [pre-deploy command](https://docs.railway.com/deployments/pre-deploy-command) is `npm run migrate:hosted`. It validates configuration before making changes, applies pending migrations through the direct connection and seeds the five sources through the pool. Existing enablement settings survive. Verify the deploy logs and the `/api/v1` health check.
6. On a normal start, the container runs `node dist/main.js`. The first boot initializes `owner_profiles` from the bootstrap value. Keep a valid bootstrap value configured. Edit skills in the dashboard. Later boots preserve the saved row.

## 4. Configure Vercel

Import the repository with **Root Directory** set to `frontend`, Next.js defaults and the Hobby plan. Set these two variables for **Production** at build time and runtime, then deploy. Keep preview environments separate.

```dotenv
JOBRADAR_API_URL=/api/v1
JOBRADAR_INTERNAL_API_URL=https://my-api.up.railway.app/api/v1
```

The [external rewrites](https://vercel.com/docs/rewrites) cover only `/auth/google`, `/auth/google/callback`, `/auth/logout` and `/profile` under `/api/v1`. The browser receives host-only secure cookies on the Vercel origin. Server Components forward only the session to the trusted backend. Never add Google, scraper, database, Observe or delivery secrets to Vercel. Rebuild after changing either URL.

## 5. Verify and start collection

1. Open `https://my-api.up.railway.app/api/v1` to check routing and wake the backend. Verify that `/api/docs` returns 404 and unauthenticated `/api/v1/jobs` returns 401. The root greeting alone does not test storage.
2. Sign in on the stable Vercel URL. Check the empty dashboard, change a skill under Profile, reload, and verify the change after a backend restart. Sign out and confirm that private pages require a session.
3. On the MacBook, copy the [scraper template](scraper.env.example) to the ignored `scraper/.env.production`. Set the assigned Railway URL and shared key. Keep local development credentials in their existing files. Run the following from the repository root in a shell without conflicting exported variables.

```sh
cp -n deploy/scraper.env.example scraper/.env.production
# Edit scraper/.env.production before running these commands.
npm --prefix scraper run build
cd scraper
node --env-file=.env.production dist/main.js plan
node --env-file=.env.production dist/main.js once DJINNI DOU
```

4. Keep notifications off for the first import. Verify the list, matching evidence and job details. Railway Free assigns the region. Check that each collection finishes within the backend transaction deadline, especially when the service and Neon are far apart. A repeated import should update existing jobs without duplicating them.
5. Configure [Resend and/or Telegram](../backend/README.md#owner-notifications) in Railway, then set `NOTIFICATIONS_ENABLED=true` in the service variables and deploy. Check provider requirements before opting in. Alerts apply to new eligible jobs at **50 or above**. Verify delivery on the next qualifying vacancy. Optional [Observe](../README.md#optional-telemetry) credentials belong only on the backend.
6. To start scheduled collection, set `SCRAPER_SCHEDULER_ENABLED=true` in the MacBook production file and run `node --env-file=.env.production dist/main.js schedule` from `scraper/`. The template uses a 60-minute interval. Collection pauses while the MacBook sleeps or the process is stopped.

## Updates and recovery

Before changing the schema, take a private database backup and verify that it can be restored. Keep the scraper stopped during incompatible releases. Deploy the backend first and verify sign-in and database access before updating Vercel. If a release fails, inspect the failing step, keep notifications disabled during recovery and redeploy a compatible revision. Reverting an application deployment does not undo migrations. Never run a database reset against the hosted project.
