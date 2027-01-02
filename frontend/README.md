# JobRadar frontend

Next.js 16 App Router and React 19 render the owner workspace. Tailwind CSS 4 handles the layout and theme. Base UI powers the [shared select menus](src/components/select-field.tsx) and Lucide provides the icons.

On the dashboard, **Jobico**, **Company careers**, **Web3.career**, **FindWeb3**, **Ashby Web3** and **Lever Web3** filter by publishing platform. Filter by **Blockchain** to narrow the role category independently. Each listing retains its employer name and original link.

| Route | Rendering and interaction |
| --- | --- |
| `/` | Static Google sign-in entry. |
| `/account` | Server-rendered identity, filters, cards and pagination. The preview streams independently. A small client form handles the mobile tray, selects and search clearing. |
| `/account?view=archive` | Confirmed closures with the same filters, pagination and private preview. |
| `/account/sources` | The server reads the enabled boards and their latest attempts from the owner API. Expand **Earlier runs** with native disclosure controls. **Refresh** requests a new snapshot without background polling. |
| `/account/profile` | The server reads the saved profile. The separate editor chunk handles draft skills, proficiency changes and a version-checked save. |
| `/jobs/[id]` | The server validates the ID and renders the private vacancy directly, without a list request. |

### Source health

**Sources** shows the latest attempt and the last full success independently. The timeline runs from oldest to newest, with up to ten recorded attempts per board. Open **Earlier runs** to read the status, runner, Kyiv start time, counts and first error code. A check skipped before acquiring a lease leaves no run. The page uses the account error boundary, its own loading skeleton and a separate missing-route screen. No browser API rewrite or client polling is needed.

The private snapshot includes backend process memory, uptime, database size and query latency. Automatic scraper activity turns red after 60 minutes without a committed result. A reported failure still proves that a runner is active.

**Low volume** compares the latest three scheduled results with the previous five in the ten-run snapshot. All eight must be successful, the baseline median must be at least four and each of the three counts must be at most a quarter of that median. Manual and running checks are ignored. Robota.ua and Web3.career cache detail requests and are excluded from this comparison. A warning calls for inspection of the source. It does not change the stored run status or send a Telegram alert.

## Vercel

Set the project root to `frontend`. For Production, set `JOBRADAR_API_URL=/api/v1` and `JOBRADAR_INTERNAL_API_URL=https://my-api-production.up.railway.app/api/v1` at build time and runtime. Rebuild after changing either value. Replace the example hostname with the generated Railway public domain. The build validates the Railway address and configures six [browser rewrites](src/lib/hosting.ts). Sign-in, callback, logout and profile updates share the Vercel origin. Server reads use the Railway address and allow 90 seconds for a cold start. See the [deployment guide](../deploy/README.md) for OAuth and smoke checks.

## Local development

