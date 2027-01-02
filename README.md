# JobRadar

I’m building JobRadar for my own job search and as a portfolio project. I want to open one dashboard, see the vacancies I could realistically qualify for, understand why they match my experience and skills, and hear about new matches by email and Telegram.

JobRadar collects, stores and scores vacancies against a configurable candidate profile. A NestJS scraper normalizes vacancies from multiple providers and submits them to a backend that owns the PostgreSQL database. The read API exposes ranked vacancies and their details. After Google sign-in, the owner can search and compare vacancies, inspect the scoring evidence and edit skills in a responsive dashboard. Optional email and Telegram alerts link to new matches and the original listings.

The dashboard opens with **Newest first**. Choose a vacancy, compare the requirements and follow **Original listing** or a link under **Where to apply**. An **Opened** label follows each source link across devices. Applications take place on the original website. JobRadar does not infer that you submitted one.

## Stack and project layout

| Directory | Stack | Responsibility |
| --- | --- | --- |
| [scraper](scraper/) | TypeScript, NestJS 12, Axios, Cheerio, Zod | Fetch and normalize provider records, extract job attributes, deduplicate external IDs and coordinate collection through the internal API. |
| [backend](backend/) | TypeScript, NestJS 12, NestJS Observe, Swagger UI, OpenAPI 3.0.3, Prisma 7, PostgreSQL 17, Zod, Google Auth Library, Resend and Telegram Bot API | Authenticate the scraper, grant per-source leases and persist vacancies, skills and run results, and rank jobs with explainable scores. |
| [frontend](frontend/) | Next.js 16 App Router, React 19, Tailwind CSS 4, Base UI, Lucide React | Server-rendered dashboard, private vacancy links, streamed match breakdowns and a separate skill editor. |

