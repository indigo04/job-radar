# JobRadar API

JobRadar's NestJS backend owns the PostgreSQL vacancy store, scraper leases and candidate matching.

## Additional sources and profile matching

The migrations `20261227153000_company_careers` and `20261227153100_web3_direct_boards` extend the source enum. Seed creates disabled rows for `CAREERS`, `WEB3_CAREER` and `FIND_WEB3` and preserves existing flags. `JOBICO` already exists. All four are scored silently until each source records its first successful import. Replayed IDs do not generate new notifications.

The matcher treats BAS, BAF and 1C (including Cyrillic 1С) as one technology family. An incompatible named stack sets `exclusionReason` to `stack` independently of the numeric score. A JavaScript alternative in the title can still qualify. Re-evaluate stored records with `npm run match:rescore` using the intended database and profile after deployment. The list, details and publication groups use the stored eligibility decision. Rescoring preserves jobs and does not enqueue notifications.

## Web3 source registry

Scheduled Web3.career and Robota.ua leases return up to 5,000 active external IDs seen within six hours. The scraper still checks category pages and fetches new IDs. Manual runs refresh every detail. Older API versions can omit the hints without blocking collection.

Migration `20261227120000_web3_job_boards` extends `JobSource` with `ASHBY_WEB3` and `LEVER_WEB3`. The seed creates disabled rows and preserves existing settings. Each source has its own lease and first-success timestamp. Initial inventories, including partial imports before the first success, are scored without alerts. Subsequent new IDs follow the same notification and publication rules as other sources. Each external ID combines the employer slug and posting UUID. The job URL leads to the employer's original posting.

