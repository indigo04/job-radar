# JobRadar scraper

The standalone NestJS CLI collects vacancies from Djinni, DOU, Robota.ua, Jobico, company careers and Web3 boards, normalizes them and submits them to the [JobRadar API](../backend/README.md) under a per-source lease.

## MacBook collection for the hosted dashboard

Follow the [deployment guide](../deploy/README.md) and use the [hosted environment template](../deploy/scraper.env.example). From this directory, build with `npm run build` and run `node --env-file=.env.production dist/main.js plan` before switching to `once` or enabling the automatic runners. Use the backend's HTTPS Railway public address and shared ingestion key. Keep the database, Google, Observe and notification credentials on the backend. The longer API timeouts allow for a sleeping instance.

## Availability checks

The [Neon watchdog](../deploy/README.md#external-timer) runs independently of collection. Set `JOBRADAR_PUBLIC_API_URL` for the Railway root and `JOBRADAR_PUBLIC_WEB_URL` for the Vercel origin to monitor the API, owner guard and sign-in screen together. With only the API URL, the function retains its original wake-only behavior. Build with `npm run build:watchdog`. The scheduled handler uses no scraper or Google credentials.

## Additional sources

Run `npm run diagnostics:live -- jobico careers web3_career find_web3` from this directory to preview the newest public listings. Replay saved candidates with `npm run diagnostics:offline -- diagnostics/<timestamp> jobico careers web3_career find_web3`. Review each summary and failures file. Live candidate counts exclude roles rejected before normalization. Offline replay still processes every record in the historical fixtures.

| Dashboard filter | Source | Collection scope |
| --- | --- | --- |
| Jobico | `JOBICO` | Validate the complete [daily XML snapshot](https://jobico.io/developers) and select developer roles. Both scheduled runners skip successful Jobico runs younger than 60 minutes. Manual runs bypass this guard. |
| Company careers | `CAREERS` | Read direct employer vacancy lists and public Ashby, Lever and Breezy boards. Each employer has its own ID prefix. The registry URL is representative. The adapter defines the actual origins. |
| Web3.career | `WEB3_CAREER` | Read the first Solidity, Front-end, Full-stack and Remote Developer pages. Join embedded descriptions by company and title, skip ambiguous matches and deduplicate developer cards by numeric ID before opening missing details. |
| FindWeb3 | `FIND_WEB3` | Read the first [engineering page](https://findweb3.com/jobs/engineering), then open developer postings using validated FindWeb3 IDs. |

The [direct career pages](src/adapters/careers/careers.parser.ts) cover WebbyLab, Cleveroad and Softjourn. The [employer registry](src/adapters/careers/career-boards.ts) adds 46 Ashby and six Lever boards, including [Ideals](https://jobs.ashbyhq.com/ideals), [UFORCE](https://jobs.ashbyhq.com/uforce), [Sine Engineering](https://jobs.ashbyhq.com/Sine%20Engineering), Readdle, OBRIO, Welltech, Preply, airSlate, Ajax Systems, OpenSea and Ledger. The [Breezy registry](src/adapters/careers/breezy.ts) adds 15 direct employer boards, including [Apriorit](https://apriorit.breezy.hr/), [Developex](https://developex.breezy.hr/), [Gunzilla Games](https://gunzilla-games.breezy.hr/), Genesis, BetterMe, Kindgeek, Leobit and Uptech. An empty board contributes no jobs and remains eligible for the next collection. All 70 employers share one source. Ashby and Lever candidates need remote metadata or relocation wording. The matcher evaluates work arrangements and geography separately. Candidate pools and unrelated roles are filtered by [title and description](src/adapters/developer-listing.ts). An unavailable employer produces a rejected entry. Other employers can still contribute valid jobs. A partial run does not advance the last success timestamp.

Web3.career can serve category pages containing cards only. For each missing description the scraper verifies the canonical job URL and employer on the detail page. It uses the full title and original publication date from the JobPosting and keeps the visible workplace from the card. A newer card timestamp alone cannot trigger another alert. A 404 or 410 skips the unavailable detail. Other detail failures are recorded individually, and a 403 or 429 stops further detail requests for that run.

The Web3.career parser accepts ISO 8601 publication times with an explicit offset or `Z` and older timestamps such as `2026-12-15 12:00:00 +0200`. It normalizes both to UTC and rejects invalid dates or missing time zones. Run `npm run diagnostics:live -- web3_career` to check all four categories without writing to the backend.

After `npm run build`, run `npm run check:web3` or select **Actions → Check Web3.career → Run workflow** on `main`. This manual check reads all four categories without cached IDs, JobRadar credentials, snapshots or backend writes. Look for `WEB3_CAREER_CHECK` in the log. It requires a full success with at least one validated description. Empty, failed and partial runs fail the check. Counts describe adapter output after role filtering. This check does not update production health or trigger alerts.

If one Web3.career category fails, the scraper retains listings from available categories and reports the failure. If all categories fail, the source fails. The fallback workflow exposes only a source identifier, status, error code and numeric HTTP status for failed or partial results.

When extending the registry, check the case-sensitive board slug, employer identity, posting URLs and board size before activation. Run live diagnostics and check for rejected employers. Only the first successful inventory of the entire source is silent. A later employer addition to an already active source can trigger alerts for previously unseen IDs.

The new HTML, Ashby and Lever reads are sequential, use two-second delays, cap responses at 5 MiB and reject redirects. They cover the listed pages only. There is no browser, mailbox or authenticated API dependency. CryptoJobsList and Peiko are outside the collection list. Review the [deployment steps](../deploy/README.md#activate-additional-sources) before writing to the backend.

## Web3 employers

| Source | Public postings | Employers |
| --- | --- | --- |
| `ASHBY_WEB3` | [Ashby Job Postings API](https://developers.ashbyhq.com/docs/public-job-posting-api) | 0x, Alchemy, Helius, Kraken, Morpho, Phantom, Uniswap Labs |
| `LEVER_WEB3` | [Lever Postings API](https://github.com/lever/postings-api) | CoinGecko, Crypto.com, Offchain Labs, Animoca Brands |

Run `npm run diagnostics:live -- ashby_web3 lever_web3` in this directory to preview the feeds without a backend. Replay the saved listings with `npm run diagnostics:offline -- diagnostics/<timestamp> ashby_web3 lever_web3`. See [activation](../deploy/README.md#activate-web3-boards) before running `node --env-file=.env.production dist/main.js once ASHBY_WEB3 LEVER_WEB3`.

- The [board list](src/adapters/web3/web3.adapter.ts) fixes the employers and request origins. Each sweep uses one public JSON request per employer before retries, a two-second delay per request and a 5 MiB response limit. A failed board request or malformed feed fails that platform's sweep so its freshness stays unchanged. The other platform has an independent lease.
- The [parser](src/adapters/web3/web3.parser.ts) selects developer titles, skips unlisted Ashby jobs and retains Lever requirement lists. It verifies the provider, employer and UUID in each original URL. It uses Ashby's publication time and Lever's creation time. Availability depends on the employers' public postings.
- The backend evaluates each listing against the active profile. An employer's industry alone does not qualify a job as Blockchain. New IDs on either platform remain separate application links even when the dashboard groups their descriptions.

## Robota.ua

The opt-in adapter reads JSON from `https://api.rabota.ua/vacancy/search` and `https://api.rabota.ua/vacancy/?id=…`. These endpoints are unversioned. It searches for frontend, fullstack, React, Node.js, TypeScript, JavaScript, Web3, Solidity and blockchain. It selects developer titles, deduplicates numeric IDs across keywords and loads full active descriptions. The dashboard links to the original Robota.ua posting. Dedicated contact and tracking fields are discarded. Text in a public description can still include contact details.

- Run `npm run diagnostics:live -- robota_ua` from this directory to inspect local snapshots without contacting the backend. Keep snapshots private. Replay with `npm run diagnostics:offline -- diagnostics/<directory> robota_ua`.
- Add `ROBOTA_UA` to `SCRAPER_ENABLED_SOURCES` and [enable the registry row](../deploy/README.md#activate-robotaua). Use `node dist/main.js once ROBOTA_UA` for a complete manual refresh. The first import scores jobs without sending historical alerts.
- Each keyword uses pages of 50 results with a ten-page safety limit. Requests are sequential with a two-second delay and a 2 MiB response limit. An incomplete search, invalid detail response or exhausted retry fails the run. Inactive postings and detail HTTP 404s are skipped.
- Salary fields are interpreted as UAH. Zero means undisclosed. Dates without an offset are treated as Kyiv local time. Work format and workload use named attributes and description evidence.
- Both scheduled runners always search for new IDs. For Robota.ua and Web3.career, the backend lease can include up to 5,000 active IDs observed in the previous six hours. Only those detail requests are skipped. An edit may therefore take six hours plus the next check to appear. Counts reflect downloaded listings. Missing hints cause a complete refresh.

## Automatic collection

Use the [installation and recovery guide](../deploy/README.md#automatic-collection). These one-shot commands support DJINNI, DOU, ROBOTA_UA, ASHBY_WEB3, LEVER_WEB3, JOBICO, CAREERS, WEB3_CAREER and FIND_WEB3. Neither starts the long-running scheduler or uses its interval.

- `node --env-file=.env.production dist/main.js watch` is the local LaunchAgent tick. It reads the public filtered Djinni RSS and DOU remote feed. New Djinni IDs or new DOU IDs with likely developer titles trigger the corresponding full adapter after a three-minute freshness guard. Other DOU titles and edits are picked up by the regular searches. Feed order alone has no effect. The other sources use the regular window with the additional hourly freshness check for Jobico. The private working directory holds only IDs and timing in `.jobradar-*.json` checkpoints. A missing checkpoint prompts a regular check.
- `node --env-file=.env.production dist/main.js fallback` checks the API directly. It works independently of the Mac, RSS and local files. Run it only when testing the GitHub fallback. It can write real data.

The local tick checks each 20-minute time window. Both normal checks and the fallback skip successes younger than 15 minutes. Failed or unfinished attempts get a 15-minute cooldown. The local tick also backs off for 15 minutes after a feed failure, during which the fallback can still use the full adapter. Feed hints never enter the database. A full run still validates source enablement, acquires a lease, renews it and confirms persistence. A skip is a normal scheduled outcome. A failed or partial import exits nonzero. Scheduling alone does not enable notifications.

### Original listing checks

After the imports in a scheduled run, each successful source can trigger up to three older posting checks. All nine supported integrations use this mechanism. Manual collections, diagnostics and skipped, partial or failed sources skip these checks. The scraper calls `POST /api/v1/internal/publications/due` and reports inspected snapshots to `POST /api/v1/internal/publications/report`. The backend credential stays on the internal transport.

The public client checks the provider hostname, path and identifier format before each request. It waits two seconds between requests and uses a five-second timeout, a 2 MiB limit and no redirects or retries.

| Source | Evidence for hiding an individual link |
| --- | --- |
| Djinni and DOU | Matching title with Djinni’s inactive badge or DOU’s inactive suffix |
| Robota.ua | The public API returns `isActive: false` with matching vacancy and company IDs |
| Jobico | After a successful XML import, the [public get_job method](https://jobico.io/en/developers) explicitly returns `found: false` for the stored slug. Tracking parameters are dropped |
| Web3.career, FindWeb3, Ashby, Lever and company careers | HTTP 410 on the validated original page, or a matching heading or JobPosting title with an explicit closure label and no conflicting apply action |

Employer links are restricted to configured boards and sites. Missing feed entries, past dates, HTTP 404, access challenges and ambiguous pages cannot close a posting by themselves. A failed request records `UNKNOWN` and ends that provider’s batch. A failed check never changes the import result. A live listing can be checked again after 24 hours.

### Optional external clock

Run `npm run build:timer` to bundle the isolated [Neon trigger handler](src/timer/index.ts) into `dist/timer/index.mjs`. This build uses esbuild and the Neon trigger SDK from the development dependencies. The Mac and GitHub CLI processes never import the timer. Follow the [external timer guide](../deploy/README.md#external-timer) for the dispatch secret and schedule. Do not add the dispatch token to the scraper environment.

Run `npm run build:watchdog` separately to bundle the [wake handler](src/timer/watchdog.ts) into `dist/watchdog/index.mjs`. Its [Neon schedule](../deploy/README.md#watchdog-wake-timer) checks the public API every 20 minutes. Deploy only this bundle to the watchdog function. It has no GitHub dispatch or scraper credentials.

## Project setup

Use `npm ci` from `scraper/` for offline development. For end-to-end collection, follow the [local setup](../README.md#run-locally).

## Run the scraper

Run these commands from `scraper/`. Configure `SCRAPER_ENABLED_SOURCES` in
`.env` using `.env.example` as a template. The default plan works offline.

```bash
npm run build
node dist/main.js plan
```

For collection, start the backend and set `API_URL` to its versioned root
(for example `http://localhost:4000/api/v1`). Set `INTERNAL_API_KEY` to the
same 64-character lowercase hexadecimal key on both sides. Each source must
have an adapter and be enabled both locally and on the backend.

```bash
# Collect all locally configured sources or request a subset.
node dist/main.js once
node dist/main.js once djinni dou

# Set SCRAPER_SCHEDULER_ENABLED=true before starting the scheduler.
node dist/main.js schedule
```

The scheduler waits `SCRAPE_INTERVAL_MINUTES` before each run. The scraper
acquires a lease per source, renews it during collection and waits for the
backend to confirm the result. A busy source is skipped. A failed renewal
prevents submission. The one-shot command exits with code 0 on full success
and 1 for a partial, failed or skipped run.

Each internal API operation allows up to three attempts with the same validated
payload. Network errors, timeouts and HTTP 408, 500, 502, 503 and 504 are
eligible for retry. HTTP 429 requires a valid `Retry-After` header. The two
backoff delays are 250 and 500 ms plus up to 99 ms of jitter. A longer
server-requested wait takes precedence up to five seconds. Above that limit the
operation stops. Authentication, lease conflicts and invalid responses end
the operation immediately. Each attempt uses the configured request timeout.

Use `npm run validate:pipeline` for an offline run with saved provider data.
For the local HTTP and PostgreSQL check, build both applications and run
`npm --prefix ../backend run validate:lease-acquisition` first. Then run
`npm run validate:backend-api-integration` alone against `jobradar_lease_test`.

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

The [local stack](../README.md#run-in-docker) runs the CLI on demand. After `npm run stack:up`, use `npm run stack:plan` from the repository root to inspect the plan without collecting vacancies. The scraper shares the backend network namespace to reach the internal API on loopback. It receives only the ingestion key and scraper settings. A separately hosted scraper must use HTTPS for remote API calls.

## HTTP contract

The scraper runs as a CLI and exposes no HTTP routes. Its backend calls are documented under **Scraper** in the [backend Swagger UI](http://localhost:4000/api/docs) and [OpenAPI JSON](http://localhost:4000/api/docs/openapi.json). The CLI reads the source registry, acquires a run, renews it and submits a terminal result. Reuse the request ID and lease token for retries and preserve the exact result on completion replay. The health check is available separately.

After building both apps, run `npm --prefix backend run validate:openapi` and `npm --prefix scraper run validate:backend-api-contract` from the repository root to check the published API and client compatibility.

## Observability

The CLI logs individual attempts, skipped sources and collection totals locally. The [backend](../backend/README.md#observability) reports committed results to NestJS Observe. The scraper has no Observe SDK or credentials. Inspect the CLI logs for errors before submission and when the backend is unreachable.
