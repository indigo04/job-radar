# Deploy JobRadar on free plans

This guide prepares a personal portfolio deployment with one private owner. It requires a Git repository and accounts on [Vercel Hobby](https://vercel.com/docs/plans/hobby), [Railway Free](https://docs.railway.com/pricing/free-plan) and [Neon Free](https://neon.com/pricing). Keep each account on its free plan and check the quoted cost before creating any resource. No VPS, purchased domain, paid disk or additional worker is required.

| Component | Location | Connection |
| --- | --- | --- |
| Next.js | Vercel, project root `frontend/` | Browsers use the dashboard origin for Google, logout and profile edits. Private server reads go to Railway over HTTPS. |
| NestJS | One Railway web service, root `backend/` | Handles authentication, ingestion, matching and the notification queue. |
| PostgreSQL | One Neon project | Stores vacancies, sessions, profile revisions and notifications. Only the backend needs database credentials. |
| Scraper | Owner's MacBook and GitHub Actions | Sends results directly to Railway over HTTPS. No inbound connection to the laptop is required. |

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

5. Review the [deployment configuration](https://docs.railway.com/reference/config-as-code). The [pre-deploy command](https://docs.railway.com/deployments/pre-deploy-command) is `npm run migrate:hosted`. It validates configuration before making changes, applies pending migrations through the direct connection and seeds the ten sources through the pool. Existing enablement settings survive. Verify the deploy logs and the `/api/v1` health check.
6. On a normal start, the container runs `node dist/main.js`. The first boot initializes `owner_profiles` from the bootstrap value. Keep a valid bootstrap value configured. Edit skills in the dashboard. Later boots preserve the saved row.

## 4. Configure Vercel

Import the repository with **Root Directory** set to `frontend`, Next.js defaults and the Hobby plan. Set these two variables for **Production** at build time and runtime, then deploy. Keep preview environments separate.

```dotenv
JOBRADAR_API_URL=/api/v1
JOBRADAR_INTERNAL_API_URL=https://my-api.up.railway.app/api/v1
```

The [external rewrites](https://vercel.com/docs/rewrites) cover only `/auth/google`, `/auth/google/callback`, `/auth/logout`, `/profile`, `/profile/history`, `/profile/telegram` and `/profile/opened` under `/api/v1`. The browser receives host-only secure cookies on the Vercel origin. Server Components forward only the session to the trusted backend. Never add Google, scraper, database, Observe or delivery secrets to Vercel. Rebuild after changing either URL.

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
5. Configure [Resend and/or Telegram](../backend/README.md#owner-notifications) in Railway, then set `NOTIFICATIONS_ENABLED=true` in the service variables and deploy. Check provider requirements before opting in. Vacancy alerts apply to new eligible jobs at **50 or above**. The existing private Telegram chat also receives [source alerts](../backend/README.md#source-alerts) after three consecutive failed or partial runs and on recovery. Migration `20270101121000_source_alerts` starts counters at zero. No historical messages or new credentials are required. Verify delivery on the next qualifying vacancy. Optional [Observe](../README.md#optional-telemetry) credentials belong only on the backend.
6. Enable the two independent schedules below. Avoid running the standalone timer alongside them.

### Verify automatic scraper monitoring

Deploy the API with migration `20270101123000_scraper_monitor` and the existing private Telegram settings. The [watchdog](../backend/README.md#automatic-scraper-monitoring) uses a 60-minute threshold across Mac and GitHub Actions. A sleeping API checks when it restarts. Check the clock and latest event without reading chat IDs or message bodies.

```sql
SELECT m."lastResultAt", m.offline, n.status, n."sentAt"
FROM scraper_monitor AS m
LEFT JOIN notifications AS n ON n.id = m."eventId";
```

Use the local `validate:source-alerts` simulation to verify delivery. Leave production runners and timestamps unchanged.

### Verify alerts and telemetry

Apply `20261230094500_profile_and_delivery_history` with the API release before using the new profile panels. Existing snapshots and delivery statuses remain intact. Verify that anonymous requests to both new routes return 401. Check the delivery list against the owner's chat before requesting any resend.

1. Note when the new API deployment becomes healthy. Verify migration `20261228114500_publication_alerts` before enabling publication alerts. Check both `"jobsCreated"` and `"jobsUpdated"` in `scrape_runs`. Fresh new listings and same-ID renewals with a publication date advance of at least 24 hours that pass the [eligibility checks](../backend/README.md#owner-notifications) produce deliveries. An empty queue after a run with no new matches is expected.
2. Compare the job IDs with the [delivery history](../backend/README.md#owner-notifications). Look for one `SENT` row per enabled channel and `publicationKey`. Confirm receipt in the owner's inbox and private chat. Check the next import for duplicates. Never insert fake vacancies in production.
3. To enable [NestJS Observe](../README.md#optional-telemetry), set `OBSERVE_APP_KEY`, `OBSERVE_APP_SECRET` and `OBSERVE_ENABLED=true` only on the Railway API service and deploy. After a request to `/api/v1`, look for `Observe is connected` and confirmation that the collector accepted the first batch in that deployment's logs. In the [Observe dashboard](https://observe.nestjs.com/dashboard), select `jobradar-backend` and check `scrape_sources` after a committed collection.
4. Monitor Railway usage and idle time with telemetry enabled. To stop reporting, set `OBSERVE_ENABLED=false` on the API service and redeploy. Leave the delivery settings unchanged.

### Activate additional sources

1. Preview the [four optional sources](../scraper/README.md#additional-sources) locally. Install the updated scraper on both runners before the API returns new enum values. Verify the workflow and Mac allowlists independently.
2. Deploy the API and frontend. Verify both `20261227153000_company_careers` and `20261227153100_web3_direct_boards`. Check registry flags, job counts and prior runs before changing any settings. Jobico already has a registry row.
3. After confirming the target database and profile, run `node dist/matching/rescore.js` in the built backend with its production variables and with `NOTIFICATIONS_ENABLED=false` and `OBSERVE_ENABLED=false` for the one-off process to apply stack exclusions to existing jobs. Verify list and detail visibility. This operation leaves delivery history intact.
4. For a fresh activation use the guarded update below in **Activate Web3 boards**, replacing its source list with only the approved names from `JOBICO`, `CAREERS`, `WEB3_CAREER` and `FIND_WEB3`. Inspect the returned rows. Wait for the scheduled run or use `node --env-file=.env.production dist/main.js once` followed by the selected source names. Check completion counters, source timestamps, links and zero initial deliveries for each new inventory. Disable a registry row to pause it without removing history.

### Activate Web3 boards

1. Install the updated scraper on both runners before the backend starts returning the new source names. Include `ASHBY_WEB3` and `LEVER_WEB3` in the local and workflow allowlists. Deploy the matching frontend and backend. Verify migration `20261227120000_web3_job_boards` and the two disabled registry rows.
2. Preview the [public boards](../scraper/README.md#web3-employers). For a fresh activation, enable only sources without an existing inventory, prior success or running lease. Check that the query returns both expected rows.

```sql
UPDATE sources AS s SET "isEnabled" = true, "updatedAt" = CURRENT_TIMESTAMP
WHERE name IN ('ASHBY_WEB3', 'LEVER_WEB3') AND NOT "isEnabled" AND "lastSuccessAt" IS NULL
  AND NOT EXISTS (SELECT 1 FROM jobs WHERE "sourceId" = s.id)
  AND NOT EXISTS (SELECT 1 FROM scrape_runs WHERE "sourceId" = s.id AND status = 'RUNNING')
RETURNING name, "isEnabled";
```

3. From the built scraper, run `node --env-file=.env.production dist/main.js once ASHBY_WEB3 LEVER_WEB3` or wait for the next scheduled sweep. Verify successful runs and scored listings for each board group. Confirm zero notifications for the first inventory, including any partial attempts before its first success.
4. Check the dashboard filters and original links. Replaying existing IDs must create no alerts. To stop one feed, disable its registry row. Keep the enum values, jobs, success timestamps and delivery history.

### Activate Robota.ua

1. Deploy the backend with the initial notification guard and updated lease response. Verify the live revision before enabling the source. Existing seed rows keep their enablement on redeploy.
2. Include `ROBOTA_UA` in the scraper allowlist on both runners. Check the private environment and the workflow separately. The registry remains authoritative.
3. For a fresh installation, verify there are no Robota.ua jobs, prior successes or active leases. Enable only the seeded row in PostgreSQL.

```sql
UPDATE sources AS s SET "isEnabled" = true, "updatedAt" = CURRENT_TIMESTAMP
WHERE name = 'ROBOTA_UA' AND NOT "isEnabled" AND "lastSuccessAt" IS NULL
  AND NOT EXISTS (SELECT 1 FROM jobs WHERE "sourceId" = s.id)
  AND NOT EXISTS (SELECT 1 FROM scrape_runs WHERE "sourceId" = s.id AND status = 'RUNNING')
RETURNING name, "isEnabled";
```

4. From the built scraper directory, run `node --env-file=.env.production dist/main.js once ROBOTA_UA` or let the next scheduled run acquire the lease. Confirm a successful run, scored jobs and no notification rows for this initial inventory. Keep the existing channels enabled. Until the first success, partial imports are silent too. Disabling and re-enabling the source preserves its history.
5. Check that subsequent runs still search all keywords. Zero fetched details is normal when every result was recently observed. To stop collection, disable the source in the registry.

## Automatic collection

Use the private production environment from section 5 with `SCRAPER_ENABLED_SOURCES=DJINNI,DOU,ROBOTA_UA,ASHBY_WEB3,LEVER_WEB3,JOBICO,CAREERS,WEB3_CAREER,FIND_WEB3` and the built-in scheduler **off**. Each invocation exits. Keep notifications off until delivery is configured and tested.

| Executor | Schedule | Behavior |
| --- | --- | --- |
| macOS user LaunchAgent | Login, then minutes 02, 07, 12, …, 57 | Poll public RSS. A new ID can trigger an early refresh for one source. Check all enabled sources in every 20-minute window. Jobico has an additional 60-minute freshness check. Only Djinni and DOU use RSS. |
| [GitHub Actions](../.github/workflows/scraper-fallback.yml) | Minutes 05, 25 and 45 UTC or manual dispatch on main | Build, test and publish any missing dashboard updates. Skip sources with a success or outstanding attempt in the last 15 minutes. |

Both use the backend registry, per-source leases and idempotent ingestion. See the [CLI guide](../scraper/README.md#automatic-collection) for timing, signal limitations and failure handling. The schedules are targets. RSS publication, device sleep, network latency and runner queues affect actual freshness. Each full cycle makes up to 5 Djinni requests and 28 DOU requests before retries. Robota.ua adds one request per search page and one per unique developer listing that needs fresh details. The original Web3 feeds add seven Ashby and four Lever requests per cycle. Company careers adds nine index or board requests plus selected HTML details. Web3.career uses four category pages plus one detail request per unique developer card missing an embedded description. Scheduled runs skip active IDs seen within six hours when the API provides freshness hints. FindWeb3 uses one index plus selected details. Jobico uses one XML request per eligible run. These estimates exclude retries. Keep the two-second provider delay. Check for rate limits and monitor Railway usage and [Neon compute](https://neon.com/docs/introduction/plans). Checking PostgreSQL every five minutes can prevent suspension even when there are no new jobs.

### Roll out the archive

Deploy the API with `20261231105500_publication_history` before serving the new Archive tab. Existing confirmed closures receive one event with the stored check time. No alert or score processing is required. Check that the migration finished and that each inactive job with a CLOSED check has a matching event at that timestamp. Verify the active list and archive independently and open an old job permalink. Only active alternatives should offer application links. Existing scraper versions can keep submitting the same reports. Keep the additive table during a code rollback.

### Roll out original listing checks

Deploy the backend with migration `20261230104000_publication_lifecycle` before updating the Mac release and GitHub runner. No new credentials, timers or historical sends are needed. Allow up to three extra checks per successfully imported source, including Robota.ua, Jobico, the Web3 boards and company careers. The wider source list requires the updated API and scraper. It reuses the existing lifecycle migration. Verify the new code on Railway before switching the private Mac copy. The GitHub fallback builds the current main branch on each run. Inspect `publications.checked` for the provider, attempted results and applied count. A smaller count can indicate a newer observation or a duplicate report. Investigate `publications.check_failed` separately from feed failures. Confirm that only explicitly closed links disappear and that subsequent imports of the same posting restore it without repeating an alert.

To pause page checks, revert the scraper to its previous release. Keep the additive database migration in place. This preserves existing checks and leaves feed collection running.

### Install on macOS

From a reviewed checkout with Node 26 and the production build, run these commands in a new shell at the repository root. The agent uses a private release copy so local builds cannot interrupt it. Only the environment file is linked. Keep its permissions at 600. No administrator access is required.

```sh
set -eu
umask 077
base="$HOME/Library/Application Support/JobRadar"
release="$base/scraper-$(git rev-parse --short HEAD)"
agent="$HOME/Library/LaunchAgents/app.jobradar.scraper.plist"
mkdir -p "$base" "$HOME/Library/LaunchAgents"
test ! -e "$agent"
mkdir "$release"
cp -R scraper/dist scraper/package.json scraper/package-lock.json "$release/"
npm --prefix "$release" ci --omit=dev --ignore-scripts --no-audit --no-fund
ln -s "$PWD/scraper/.env.production" "$release/.env.production"
(cd "$release" && node --env-file=.env.production dist/main.js plan)
cp deploy/app.jobradar.scraper.plist "$release/agent.plist"
plutil -replace WorkingDirectory -string "$release" "$release/agent.plist"
/usr/libexec/PlistBuddy -c "Set :ProgramArguments:4 $(command -v node)" "$release/agent.plist"
test "$(plutil -extract ProgramArguments.4 raw "$release/agent.plist")" = "$(command -v node)"
test "$(plutil -extract ProgramArguments.5 raw "$release/agent.plist")" = "--env-file=.env.production"
plutil -lint "$release/agent.plist"
install -m 600 "$release/agent.plist" "$agent"
launchctl bootstrap "gui/$(id -u)" "$agent"
```

Check the latest exit code with `launchctl print "gui/$(id -u)/app.jobradar.scraper"`. Inspect `last-run.log` in the release directory locally. It is replaced on each tick and can contain listing metadata. A quiet tick reports unchanged feeds. A sleeping laptop resumes on wake. Logging out stops the agent until next login.

To stop automatic Mac runs, use `launchctl bootout "gui/$(id -u)/app.jobradar.scraper"` and move the plist out of `~/Library/LaunchAgents`. To upgrade, stop it first, rebuild the new revision and repeat the installation. Repeat after switching Node if the pinned executable disappears. For GitHub-only operation leave the agent stopped and disable any separate CLI timer.

### Configure the GitHub fallback

Under **Settings → Secrets and variables → Actions**, set the repository variable `JOBRADAR_API_URL` to the trusted HTTPS Railway root ending in `/api/v1` and store the matching `INTERNAL_API_KEY` as the repository secret `JOBRADAR_SCRAPER_KEY`. Never supply database credentials. Only the last step receives the scraper key. Keep write access restricted and review workflows before merging. The workflow accepts no untrusted inputs and has read-only repository permissions. No pull request triggers it.

Choose **Actions → JobRadar scraper fallback → Run workflow** on `main` to check the setup. A manual dispatch applies the same freshness rules. Verify actual imports through `scrape_runs` with trigger `GITHUB_ACTIONS` or `LOCAL`. A skipped source creates no run. A failed build or partial import fails the job. Disable this workflow in Actions to pause the backup. [GitHub schedules](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) can be delayed or dropped and public schedules can be disabled after 60 days of repository inactivity. Check that the workflow stays enabled.

### External timer

GitHub can delay scheduled events for hours. A [Neon Function Trigger](https://neon.com/docs/compute/functions/overview) provides an independent clock for the same GitHub workflow. It still depends on GitHub runner availability. No separate VPS, database migration or paid scheduler is required.

1. Set up the GitHub fallback first. Run `npm --prefix scraper ci` and `npm --prefix scraper run build:timer` from the project root. Package only `scraper/dist/timer/index.mjs` as `index.mjs` at the archive root. Deploy the bundle as a Node.js 24 function named `jobradartimer` on the production branch in a supported region.
2. Use a dedicated, expiring [fine-grained token](https://github.com/settings/personal-access-tokens/new) for the single repository with **Actions → Read and write**. Store it as the function's write-only secret `JOBRADAR_DISPATCH_TOKEN`. This permission allows other Actions operations in that repository. Never use a general Git login or the scraper key. Rotate the secret before expiry. The bundled handler fixes the target to `indigo04/job-radar`, `scraper-fallback.yml` and `main`. Forks must change the target and tests before deploying.
3. Create a Neon schedule trigger named `jobradar-backup` on that function, path `/refresh`, UTC cron `6,26,46 * * * *`. A plain HTTP POST must return 403. The handler uses the Neon SDK to verify the delivery, ignores caller-supplied dispatch parameters and makes one bounded request to GitHub. It never queries Postgres. Keep inherited triggers disabled on test branches.
4. Confirm a **workflow_dispatch** event in [Actions](https://github.com/indigo04/job-radar/actions/workflows/scraper-fallback.yml). GitHub accepting a dispatch only confirms queueing. Check the resulting job and source timestamps separately. The workflow serializes overlapping triggers and skips fresh sources. To pause the external clock, disable the Neon trigger. The native GitHub schedule and Mac agent continue independently.

### Watchdog wake timer

This schedule runs independently of `jobradar-backup`. It checks the public API even when neither scraper runs. A cold HTTP startup checks the durable deadline. An already running API uses its own timer. Neither the GET request nor a GitHub dispatch counts as a scraper result.

1. Run `npm --prefix scraper run build:watchdog` after installing the scraper dependencies. Zip only `scraper/dist/watchdog/index.mjs` as `index.mjs` at the archive root.
2. Deploy a separate Node.js 24 Neon Function named `jobradarwatchdog` on the production branch. Set its public configuration `JOBRADAR_PUBLIC_API_URL` to the Railway root, for example `https://my-api.up.railway.app/api/v1`. Set `JOBRADAR_PUBLIC_WEB_URL` to the stable Vercel origin, for example `https://my-jobs.vercel.app`. The handler requires HTTPS and rejects redirects, credentials and query parameters. It needs no application secrets.
3. Create the schedule `jobradar-watchdog` targeting `/wake` on that function every 20 minutes with UTC cron `2,22,42 * * * *`. Leave the GitHub schedule and function unchanged. Keep inherited triggers disabled on test branches.
4. Verify a plain POST returns 403. Check the scheduled function logs for `JobRadar watchdog API HTTP 200` and verify the [monitor clock](#verify-automatic-scraper-monitoring) separately. With the web origin set, also expect `Owner guard HTTP 401 pass` for an anonymous GET to `/api/v1/auth/me` and `Dashboard HTTP 200 pass` for the sign-in screen at `/account`. Each probe logs elapsed milliseconds. Any failed check returns 502 from the scheduled function. Consult Neon function logs to investigate. These public probes cannot verify a signed-in session. Disable this trigger to pause wake requests.

Sleep can add up to one normal 20-minute interval to the 60-minute threshold, plus scheduler and startup delays. Telegram delivery still depends on the API, PostgreSQL and Telegram being reachable. Check free-tier usage after enabling scheduled wake-ups.

## Updates and recovery

Before changing the schema, take a private database backup and verify that it can be restored. Keep the scraper stopped during incompatible releases. Deploy the backend first and verify sign-in and database access before updating Vercel. If a release fails, inspect the failing step, keep notifications disabled during recovery and redeploy a compatible revision. Reverting an application deployment does not undo migrations. Never run a database reset against the hosted project.