Docker Compose can run PostgreSQL alone for development or the [complete local stack](#run-in-docker) with Node.js 26, automated migrations and persistent profile storage. The three apps have independent npm packages and lockfiles. Root npm scripts start local services, install dependencies and build the apps. Tests use Vitest with V8 coverage. The NestJS packages use Oxlint and the frontend uses ESLint.

## Free hosting

The [deployment guide](deploy/README.md) covers Vercel Hobby (Next.js), Railway Free (NestJS) and Neon Free (PostgreSQL). The [automatic scraper](deploy/README.md#automatic-collection) checks RSS every five minutes on the owner's MacBook. The GitHub Actions fallback targets a 20-minute interval. GitHub can delay or drop scheduled runs. An optional [Neon timer](deploy/README.md#external-timer) can dispatch the same workflow independently. In Railway, use one service rooted at `/backend`. Apply the settings from [`backend/railway.json`](backend/railway.json) directly in the service if the integration does not accept a config file. Google sign-in uses the stable Vercel domain. PostgreSQL preserves edited skills and pending notifications across restarts.

[Railway Free](https://docs.railway.com/pricing/free-plan) has a monthly usage allowance. The API can sleep when inactive. With alerts enabled, the server checks the queue at startup and after new or updated vacancies commit. An empty queue has no polling timer. The separate scraper watchdog schedules a check at the next possible silence deadline. Sleep can delay both a retry and an outage check until the next wake-up. Keep Observe disabled while measuring idle usage.

## What a collection does

Djinni and DOU are enabled on a freshly seeded database. Jobico (XML) and [Robota.ua](scraper/README.md#robotaua) (JSON search and full details) are opt-in. Work.ua remains disabled because the search page challenged direct HTTP requests. No browser or email access is required for collection.

The **Company careers** filter covers 70 employers across three direct websites and 67 employer-managed boards. These include Ideals, UFORCE, Sine Engineering, Apriorit, Developex and Gunzilla Games. The two dedicated Web3 employer feeds are separate.

Run [Check Web3.career](.github/workflows/web3-career-check.yml) manually from Actions on `main` to verify the live parser from a GitHub runner. The check uses public pages only and prints counts and error codes. It does not change the fallback schedule or production data.

Preview [Jobico, company careers and specialized Web3 boards](scraper/README.md#additional-sources) locally after installing dependencies. The Web3.career adapter reads missing descriptions from verified job pages and converts their original legacy or ISO publication timestamps to UTC. A change in date formatting alone cannot trigger a new alert.

```sh
npm --prefix scraper run diagnostics:live -- jobico careers web3_career find_web3
```

This reads public pages and writes private diagnostics under `scraper/diagnostics/`. It never invokes ingestion or delivery. The dashboard has a source filter for each feed. [Activation](deploy/README.md#activate-additional-sources) requires the current scraper and database registry. Initial inventory is silent for each of these feeds.

Two more opt-in sources cover [Web3 employers](scraper/README.md#web3-employers). Use **Ashby Web3** or **Lever Web3** in the dashboard source filter to see software roles from those employers. Use the Blockchain category for specialized roles. A frontend job at a blockchain company can still be classified as Frontend.

Preview both feeds locally with `npm --prefix scraper run diagnostics:live -- ashby_web3 lever_web3`. This saves snapshots under `scraper/diagnostics/` without writing to the API or sending alerts. Follow the [Web3 activation guide](deploy/README.md#activate-web3-boards) for scheduled imports. Each source starts with a silent inventory. Later new postings use the existing match and notification rules.

To preview Robota.ua without writing to the backend, run `npm --prefix scraper run diagnostics:live -- robota_ua` after installing dependencies. Follow the [activation guide](deploy/README.md#activate-robotaua) for scheduled collection. The first successful Robota.ua import is scored silently. Later new matches follow the usual notification rules.

For each requested source, the scraper checks local configuration and the backend registry, acquires a lease, and renews it during collection. It submits normalized jobs, counters and per-record issues. The backend uses the source and external ID to identify a vacancy and reports how many were created, updated or unchanged. A repeated completion for the same run and payload returns the original receipt. [Database schema](backend/prisma/schema.prisma) · [Scraper guide](scraper/README.md#run-the-scraper)

## How closed vacancies leave the dashboard

After successful scheduled imports, JobRadar [checks older postings](scraper/README.md#original-listing-checks) across all nine enabled integrations. A six-hour gap triggers verification. Djinni and DOU use inactive labels. Robota.ua supplies an activity flag. Jobico exposes a public lookup by slug. Web3 and employer pages require a confirmed closure or permanent removal. A missing search result, a date in the past or a 404 alone leaves the link visible. Other active links keep the vacancy visible. Once the last link closes, the card disappears. No records or notification history are deleted.

A returning posting with the same ID becomes visible again if it still matches the profile. Returning alone creates no new alert. A new ID or a publication date advanced by at least 24 hours follows the normal freshness and matching rules.

### Browse closed postings

Open **Archive** at [the local account page](http://localhost:3000/account?view=archive) to search confirmed closures. The default order is **Last closed**. Choose **Best match** for score order. The date records when JobRadar confirmed the closure. Matching exclusions still apply. A posting can appear in Archive while another board still accepts applications for the same vacancy.

Signing in from the archive returns you to the archive with default filters. Open a card or an old Telegram or email link to read the stored description, the source’s closure reason and **Publication history**. Only live alternatives appear under **Where to apply**. A returning posting leaves the archive and keeps its earlier history. The timeline includes first observations, confirmed closures, returns and publication dates advanced by at least 24 hours. Earlier renewals without recorded events cannot be reconstructed.

## Rank vacancies

Copy the [example profile](backend/matching-profile.example.json) to `backend/matching-profile.local.json`, enter your skills by career track, and set `MATCHING_PROFILE_PATH=matching-profile.local.json` in `backend/.env`. The local profile is ignored by Git. Add or remove skills in a track or in the shared list. Use one profile-wide `"skillLevels": {"React":"advanced"}` map for proficiency. For a Ukraine-based search, `REMOTE_OR_RELOCATION` hides explicit geographic conflicts and office-only or hybrid jobs without a relocation option. A missing library such as Pixi.js can lower a score without hiding the vacancy. Web React alone does not satisfy mandatory React Native experience. UiPath is a separate platform for automation roles. A choice of frontend frameworks counts once. Restart the backend after editing the file manually. The dashboard updates skills and scores directly. New observations are scored automatically. To apply the current profile to previously stored vacancies, run the following from the repository root with PostgreSQL running.

```sh
npm --prefix backend run build
npm --prefix backend run match:rescore
```

The command reports how many jobs it examined and updated. A second run with identical inputs leaves existing assessments in place. [Profile fields and scoring rules](backend/README.md#vacancy-matching)

## Receive vacancy alerts

After configuring matching and applying migrations, follow the [owner notification guide](backend/README.md#owner-notifications) to connect Resend, a private Telegram chat, or both. Use `backend/.env` locally or the Railway API service's private variables in production. Set `FRONTEND_URL` to the frontend origin reachable from your devices. Verify each destination before enabling `NOTIFICATIONS_ENABLED=true` and restarting the backend.

Alerts default to **50/100** and require a matching role or technology. An explicit work arrangement conflict suppresses an alert. A fresh match enters the queue immediately on collection. The same listing can trigger a new alert when its publication time advances by at least 24 hours. This compares the two source dates and adds no delivery delay. Old dated listings stay searchable without alerts. Enabling a channel does not backfill existing vacancies. Repeated imports and manual rescoring leave the notification history intact.

Telegram also reports [source outages and recovery](backend/README.md#source-alerts). Three consecutive failed or partial collections from one source trigger a single warning. The first full success closes the incident. These alerts use the existing private chat regardless of vacancy scores. To simulate them locally, run `npm --prefix backend run validate:source-alerts` after the database preparation below.

The [scraper watchdog](backend/README.md#automatic-scraper-monitoring) sends a separate Telegram warning after **60 minutes** without a result from either scheduled runner. One new automatic result triggers a recovery message. A manual import cannot hide a stalled schedule. An independent [Neon wake timer](deploy/README.md#watchdog-wake-timer) checks the public Railway API every 20 minutes so a sleeping instance can evaluate the deadline on restart.

For an offline check, build the backend and run `npm --prefix backend run validate:lease-acquisition` followed by `npm --prefix backend run validate:notifications` with the local database and baseline fixtures available. The validator imports a 50-point fixture over local HTTP after the worker goes idle, then repeats the import. It expects one delivery per channel and simulates both providers. See [configuration, retries and delivery status](backend/README.md#owner-notifications).

## Sign in as the owner

Configure the Google web client and owner subject in `backend/.env`, then follow the local setup below to apply the session migration. Open [JobRadar](http://localhost:3000), choose **Sign in with Google**, and use the configured owner account. The backend redirects you to the [dashboard](http://localhost:3000/account). Next.js reads the host-only owner cookie when rendering private routes. Use the same browser hostname for the frontend and API, such as `localhost` on ports 3000 and 4000. See [frontend configuration](frontend/README.md#local-development) for the optional internal API address. **Sign out** revokes the current session. The scraper and server-side read key work independently of Google sign-in. [Google configuration and verification](backend/README.md#google-owner-sign-in)

## Use the dashboard

1. **Vacancies** shows up to 12 active jobs per page. Matching hides explicit conflicts in occupation, core technology or experience from the dashboard and alerts. Jobs with missing evidence remain available. **Newest first** is the default. Choose **Best match** to rank by score. Submit a search with Enter, then narrow it by role, seniority, work format, source or minimum score. **50+ points** includes exactly 50. Changing filters leaves alert settings unchanged.
2. Select a vacancy to read the description, pay, work arrangements and language requirements. **Match breakdown** explains points for each criterion, missing skills and location restrictions. **Original listing** opens a single posting. When the same vacancy appears again, **Where to apply** lists the separate links and dates, including reposts on the same board. Choose **Open vacancy page** (expand icon) to open the private `/jobs/<id>` link in the same tab. Use Back to restore the selected vacancy and filters. If the session has expired, sign in to continue to the same vacancy. On a phone, open **Filters** to refine the search and **All vacancies** to return from a preview.
3. Open [Profile](http://localhost:3000/account/profile) to see every skill once under **All roles**. Search by name or filter by role. Each row shows the shared level and assigned roles. Choose **Add skill** or **Edit**, enter a name, select a level and choose one or more roles. Apply your edits and choose **Save & rescore** before leaving. Use a writable local profile or the hosted PostgreSQL profile. The backend recalculates existing scores without sending alerts. [Dashboard guide](frontend/README.md)
4. Open **Version history** to compare previous skill levels and roles with the current profile. **Load as draft** restores a complete snapshot for review. Use **Discard draft** to cancel or **Save & rescore** to persist it without sending alerts. JobRadar keeps the last 20 replaced profiles starting with the first change after the upgrade.
5. Open **Telegram deliveries** to review the latest 20 vacancy deliveries. Check the private chat before choosing **Review retry** and **Missing, retry once**. A lost acknowledgement may mean the message already arrived.
6. Open [Sources](http://localhost:3000/account/sources) to check the last full success and latest collection for each enabled board. Expand **Earlier runs** for Mac, GitHub Actions and manual attempts. Times use Kyiv time. **Refresh** reloads the snapshot without starting a scrape.

**Opened** records a click from the dashboard or the private vacancy page. **Opened 1/3** means two links in that group are still unmarked. A separate posting, a confirmed renewal or a reopening gives you a fresh link to check. Simply reading the preview leaves the label unchanged.

Matching publications share a card and count once toward pagination. **Updated** reflects the latest publication or discovery in that group. Choose **Newest first** to surface new links. Filtering by one board keeps all matching application links visible. A new eligible source ID can trigger another email and Telegram message, even on the same board. Refreshing a known ID only triggers another alert for a fresh publication whose timestamp has advanced by at least 24 hours.

The dashboard and profile share custom select menus. Use the arrow keys to move through an open menu, Enter to choose and Escape to cancel. The dashboard URL retains the submitted filters, sort, page and selected vacancy. The dark interface uses neon-red accents. A compact list starts at 320 CSS pixels, portrait tablets can show two cards per row and wider screens display the list and preview side by side. Typography and controls scale up for high-resolution displays.

## Check service health

Open **Sources** to see the time since the last automatic result, API uptime, resident memory, PostgreSQL database size and query time. **Low volume** highlights three unusually small successful runs on a full feed. [Reading the indicators](frontend/README.md#source-health) explains the sample window and cache exceptions. The [external watchdog](deploy/README.md#external-timer) checks public routing, anonymous API access controls and the dashboard sign-in page independently of the scraper. Its logs are separate from vacancy alerts.

Use provider dashboards for monthly allowances. The measurements on **Sources** describe a single process and database at the time of the request. They cannot determine a hosting invoice.

## Browse vacancies through the API

Start the backend as described below. Set `JOBS_READ_API_KEY` in `backend/.env` to a separate 64-character lowercase hex value generated with `openssl rand -hex 32`, then restart the backend. From the repository root, the following request uses that server-side credential to retrieve five active React vacancies in score order.

```sh
(cd backend && node --env-file=.env --input-type=module -e '
  const response = await fetch("http://localhost:4000/api/v1/jobs?q=React&pageSize=5", {
    headers: { Authorization: "Bearer " + process.env.JOBS_READ_API_KEY }
  });
  console.log(response.status, await response.json());
')
```

Add `view=archive` to the list query for confirmed closures. Use an item's `id` at `GET /api/v1/jobs/:id` for its original listing, description, skills and matching explanation. The read key belongs on the server. [Vacancy API reference](backend/README.md#vacancy-read-api)

## Explore the API

With the local backend running, open [Swagger UI](http://localhost:4000/api/docs) or download the [OpenAPI JSON](http://localhost:4000/api/docs/openapi.json). The five sections cover service status, Google authentication, vacancies, the matching profile and the internal scraper contract. The scraper is a CLI client with no HTTP listener.

Open **Service** and execute `GET /api/v1` for a public smoke check. For private reads, sign in through [JobRadar](http://localhost:3000) in the same browser and try `GET /api/v1/jobs` with `pageSize=5`. Keep credentials private. Requests sent through **Try it out** use the running API and can modify data.

Set `SWAGGER_ENABLED=false` in `backend/.env` or the local stack's `.env.stack` and restart to disable both endpoints. Production mode defaults to disabled. The loopback Compose stack explicitly enables documentation. [Deployment and verification](backend/README.md#api-documentation)

## Run in Docker

From the repository root, use Docker with Compose, npm and OpenSSL. On first setup, copy [the template](.env.example) to `.env.stack` and set `POSTGRES_PASSWORD`, `INTERNAL_API_KEY` and `JOBS_READ_API_KEY`. Run `openssl rand -hex 32` separately for each value. Keep this ignored file private. Keep the database password consistent with the initialized volume.

For dashboard access, set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `GOOGLE_OWNER_SUB` in `.env.stack`. Register `http://localhost:4000/api/v1/auth/google/callback` as the Google redirect URI. Without these settings, the sign-in page loads, but login is disabled. App-specific `.env` files stay outside the images.

```sh
npm run stack:up
npm run stack:plan
```

Open [JobRadar](http://localhost:3000). The [stack](compose.stack.yml) waits for PostgreSQL, applies migrations, seeds sources, then waits for the API and Next.js. Only the API and web ports bind to host loopback. If those ports are occupied, change `JOBRADAR_API_PORT` or `JOBRADAR_WEB_PORT`, update the Google callback if needed and rerun `npm run stack:up`. Always use the same browser hostname for both services.

The stack starts with its own empty database and a writable copy of the example matching profile. Edit skills under **Profile**. The database and the profile both survive `npm run stack:down`. This stack leaves your host profile and development database on port 5433 untouched. Email, Telegram and scheduled scraping are disabled. The plan command only lists settings and sources.

To collect real listings on demand after startup, run the following command. It contacts Djinni and DOU and writes to the stack database.

```sh
docker compose --env-file .env.stack -f compose.stack.yml run --build --rm --no-deps scraper once djinni dou
```

Use `npm run stack:build` to build all images without starting services. Run `docker compose --env-file .env.stack -f compose.stack.yml logs migrate backend frontend` to diagnose startup.

## Run locally

Use Node.js 26, npm and Docker with Compose. The commands below start in the repository root. The default Compose database is for local development and listens on `127.0.0.1:5433`.

### 1. Install and preview

```sh
npm run install:all
cp -n scraper/.env.example scraper/.env
npm --prefix scraper run build
npm --prefix scraper run start:prod -- plan
```

The plan lists registered and locally enabled sources without contacting providers or the backend.

### 2. Configure storage and authentication

Create `backend/.env` with the values below. Generate a local key with `openssl rand -hex 32` and replace the placeholder with that same value in both `backend/.env` and `scraper/.env`. Keep these files local.

```dotenv
DATABASE_URL=postgresql://jobradar:jobradar_dev@localhost:5433/jobradar?schema=public
PORT=4000
FRONTEND_URL=http://localhost:3000
INTERNAL_API_KEY=<generated-key>
```

The scraper example sets `API_URL=http://localhost:4000/api/v1`, enables Djinni and DOU locally and leaves scheduling disabled. Both the local allowlist and the backend source row must enable a provider. [Scraper configuration](scraper/.env.example)

```sh
npm run db:up
(
  cd backend || exit 1
  npx --no-install prisma generate --config prisma7.config.ts
  npx --no-install prisma migrate deploy --config prisma7.config.ts
  npm run db:seed
)
npm run dev
```

The seed creates missing sources and preserves existing enablement settings. Leave the dev command running. Open [the frontend](http://localhost:3000) or [the backend smoke endpoint](http://localhost:4000/api/v1).

### 3. Collect and inspect vacancies

In a second terminal, run a one-shot collection. Omit the source arguments to collect all locally configured providers.

```sh
npm --prefix scraper run start:prod -- once djinni dou
```

Look for `scrape.source.committed` with the backend run ID and persistence counts. To inspect the newest stored vacancies directly in the local database, run the following from the repository root.

```sh
docker compose exec postgres psql -U jobradar -d jobradar -c \
  'SELECT s.name AS source, j.title, j.company, j.url FROM jobs j JOIN sources s ON s.id = j."sourceId" ORDER BY j."firstSeenAt" DESC LIMIT 10'
```

For a standalone timer without the Mac agent or GitHub fallback, set `SCRAPER_SCHEDULER_ENABLED=true` and `SCRAPE_INTERVAL_MINUTES` in `scraper/.env`, then run `npm --prefix scraper run start:prod -- schedule`. The first collection starts after the configured interval. Ctrl+C drains the active run. To stop the development database and retain its volume, use `npm run db:down`.

## Optional telemetry

Only the backend runs [NestJS Observe](backend/README.md#observability). The `jobradar-backend` service reports HTTP traces, process metrics and committed collection results for all providers. The scraper needs no Observe account or credentials. It keeps [local diagnostics](scraper/README.md#observability) for attempts that never reach the backend.

Leave reporting off for local development. To opt in with the existing project, set `OBSERVE_ENABLED=true` in `backend/.env` alongside `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET`, then restart the backend. For Docker use `BACKEND_OBSERVE_ENABLED`, `BACKEND_OBSERVE_APP_KEY` and `BACKEND_OBSERVE_APP_SECRET` in `.env.stack` and rerun `npm run stack:up`. Missing or placeholder credentials stop an explicitly enabled server. Keep secrets out of Git and image builds.

After building both NestJS apps, run `npm run test:observe` from the root to verify redaction, collection metrics and scraper isolation with a local collector and synthetic keys. For hosted delivery, follow the [Railway verification steps](deploy/README.md#verify-alerts-and-telemetry).

## Verification

Run after local setup. The hosting test checks compiled startup validation and builds the frontend with synthetic production URLs. Rebuild normally before running Playwright so it uses the local fixture.

```sh
npm --prefix backend run build
npm run test:hosting
npm run build
for app in backend scraper frontend; do
  (cd "$app" && npm run lint && npx --no-install tsc --noEmit && npm run test:cov) || exit 1
done
npm --prefix backend run validate:openapi
npm --prefix backend run test:e2e
npm --prefix scraper run test:e2e
(cd frontend && npx playwright install chromium)
npm --prefix frontend run test:e2e
npm run test:observe
npm run test:containers
```

The container test uses ports 43187 and 43188, synthetic credentials and a unique Compose project. It checks migration, Swagger delivery, telemetry credential isolation, source discovery, private server rendering, file persistence after recreating the stack, and PostgreSQL profile initialization, restart and conflict handling. It also builds the default Railway image and validates its migration tooling offline. It removes its own images, containers and volumes on completion.

The project requires 100% statement, branch, function and line coverage of its production code. The frontend uses Vitest, jsdom and React Testing Library to check rendering and interactions. All three apps have separate end-to-end suites. Playwright checks private server rendering, loading, error recovery, navigation and the production UI at 16 viewport sizes from 320×568 through 5120×2880 against a loopback API fixture. [Browser setup and screenshots](frontend/README.md#browser-tests)

Snapshot validators also require the local `scraper/diagnostics/jobico-final-baseline/` directory, which Git ignores. With the three providers’ raw and normalized fixtures present, run `npm --prefix scraper run validate:pipeline` to replay all 575 vacancies offline. For the HTTP integration check, run `npm --prefix backend run validate:lease-acquisition` first and then `npm --prefix scraper run validate:backend-api-integration`. These checks use the separate local database `jobradar_lease_test` on port 5433 and must run sequentially. The integration check simulates lost replies after a commit and verifies the replay against PostgreSQL. Run the remaining backend `validate:*` scripts sequentially between these two checks. Use only the local database for validation.