Follow the [project setup](../README.md#run-locally) and [Google client setup](../backend/README.md#google-owner-sign-in). From `frontend/`, run `npm run dev` and open [JobRadar](http://localhost:3000).

- `JOBRADAR_API_URL` defaults to `http://localhost:4000/api/v1`. Set this public address in `.env.local` before building. The browser uses it for Google sign-in, logout and the profile PUT.
- `JOBRADAR_INTERNAL_API_URL` optionally overrides the base for server reads, including the `/api/v1` prefix. It defaults to the public address. Only use a trusted backend because the server forwards the session cookie.
- Use the same hostname for both public addresses. Ports may differ. The backend sets a host-only cookie, so mixing `localhost` and `127.0.0.1` or using separate public subdomains prevents Next.js from seeing the session. For deployment, route the API and UI through a shared HTTPS hostname. Keep the Google secrets and service keys in the backend.

## Docker

The [local stack](../README.md#run-in-docker) sets `JOBRADAR_STANDALONE=true` during the image build. The runtime serves the traced Next.js server, public assets and static chunks. The public `JOBRADAR_API_URL` must match at build time and at runtime because the home page is static. Private server requests use `JOBRADAR_INTERNAL_API_URL=http://backend:4000/api/v1` inside Compose. A local build without the standalone flag still supports `next start` and the browser suite.

## Rendering and code splitting

- [Routes](src/app/) compose server views. [Private API reads](src/lib/private-api.ts) verify the owner, forward only the session cookie and use uncached requests. The static build contains no owner data.
- [Vacancy components](src/features/vacancies/) split filtering, list navigation and detail rendering. The server prepares the option labels and initial values. Each [filter](src/features/vacancies/filters/filter-select.tsx) submits its choice through the same GET form as the search field. Next.js loads the [editor](src/features/profile/editor.tsx) on its own route. Its navigation link disables prefetching.
- [Shared layout and feedback](src/components/) provide the workspace shell and loading primitives. Tailwind utilities live with the components. [Global CSS](src/app/globals.css) contains the Tailwind entry, tokens and document defaults.
- Route skeletons reserve space during loading. Suspense boundaries separate a new result set from its preview. Errors show **Try again** without backend details. Missing pages, excluded vacancies and an absent profile have recovery links. A signed-out visitor gets the sign-in screen.

## Review vacancies

**Vacancies** loads up to 12 active jobs per page after the backend filters out explicit occupation, primary stack and experience mismatches, with **Newest first** selected by default. Choose **Best match** to rank by score. Enter text and submit to search titles, companies, descriptions and skills. Combine role, level, work format, source and score filters. Changes restart pagination at page one. The URL stores the applied query, page and selected job. Refreshing or navigating back restores that view while the job remains on the page. **Reset** clears the search, filters and sorting. An empty result has a **Clear filters** action.

Open a filter, sort menu or proficiency field with a click, tap or Enter. The check mark identifies the current selection. Navigate with the arrow keys and confirm with Enter. Escape or clicking outside dismisses the menu without changing the selection. Choose the first item to restore the default. Dashboard selections apply immediately. Profile changes stay in the draft until you save.

**Archive** shows the most recently confirmed closures first. When your session expires, signing in from this view reopens the archive with default filters. The OAuth request omits search text and selected filters. Choose **Best match** to sort by score. Search, pagination, preview navigation and **Reset** keep the archive selected. An archived posting shows its reason and check date. **Publication history** lists related IDs, observed closures, reopenings and renewed publication dates. Follow a related listing to see its stored details. A posting that returns to its feed leaves Archive. Its history stays available.

The source link keeps native new-tab navigation. A small client component sends the posting ID and date to `PUT /profile/opened` on a primary or middle click. Successful writes refresh the server-rendered card and link markers. A failed write shows an inline warning and leaves the external link usable. Opening a context menu or viewing the preview does not mark a posting.

Choose a card to read its details. The expand icon **Open vacancy page** opens `/jobs/<uuid>` in the same tab. Use the browser’s Back button to restore the search and selection. Bookmark this address or open it from a new email or Telegram alert. After Google sign-in, the backend redirects to the requested vacancy. An invalid link or a vacancy outside the current selection criteria offers a route back to the dashboard. **All vacancies** in the compact preview restores the current list. Dates use Kyiv time and fall back to the first observation when publication time is unknown. Salary bounds retain the source currency. **Original listing** opens a single active posting in a new tab. A grouped card displays the source names and a count for repeated sites. **Updated** marks the newest publication or discovery. Open **Where to apply** in the preview or full view to choose a separate dated link for each posting. Selecting a source keeps links to the other boards available.

**Match breakdown** shows the best matching track and points for each criterion. An asterisk marks insufficient evidence and half credit. Skill tags distinguish missing skills, insufficient proficiency and unknown levels. With no assessment, the detail view shows the vacancy’s skill tags. A score filter hides unscored jobs and leaves notification delivery unchanged.

## Responsive layout

The dark theme pairs neon-red accents with geometric SVG artwork, a radial score display and text labels for match evidence. Breakpoints use the viewport width in CSS pixels at the default browser font size.

| Width | Behaviour |
| --- | --- |
| 320–672 | A single-column list, a **Filters** tray and full-width previews. |
| 673–959 | Two cards per row and a full-width preview on selection. |
| 960–1248 | Side-by-side panes, with search above the filters. |
| Above 1248 | A single toolbar row and independent list and detail scrolling. Type and controls scale from 1600 to 3200 pixels and the workspace is limited to 100 rem. |

Details use container queries so the score and actions fit both the preview and standalone page. The skill editor adapts its columns to the space available.

## Edit skills

Use a [writable profile](../backend/README.md#owner-profile-api). Open [Profile](http://localhost:3000/account/profile) and choose **All roles** to see each skill once. Search by name or filter by role. Each row shows the skill, its shared proficiency and its assigned roles. The role labels are read-only.

- **Add skill** opens a draft with a name, a proficiency menu and role choices. A specific role filter preselects that role. With **All roles**, select at least one role. Leave the level **Unspecified** if needed.
- **Edit** opens the same fields for an existing skill. A rename or level change applies across all roles. Toggle roles to add or remove assignments, then select **Apply changes**. Cancel or press Escape to discard the dialog edits.
- If a name or alias is already in use, **Edit existing skill** opens that entry. No duplicates are created.
- The trash button in **Edit** asks for confirmation before removing a skill from every role in the draft. Each role needs at least one explicit skill. Add a replacement first if the last one is locked.

All edits stay local until you save. English, experience and location preferences are preserved.

Open **Version history** for an on-demand comparison of names, levels and roles. **Load as draft** stages the entire previous profile, including its other preferences. Save or discard existing changes first. **Discard draft** returns to the last confirmed profile. **Save & rescore** uses the current version guard, including after a restore. Saving a loaded snapshot without edits keeps the original ordering and inline skill levels intact.

**Telegram deliveries** requests the latest 20 delivery records for the configured chat. Review any failed attempt against the chat before confirming a single retry. Reopen the panel to refresh status. The browser never receives the Telegram token, chat ID or message body.

Adding or editing a skill changes the draft. The save button stays visible while changes are pending. Reloading or closing the tab can trigger a browser warning. Select **Save & rescore** and wait for confirmation before leaving the tab. Reopen **Vacancies** to see updated scores. If a save conflicts, reload the current profile and review the changes. If scoring fails after a successful save, save again to retry. A session expiry prompts you to sign in again. **Sign out** revokes the backend session.

## Checks

Run `npm run lint`, `npx --no-install tsc --noEmit`, `npm run test:cov` and `npm run build`. Vitest checks streamed HTML, private API requests, URL parsing and fallbacks. React Testing Library and jsdom exercise form controls and versioned profile saves.

## Browser tests

Run the following from `frontend/` after installing dependencies.

```sh
npx playwright install chromium
npm run build
npm run test:e2e
```

With Google Chrome already installed, skip the Chromium installation and run `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`. Add `JOBRADAR_SCREENSHOTS=1` to save previews in the ignored `test-results/` directory. Playwright starts Next.js on `127.0.0.1:3187` and a synthetic API on `127.0.0.1:3188`. Use Node.js 26 for the fixture. No Google account, production backend, database or delivery credentials are required. Tests verify server HTML, session isolation, skeletons, recovery from failed and missing requests, history navigation, and 16 viewport sizes including both tablet orientations, 4K and 5K.
