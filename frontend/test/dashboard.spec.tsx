import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Account from "../src/app/account/page";
import ProfilePage from "../src/app/account/profile/page";
import VacancyPage from "../src/app/jobs/[id]/page";
import { Results } from "../src/features/vacancies/list/results";
import { Preview } from "../src/features/vacancies/detail/preview";
import { readPrivate } from "../src/lib/private-api";
import {
  api,
  owner,
  snapshot,
  list,
  job,
  other,
  json,
  failed,
} from "./fixtures";

const jar = vi.hoisted(
  () => new Map<string, { name: string; value: string }>(),
);
vi.mock("next/headers", () => ({ cookies: async () => jar }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (url: string) => {
    throw new Error("REDIRECT " + url);
  },
  useRouter: () => ({}),
}));

const http = vi.fn<typeof fetch>();
const id = "33421276-beb7-40ad-b974-1a0b4a3f8a24";
const show = (value: string) =>
  VacancyPage({ params: Promise.resolve({ id: value }) });
const account = (params: Record<string, string | string[]> = {}) =>
  Account({ searchParams: Promise.resolve(params) });
const token = "x".repeat(43);

beforeEach(() => {
  jar.set("jr_session", { name: "jr_session", value: token });
  vi.stubEnv("JOBRADAR_API_URL", api);
  vi.stubEnv("JOBRADAR_INTERNAL_API_URL", undefined);
  vi.stubGlobal("fetch", http);
});
afterEach(() => {
  jar.clear();
  http.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** Wait for the nested preview boundary to resolve, not just the initial shell. */
async function markup(view: React.ReactElement) {
  const stream = await renderToReadableStream(view);
  await stream.allReady;
  // React separates adjacent streamed text nodes with empty HTML comments.
  return (await new Response(stream).text()).replaceAll("<!-- -->", "");
}

it("retains the selected card when a newer listing becomes its representative", async () => {
  const grouped = {
    ...other,
    publications: [
      {
        id: "earlier",
        name: "DOU",
        url: job.url,
        firstSeenAt: job.firstSeenAt,
        publishedAt: null,
      },
    ],
  };
  http
    .mockResolvedValueOnce(json(owner))
    .mockResolvedValueOnce(json({ ...list, items: [job, grouped] }))
    .mockResolvedValueOnce(json(grouped));
  const view = await markup(await account({ job: "earlier" }));
  expect(view).toContain("Analyse data");
  expect(http.mock.calls[2][0]).toBe(api + "/jobs/second");
});

it("streams the selected preview while forwarding only the secure session to the internal API", async () => {
  const internal = "http://backend.test/api/v1";
  vi.stubEnv("JOBRADAR_INTERNAL_API_URL", internal + "/");
  jar.set("__Host-jr_session", { name: "__Host-jr_session", value: token });
  jar.set("unrelated", { name: "unrelated", value: "ignored" });
  http
    .mockResolvedValueOnce(json(owner))
    .mockResolvedValueOnce(json(list))
    .mockResolvedValueOnce(json(other));
  const view = await markup(
    await account({
      job: "second",
      q: " React & UI ",
      minScore: "50",
      unknown: "x",
    }),
  );
  expect(http.mock.calls.map(([url]) => url)).toEqual([
    internal + "/auth/me",
    internal + "/jobs?pageSize=12&q=React+%26+UI&minScore=50",
    internal + "/jobs/second",
  ]);
  for (const [, options] of http.mock.calls) {
    expect(options).toMatchObject({
      cache: "no-store",
      redirect: "error",
      headers: { Cookie: "__Host-jr_session=" + token },
    });
    expect(Object.keys(options!.headers!)).toEqual(["Cookie"]);
  }
  for (const content of [
    "13 results",
    "Owner",
    api + "/auth/logout",
    "Analyse data",
    "Unscored",
    "+1",
    "/account/profile",
    "All vacancies",
  ])
    expect(view).toContain(content);
  for (const privateText of [internal, token, "ignored", "Bearer"])
    expect(view).not.toContain(privateText);
});

it("limits previews to the current result page and uses the owner's email when unnamed", async () => {
  http
    .mockResolvedValueOnce(json({ ...owner, name: null }))
    .mockResolvedValueOnce(json(list))
    .mockResolvedValueOnce(json(job));
  const view = await markup(await account({ job: "../../profile" }));
  expect(view).toContain(owner.email);
  expect(view).toContain("Match breakdown");
  expect(view).toContain('href="/jobs/first"');
  expect(http.mock.calls.at(-1)![0]).toBe(api + "/jobs/first");
});

it("keeps an empty search distinct from a missing route and does not request details", async () => {
  http
    .mockResolvedValueOnce(json(owner))
    .mockResolvedValueOnce(json({ ...list, items: [], total: 0 }));
  const view = await markup(await account());
  expect(view).toContain("No vacancies found");
  expect(view).toContain("Clear filters");
  expect(http).toHaveBeenCalledTimes(2);
});

it("does not send absent or malformed credentials and preserves a valid sign-in destination", async () => {
  jar.clear();
  expect(renderToStaticMarkup(await account())).toContain(
    "Sign in with Google",
  );
  expect(
    renderToStaticMarkup(await account({ view: "archive", q: "private" })),
  ).toContain('href="' + api + '/auth/google?view=archive"');
  expect(
    renderToStaticMarkup(await account({ view: "//other.example" })),
  ).toContain('href="' + api + '/auth/google"');
  expect(renderToStaticMarkup(await show(id))).toContain(
    api + "/auth/google?jobId=" + id,
  );
  jar.set("jr_session", { name: "jr_session", value: "invalid" });
  expect(renderToStaticMarkup(await ProfilePage())).toContain(
    "Sign in with Google",
  );
  await expect(show("../profile")).rejects.toThrow("NOT_FOUND");
  expect(http).not.toHaveBeenCalled();
});

it("returns to the archive without exposing filters after a rejected session", async () => {
  http.mockResolvedValueOnce(failed(401));
  const page = renderToStaticMarkup(
    await account({ view: "archive", q: "confidential", job: id }),
  );
  expect(page).toContain('href="' + api + '/auth/google?view=archive"');
  expect(page).not.toContain("confidential");
  expect(page).not.toContain(id);
  expect(http).toHaveBeenCalledTimes(1);
});

it("keeps identity and expired sessions out of unauthorized responses", async () => {
  http
    .mockResolvedValueOnce(failed(403))
    .mockResolvedValueOnce(json(owner))
    .mockResolvedValueOnce(failed(401))
    .mockResolvedValueOnce(failed(401));
  expect(renderToStaticMarkup(await account())).not.toContain("Vacancies");
  expect(renderToStaticMarkup(await show(id))).toContain("Sign in with Google");
  await expect(Preview({ id })).rejects.toThrow("REDIRECT /");
  http.mockResolvedValueOnce(failed(401));
  await expect(Results({ query: new URLSearchParams() })).rejects.toThrow(
    "REDIRECT /",
  );
  expect(http).toHaveBeenCalledTimes(5);
});

it("routes missing and failed responses to separate Next boundaries", async () => {
  http
    .mockResolvedValueOnce(json(owner))
    .mockResolvedValueOnce(failed(404))
    .mockResolvedValueOnce(failed(503));
  await expect(show(id)).rejects.toThrow("NOT_FOUND");
  await expect(readPrivate("/profile")).rejects.toThrow("API unavailable");
});

it("loads the profile only on its route and the standalone vacancy without fetching a list", async () => {
  http
    .mockResolvedValueOnce(json(owner))
    .mockResolvedValueOnce(json(snapshot))
    .mockResolvedValueOnce(json(owner))
    .mockResolvedValueOnce(json({ ...job, id }));
  const editor = renderToStaticMarkup(await ProfilePage());
  expect(editor).toContain("Matching profile");
  expect(editor).toContain("Codex level");
  const view = renderToStaticMarkup(await show(id));
  expect(view).toContain("Listed skills");
  expect(view).toContain("Web developer");
  expect(view).not.toContain("Open vacancy page");
  expect(http.mock.calls.map(([url]) => url)).toEqual([
    api + "/auth/me",
    api + "/profile",
    api + "/auth/me",
    api + "/jobs/" + id,
  ]);
});

it("keeps archive membership in selection, sorting, reset and old notification links", async () => {
  const closed = { ...job, closedAt: "2026-12-27T12:30:00Z", publications: [] };
  http
    .mockResolvedValueOnce(json(owner))
    .mockResolvedValueOnce(
      json({ ...list, total: 1, hasNext: false, items: [closed] }),
    )
    .mockResolvedValueOnce(json(closed));
  const view = await markup(
    await account({ view: "archive", sort: "score", job: closed.id }),
  );
  expect(http.mock.calls[1][0]).toContain("view=archive&sort=score");
  expect(view).toContain("Back to archive");
  expect(view).toContain("1 result<");
  expect(view).toContain("Closed · 27 Dec 2026");
  expect(view).toContain("Djinni marked the listing as inactive.");
  expect(view).toContain('name="view" value="archive"');
  expect(view).not.toContain("Original listing");
  expect(view).not.toContain("Where to apply");
  http.mockResolvedValueOnce(json(owner)).mockResolvedValueOnce(json(closed));
  const bookmark = await markup(await show(id));
  expect(bookmark).toContain("Closure confirmed");
  expect(bookmark).toContain("/account?view=archive");
});

it("keeps the archive reset link when filters find nothing", async () => {
  http
    .mockResolvedValueOnce(json(owner))
    .mockResolvedValueOnce(json({ ...list, total: 0, items: [] }));
  const view = await markup(await account({ view: "archive", q: "empty" }));
  expect(view).toContain("No archived vacancies found");
  expect(view).toContain("Last closed");
  expect(view).toContain('href="/account?view=archive"');
});