See [activation and rollback](../deploy/README.md#activate-web3-boards). For profiles requiring remote work or relocation, an office job restricted to applicants already based in a specific country gets zero work-format points and cannot trigger an alert. A remote job restricted to a foreign country also fails eligibility unless relocation is an option.

## API documentation

The backend uses `@nestjs/swagger` to serve [Swagger UI](http://localhost:4000/api/docs) and [OpenAPI 3.0.3 JSON](http://localhost:4000/api/docs/openapi.json). Nest generates the document from the active controllers and the contracts in `src/openapi/`. Request shapes and filter constraints come from the Zod schemas. The UI serves local assets, disables external validation and does not persist bearer credentials.

The documentation endpoints are public when enabled. With `SWAGGER_ENABLED` unset, they are available when `NODE_ENV` is unset or equals `development`. Set `SWAGGER_ENABLED=false` on public servers. Only use `true` in a trusted environment. The local Compose stack uses `true` by default and binds to loopback. The existing application guards still apply to every request.

| Section | Access and behavior |
| --- | --- |
| Service | `GET /api/v1` returns a greeting without a database query. |
| Authentication | Start Google sign-in in the browser. Redirects rotate the HTTP-only flow and session cookies. Logout requires a trusted Origin. |
| Vacancies | A valid owner cookie or the dedicated read bearer key grants access. An explicit bearer header takes precedence. |
| Matching profile | Owner cookie required. PUT requires a trusted Origin and the version from the latest GET. |
| Scraper | Use the ingestion bearer key for health, source discovery and all three lease operations. The lease token belongs in the request body. |

From `backend/`, run `npm run build` then `npm run validate:openapi`. This validates the schema and local references, compares method and path pairs with the compiled Express router, and checks operation IDs, summaries, security, bodies and responses. The validator uses a stand-in for Prisma. Test HTTP delivery with `npm run test:cov`.

## Hosted deployment

Follow the [Railway and Neon guide](../deploy/README.md). Set the Railway root directory to `/backend` and the config file to [`/backend/railway.json`](railway.json). The final stage of [Dockerfile](Dockerfile) runs as `node`. It includes the compiled application, Prisma CLI, migrations and seed. Railway provides `PORT`.

After building, `npm run check:production` validates exported settings without connecting to external services. Railway runs `npm run migrate:hosted` before deployment. It checks configuration, applies pending migrations through the direct connection and seeds source metadata through the pool. Only run it against the intended database. The server starts with `node dist/main.js`, including on wake-up. Local Compose selects its own Docker stages and explicitly sets `JOBRADAR_DEPLOYMENT=local`.

## Vacancy matching

Set `MATCHING_PROFILE_PATH` in the backend environment to a JSON profile. Relative paths resolve from the backend directory. Leaving both profile settings empty enables collection without scoring. An explicitly configured missing or invalid file fails startup. Start from [the example](matching-profile.example.json) and keep your own settings in the Git-ignored `matching-profile.local.json`.

Each track requires a unique `role` (FRONTEND, FULLSTACK, BLOCKCHAIN or BACKEND) and a list of skills. Put common skills and development tools in `sharedSkills`. Track-specific `experienceMonths` and `seniority`, and profile-wide `english` (A1–C2) and `workFormats` (REMOTE, HYBRID, OFFICE) are optional. Omit unconfirmed information. Store names in the skill lists and set proficiency once per profile using `"skillLevels": {"React":"advanced"}`. Supported levels in ascending order are `basic`, `intermediate`, `advanced` and `expert`. Each skill has one level across all assigned roles. Older entries such as `{"name":"React","level":"advanced"}` remain readable. Common aliases share a key. The highest explicit legacy level wins unless the global map specifies a level. The editor converts legacy entries on save. Use the profile editor to change skills and rescore in one step. An explicit level directly before a skill in the vacancy (for example, “advanced React”) is compared with your level. An ungraded skill receives half credit for that comparison. Skills advertised without a level are matched by name.

Set `locationPolicy` to `REMOTE_OR_RELOCATION` to consider remote work or an advertised move. The `location` exclusion hides office and hybrid jobs without a remote or relocation option, recognized foreign-only hiring restrictions and explicit incompatible citizenship or work authorization requirements. Remote work covering Ukraine stays eligible. Explicit on-site requirements in descriptions also apply when the source omits the work format. Optional office visits and ambiguous regions such as Europe remain open for review. The policy does not require employer-funded relocation. Omit `workFormats` to accept any arrangement subject to that location policy. Workload and contract type are unrestricted.

| Criterion | Points | Evidence |
| --- | ---: | --- |
| Skills | 40 | Fraction of advertised skills matched using aliases. Required, unclassified and preferred skills have base weights of 3, 2 and 1. When core skills exist, preferred items together carry at most 20% of the skill weight. An explicit choice of frontend frameworks counts once per track. Concrete database skills such as PostgreSQL satisfy the corresponding database family requirement. The scorer also recognizes ChatGPT and Codex in the title and description. When these tools are the only skills identified, the technology criterion stays unassessed. |
| Experience | 20 | Compare required years with track months, and explicit career levels with title ranges or the provider's normalized seniority. Conflicting comparisons remain unassessed. |
| Direction | 15 | Engineering direction in the title, falling back to the normalized category. |
| Work format | 10 | Any acceptable arrangement in the normalized format or location. The optional location policy adds an eligibility reason to the stored assessment. |
| English | 10 | CEFR minimum, or full credit for an explicit absence of a requirement. |
| Salary | 5 | Unassessed while the stored vacancy lacks a pay period. |

Each unassessed criterion receives half its points. The highest-scoring track determines the rounded integer `matchScore`. On an exact tie the first configured track wins. `matchDetails` records the criteria, matched and missing skill tags, work arrangements and per-track scores. Scores are ranking aids. Display filtering is independent of the notification threshold.

Version 3 stores the first explicit mismatch in `matchDetails.exclusionReason`. The read API excludes these records before search totals and pagination. The delivery queue also checks eligibility before sending. Job records remain available for rescoring.

- `occupation` covers recognized unrelated titles such as sales, marketing, AML/KYC and QA. A Web3 domain or a JavaScript testing tool cannot establish a developer role.
- `experience` applies when a stated minimum exceeds the most experienced track by more than 12 months. `seniority` applies to positions limited to Senior or Lead when the most experienced track has under 24 months. Both checks require experience data for every track.
- `stack` applies when none of the recognized language families in the title match the profile. When the title names no family, the check uses explicitly required tags. Related frameworks count toward the same family, so a JavaScript developer can still see Vue opportunities. An explicitly mandatory second language can rule out a mixed stack. UiPath is evaluated separately for automation jobs. Explicit requirements for commercial React Native experience need React Native in the profile, even when React and TypeScript match. Optional mobile experience and explicit web alternatives remain eligible. Unknown stacks stay visible.

Ingestion writes scores in the same transaction as the job and its skills. After upgrading the matcher, use **Save & rescore** in the profile editor to refresh older records without sending alerts. After manually editing the profile file, restart the backend and run `npm run build` followed by `npm run match:rescore` from this directory. Rescoring takes the same per-source lock as ingestion, works in batches of 100, and preserves observation dates. To exercise changed criteria on all 575 offline fixtures, prepare the test database with `npm run validate:lease-acquisition`, then run `npm run validate:matching`.

## Owner notifications

Run the Prisma generation and migration commands from the [local setup](../README.md#run-locally) and configure a matching profile. Add the following settings in `backend/.env`. Delivery defaults to off. Supply all fields for each channel you want, leaving the other channel blank. Restart the HTTP backend after changing settings.

```dotenv
FRONTEND_URL=http://localhost:3000
NOTIFICATIONS_ENABLED=true
NOTIFICATION_MIN_SCORE=50
NOTIFICATION_EMAIL=owner@example.org
RESEND_FROM=alerts@example.org
RESEND_API_KEY=<sending-key>
TELEGRAM_CHAT_ID=<positive-private-chat-id>
TELEGRAM_BOT_TOKEN=<bot-token>
```

For production, use the Railway API service's private variables and the public dashboard origin for `FRONTEND_URL`. Keep delivery disabled while preparing credentials. The API validates every partially configured channel on startup when delivery is enabled.

- **Email.** Set `NOTIFICATION_EMAIL` to the owner's inbox. Use a bare address on a [verified Resend domain](https://resend.com/domains) for `RESEND_FROM`. Create a [sending-only key](https://resend.com/api-keys) restricted to that domain. For a test before verification, `onboarding@resend.dev` can only send to the [Resend account's own email address](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain). Confirm receipt in the inbox.
- **Telegram.** Create a dedicated bot with `/newbot` in [@BotFather](https://t.me/BotFather). Save the token privately. Open a private chat with the new bot and send `/start` followed by a unique marker. Call [getUpdates](https://core.telegram.org/bots/api#getupdates) from a trusted local client with the token loaded from private settings. Use the positive `message.chat.id` only from the matching message with `chat.type=private` and `from.id=chat.id`. Keep the request URL out of logs because it contains the token. Confirm a test message arrives in that chat.

Enable only complete, tested channels and restart the API. Check the next eligible import for one delivery per channel. Enabling a new channel does not send historical matches.

A new active vacancy with no explicit mismatch qualifies when its score reaches the configured inclusive minimum (0–100) and the best track matches the direction or a specific skill. Git, GitHub, CI/CD, ChatGPT and Codex alone are insufficient. An explicit zero for work compatibility suppresses the alert. Missing evidence about location stays open for review. Each message includes the score, employer, vacancy title, source, work format, available location, a private JobRadar link and the original URL. Set `FRONTEND_URL` to the HTTP(S) origin of the UI. Its default is `http://localhost:3000`. For access from other devices use a reachable origin and configure the corresponding OAuth deployment. Telegram keeps only the original URL if the message exceeds 4096 characters. Existing queued snapshots retain their original links.

The ingestion transaction saves the message snapshot alongside the vacancy. A first observation or a publication timestamp advancing by at least 24 hours on the same ID can enqueue a fresh alert. An edit without a qualifying advance cannot. Migration `20261228114500_publication_alerts` preserves history and keys each delivery by job, channel, recipient and publication. The worker can send immediately after commit. Identity follows source and external ID, so the same opening listed on two different sites can produce two alerts. Turning delivery on later leaves existing jobs out of the queue.

For dated listings, freshness starts 20 minutes before the previous successful collection, bounded to the last two hours after downtime. The upper bound allows five minutes of clock skew. Undated listings use first discovery. Replays and rescoring never backfill deliveries.

Run one API replica. The HTTP worker wakes at startup and after a transaction commits new jobs, updated jobs, a source alert or a scraper alert. A rollback or replay does not trigger delivery. During a backlog it claims at most one row per channel per pass, with at least 1.5 seconds between pass starts. The worker stops polling when no work remains. It schedules one timer for the earliest retry or abandoned claim, and a database error schedules a new check after one minute. A cold start picks up overdue work from PostgreSQL. Each attempt rechecks eligibility before sending. It processes only the current configured destinations. `SENT` means the provider acknowledged the request. A failure on one channel leaves the other channel independent. The worker uses a ten-second request timeout, a one-minute claim deadline and at most three attempts. Rate limits use delays of at least 30 and 60 seconds, extended by provider retry hints. Resend retries reuse the same message ID as an idempotency key within a conservative 23-hour window from creation. Telegram connection failures before submission (DNS, unreachable host or network, connection refused or connection timeout) use the bounded retry schedule. A request timeout, lost response, malformed receipt or server error leaves the delivery unconfirmed. Ambiguous Telegram results and abandoned Telegram claims are marked `FAILED` for manual review because the provider may already have delivered the message.

Use **Profile → Telegram deliveries** to review vacancy delivery failures. Confirm that the message is absent in the private chat before requesting a retry. The API allows one manual retry per failed delivery using its ID and exact update time. It resets the attempt counter for a fresh bounded cycle, preserves the publication key and checks eligibility again before sending. The email row remains unchanged. A queued retry does not guarantee delivery.

Inspect recent deliveries in PostgreSQL without displaying tokens or recipient addresses.

```sql
SELECT "jobId", "sourceRunId", "isMonitor", "publicationKey", channel, status, attempts, "sentAt", "errorMessage"
FROM notifications ORDER BY "createdAt" DESC LIMIT 20;
```

After building and running `npm run validate:lease-acquisition`, use `npm run validate:notifications` to verify rollback, repeat imports, concurrent claims and independent channel retries. The validator intercepts all delivery requests in its own process.

### Source alerts

With Telegram enabled, the backend tracks each enabled source independently in PostgreSQL. Three consecutive `FAILED` or `PARTIAL` runs in any combination queue one warning. An expired lease counts when the backend closes it during acquisition, heartbeat or completion. Skipped checks, request replays and HTTP retries do not increment the counter. A full `SUCCESS` resets the streak, including when no vacancies were found. Only an incident that reached three triggers a recovery message.

The warning identifies the source, streak, Kyiv time and first validated issue code. Partial results include accepted and rejected counts. Raw provider messages stay out of Telegram. Source alerts use the same private chat and delivery retry rules as vacancy alerts. They bypass matching and email. The profile delivery list and manual retry action remain specific to vacancies.

The source lock protects both the counter and the outbox write. Each transition has a unique `sourceRunId`. The worker checks current source state before sending a delayed alert. A separate watchdog detects silence across all sources.

After `npm run validate:lease-acquisition`, run `npm run validate:source-alerts` locally. It mixes failed and partial runs, races duplicate completions on the local API, checks source isolation and observes one warning and one recovery with simulated Telegram delivery.

### Automatic scraper monitoring

The HTTP process starts a watchdog when the private Telegram destination is enabled. The first automatic result arms it. Migration `20270101123000_scraper_monitor` initializes an existing installation from the latest completed automatic run. It creates no historical messages. New installations without any automatic results stay quiet.

Every committed `LOCAL` or `GITHUB_ACTIONS` result advances the same PostgreSQL clock. Empty results, partial imports and reported failures all prove that a runner reached the API. Manual runs, lease acquisition, expired leases, heartbeat requests, skipped checks and completion replays do not advance it.

After 60 minutes without a result the watchdog queues one Telegram warning if any source is enabled. The first new automatic result queues one recovery with the runner and pause length. Source health remains independent. Both paths lock the single `scraper_monitor` row. The latest event ID fences stale retries. Neither event is emailed or listed in vacancy delivery history.

The watchdog checks at startup and schedules a timer for the next possible deadline. Before raising an alarm it checks for newer automatic results committed by the previous API during deployment. It waits one minute after a database error. The clock survives restarts, but detection requires a running API and a reachable database. A sleeping instance checks on restart. The [Neon wake timer](../deploy/README.md#watchdog-wake-timer) requests the public API every 20 minutes independently of GitHub. The request itself never advances the result clock. The CLI does not start this timer.

Run `npm run validate:lease-acquisition` and then `npm run validate:source-alerts` against the isolated local database. The validator also simulates a two-hour gap, concurrent watchdog checks, a manual import and recovery through GitHub Actions. All provider calls are intercepted.

## Google owner sign-in

Create a **Web application** OAuth client and register the exact callback URL below. Add the following settings to `backend/.env` and keep the secret on the backend. Set the subject to the stable `sub` value in the owner's verified Google identity. Use the identifier from the owner's OpenID Connect identity, which is distinct from the email and OAuth client ID. [Google OpenID Connect setup](https://developers.google.com/identity/openid-connect/openid-connect)

```dotenv
GOOGLE_CLIENT_ID=<web-client-id>
GOOGLE_CLIENT_SECRET=<web-client-secret>
GOOGLE_REDIRECT_URI=http://localhost:4000/api/v1/auth/google/callback
GOOGLE_OWNER_SUB=<owner-google-subject>
FRONTEND_URL=http://localhost:3000
```

To retrieve your own subject, authorize the `openid email` scopes with the intended account in [Google OAuth Playground](https://developers.google.com/oauthplayground/), exchange the code and request `GET https://openidconnect.googleapis.com/v1/userinfo`. Copy only the returned `sub` into `GOOGLE_OWNER_SUB`.

From `backend/`, run `npx --no-install prisma generate --config prisma7.config.ts` and `npx --no-install prisma migrate deploy --config prisma7.config.ts`, then restart the backend. Use HTTPS outside localhost and serve both apps on the same site for browser cookies. Missing OAuth settings produce 503 on sign-in.

| Route | Behavior |
| --- | --- |
| `GET /api/v1/auth/google` | Creates a single-use ten-minute attempt and redirects to Google with state, a nonce and a PKCE challenge. Pass either a vacancy UUID as `jobId` or `view=archive` to reopen the archive. Invalid or conflicting destinations return 400. |
| `GET /api/v1/auth/google/callback` | Validates the response and the configured subject, creates a 12-hour HTTP-only session and redirects to `/jobs/<id>` for a vacancy, `/account?view=archive` for the archive or `/account` by default. The destination is bound to the original verifier and always uses the configured frontend origin. |
| `GET /api/v1/auth/me` | Returns the owner's name and email for a valid session. |
| `POST /api/v1/auth/logout` | Accepts the configured frontend or API origin, revokes the session, clears the cookie and redirects home. |

Google access and refresh tokens are discarded. PostgreSQL stores digests of opaque session identifiers. Run `npm run validate:owner-auth` after `npm run build` and `npm run validate:lease-acquisition` to test the flow using a local signing key and the isolated PostgreSQL fixture. The validator exercises concurrent callbacks, invalid claims, access to both vacancy routes and session revocation.

## Opening a source link

Each authenticated owner sees an `opened` flag on each item in `publications`. Vacancy read keys omit this field. The marker uses the composite key of user and posting. It leaves scores and profile versions unchanged. Reopening and a publication date advance of at least 24 hours clear the marker during ingestion. Simple edits preserve it.

The hosted pre-deploy command now runs `node dist/matching/rescore.js --if-stale` after migration and seeding. It checks the stored scoring version and uses the persisted profile to upgrade old assessments. The command starts only matching and Prisma. Notification workers stay off. Version 4 treats Oracle Siebel as a primary platform. JavaScript and CSS bonuses cannot satisfy a Siebel developer role. Explicit integration work with a familiar stack can still qualify.

## Source health

`GET /api/v1/sources/health` requires an owner session and returns a private, uncached snapshot. Each enabled source has a nullable UTC `lastSuccessAt` and up to ten stored runs, newest first. An empty `sources` array means no sources are enabled. The `system` object includes UTC measurement and latest committed automatic result times, process RSS and database size in bytes, uptime in seconds and database probe latency in milliseconds. The query limits history per source before returning results. Only the first classified issue code and optional numeric HTTP status are exposed. Provider text, request IDs, lease data and notification destinations stay private.

A GitHub Actions check that skips a fresh board creates no lease. The standalone Web3.career diagnostic also creates no history. Neither counts as a successful production collection. Run `npm run validate:owner-auth` after preparing the isolated lease database to verify access, ordering, limits and redaction.

## Owner profile API

The dashboard uses a Google owner session for these routes. A vacancy read key cannot authorize profile access. Responses use `Cache-Control: private, no-store`.

| Route | Contract |
| --- | --- |
| `GET /api/v1/profile` | Returns the validated `profile` plus its opaque 64-character `version`. Returns 404 when matching is disabled. |
| `PUT /api/v1/profile/opened` | Send `jobId` and the original `publishedAt` (UTC or null) with a trusted Origin. The current active posting alone is marked. Concurrent clicks are idempotent. Hidden, stale or closed postings return 404. |
| `GET /api/v1/profile/history` | Up to 20 prior profiles, newest first, with the UTC time each was replaced. |
| `GET /api/v1/profile/telegram` | Up to 20 recent delivery summaries for the configured private chat. |
| `PUT /api/v1/profile/telegram` | Send the failed delivery's `id`, `updatedAt` and `confirmedMissing: true` with a trusted Origin. A disabled channel, stale receipt or previous retry returns 409. |
| `PUT /api/v1/profile` | Send the full JSON object from GET with edits inside `profile` and the original `version`. Requires the configured frontend or API origin. Returns the saved snapshot with the resulting version and a `rescored` flag. |

Invalid input returns 400, missing sessions return 401 and untrusted origins return 403. A stale version, concurrent save or read-only profile returns 409. Reload the profile and review your edits before retrying. In file mode, only a path ending in `.local.json` permits edits. Use `matching-profile.local.json` to keep the file out of Git. The backend needs permission to create a temporary file and rename it in the same directory.

In local mode, a single backend process writes a private companion file named after the profile with an appended `.history.local.json` suffix, then replaces the profile. Each file uses an atomic rename. If interrupted between writes the archive can include the still-current version. Keep both files on persistent private storage. Direct file edits bypass history.

PostgreSQL stores previous snapshots in the same conditional write as the active version. Both modes archive only changed profiles. History starts empty after migration. To restore, submit a historical profile with the **current** version through the existing PUT endpoint. This preserves the displaced state and triggers the usual silent rescore.

With `MATCHING_PROFILE_JSON` set, the backend validates the private bootstrap profile and inserts it into PostgreSQL only when the owner row is missing. This mode takes precedence over file storage. Updates compare the version in the database and generate a new random version on every save. Scoring reads the latest profile inside the source transaction.

Both modes save before rescoring existing vacancies. If `rescored` is false, the profile is saved and some scores may be stale. Save again with the returned version to finish rescoring. This operation does not enqueue alerts.

After preparing the isolated test database, `npm run validate:owner-auth` checks profile access, origin checks, version conflicts and rescoring against a temporary copy of the example.

## Vacancy read API

Browser requests use the owner session cookie. Server clients can send `Authorization: Bearer <JOBS_READ_API_KEY>` on both routes. Generate a separate read credential with `openssl rand -hex 32` and put it in the backend environment. An explicit Authorization header selects key authentication. Invalid keys return 401 even if the client has a session cookie. Keep the key out of browser code.

| Route | Response |
| --- | --- |
| `GET /api/v1/jobs` | Active or archived vacancies in `items` with alphabetically ordered skill names in `skills` objects, filtered `total`, `page`, `pageSize` and `hasNext`. The count and items use the same database snapshot. |
| `GET /api/v1/jobs/:id` | An active or confirmed closed posting with its original URL, full description, skills, experience, English requirement and stored match details. |

Search with `q` (literal case-insensitive text in title, company, description or skill). Filter by `source`, `category`, `seniority`, `workFormat` (stored enum names) or `minScore` (0–100). Choose `view=active` (default) or `view=archive`. Active results default to `sort=newest` by publication or group activity. Archive results default to `sort=newest` by the latest matching closure confirmation. Both views accept either order. Use `sort=score` to rank by match with missing scores last. Recency uses group activity or, for a single posting, its publication date with first observation as fallback. Ties use first observation date and ID. Page numbering starts at 1 and page size defaults to 25, with a maximum of 100. Invalid queries or malformed IDs return 400. Missing IDs, inactive records without a confirmed closure and excluded vacancies return 404. Unscored active vacancies appear unless a minimum score is specified. After preparing the isolated test database, use `npm run validate:jobs-api` to verify the HTTP contract against PostgreSQL.

### Multiple application links

The read API groups visible postings before computing totals and pagination in a repeatable-read transaction. It reads the requested view’s index, then compares descriptions only for repeated normalized employer and title pairs. It ignores case, spacing and most punctuation and unifies front-end, back-end and full-stack spellings. Short descriptions must match after normalization. For longer listings, at least 50 distinct three-word sequences on each side and 92% overlap against the larger set allow minor board-specific edits. Substantial rewrites can remain separate. Similar templates can produce false matches. No rows are merged or deleted.

- `publications` includes each original ID, board name, application URL, publication date and first observation, newest discovery first. The list represents the newest posting satisfying all filters. A detail URL keeps the requested posting's own description and assessment. The archive list contains closed members. Detail returns only active alternatives in `publications`, which can be empty.
- `activityAt` is null for a single posting. For groups it is the latest publication or first observation. Routine refreshes do not advance it.
- Each new eligible (source, external ID) pair retains its own notification and direct link per channel. Grouping the existing inventory never creates alerts. Run `npm run validate:publications` after `npm run validate:lease-acquisition` to verify three postings, archived links, filters and mocked deliveries.

### Archive and publication history

Migration `20261231105500_publication_history` records existing confirmed closures at their original check timestamps. It leaves manually disabled postings, scores and alerts unchanged. The list and detail include `closedAt`, the confirmation time or null for active postings. The dashboard explains the reason from the provider’s closure rules.

Detail adds `history` in reverse observation order. `FIRST_SEEN` comes from the stored first observation. The new table keeps `CLOSED`, `REOPENED` and `REPUBLISHED` events in the same transaction as the corresponding change. Republishing the same ID requires a provider date advance of at least 24 hours. A renewal includes both provider dates. Earlier unrecorded transitions remain unknown. Other source IDs keep separate permalinks. Run `npm run validate:publications` after `npm run validate:lease-acquisition` to test partial closure, archival, recovery, replay and renewal.

### Publication lifecycle

The migration `20261230104000_publication_lifecycle` adds nullable page evidence and a lookup index. Existing rows keep their current visibility. The two internal POST routes require the scraper bearer key and support Djinni, DOU, Robota.ua, Jobico, Ashby Web3, Lever Web3, Web3.career, FindWeb3 and company careers. Disabled sources return no targets and accept no changes. Work.ua is outside this contract. The expanded source list uses the same migration.

- `/api/v1/internal/publications/due` selects up to three active postings last seen at least six hours ago. Unchecked pages come first, followed by the oldest check at least 24 hours old.
- `/api/v1/internal/publications/report` locks the same source as ingestion. It verifies eligibility, posting identity, URL, title and both timestamps. Each accepted result records the check time and status. Only `CLOSED` changes visibility. A replay or a newer feed observation makes the old report a no-op.
- An import of a previously closed ID clears the closure and restores the link. Reopening alone leaves delivery history untouched. The existing rules for a new publication still apply.

Run `npm run validate:lease-acquisition` then `npm run validate:publications` on the isolated local database to exercise the protected routes, grouped links, stale reports and silent reopening.

## Project setup

Follow the [root setup](../README.md#run-locally) to install packages, create the development environment, generate Prisma Client and apply the database migrations. Run the commands below from `backend/`.

## Compile and run the project

```bash
# development
npm run start

# watch mode
npm run start:dev

# compiled server after migration and seed
npm run start:prod
```

## Run tests

```bash
# unit tests
npm run test

# e2e tests
npm run test:e2e

# test coverage
npm run test:cov
```

## Docker

The [local stack](../README.md#run-in-docker) builds two targets from this directory. The migration job runs Prisma migrate deploy and seeds the source registry. The runtime starts the compiled API under the unprivileged Node user. The API health check reads the source registry so it also verifies database access and scraper authentication.

Use one backend replica with a writable volume mounted at `/app/profile`. A new volume starts with `matching-profile.local.json` copied from the example. Mount the directory so saves can replace the file atomically. The stack disables outbound notifications.

## Observability

The HTTP entry point can enable [NestJS Observe](../README.md#optional-telemetry) under `jobradar-backend`. Set `OBSERVE_ENABLED=true` with the backend's `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` in `backend/.env`. In Compose, use `BACKEND_OBSERVE_ENABLED`, `BACKEND_OBSERVE_APP_KEY` and `BACKEND_OBSERVE_APP_SECRET` in `.env.stack`.

The runtime reports process metrics and traces for the API root, vacancy reads and internal ingestion routes. It skips authentication, the owner profile, unknown paths and Compose source probes. It masks query strings and resource identifiers in traced URLs. Request capture, log forwarding, source context and outgoing instrumentation are disabled. Treat exception messages as potentially visible to the collector. Keep credentials, profile data and raw payloads out of errors.

After a source completion commits, the backend counts `scrape_sources` by source and terminal status, observes `scrape_duration_ms` and increments `scrape_normalized`, `scrape_rejected` and `scrape_created`. Replayed completions and rolled-back transactions do not increment these metrics. An SDK failure leaves the committed receipt unchanged. The counters represent individual provider results, so a two-provider collection can produce two observations.

The runtime wrapper registers Observe before AppModule and passes its matching instrument to NestFactory. Direct AppModule imports for validators and maintenance commands stay independent of telemetry.
