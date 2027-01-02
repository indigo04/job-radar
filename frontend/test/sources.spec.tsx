import { lowVolume } from "../src/features/sources/volume";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import SourcesPage from "../src/app/account/sources/page";
import Loading from "../src/app/account/sources/loading";
import NotFound from "../src/app/account/sources/not-found";
import type { SourceRun } from "../src/features/sources/types";
import { readWorkspace } from "../src/lib/private-api";

vi.mock("../src/lib/private-api", () => ({ readWorkspace: vi.fn() }));
const workspace = vi.mocked(readWorkspace);
const owner = { name: null, email: "owner@example.test" };
const date = "2027-01-01T12:00:00.000Z";
const system = {
  measuredAt: date,
  lastAutomaticAt: null,
  databaseBytes: 1048576,
  databaseMs: 6,
  memoryBytes: 2097152,
  uptimeSeconds: 60,
};
const run: SourceRun = {
  trigger: "GITHUB_ACTIONS",
  status: "PARTIAL",
  startedAt: date,
  finishedAt: date,
  jobsNormalized: 4,
  jobsCreated: 1,
  jobsRejected: 1,
  code: "HTTP_ERROR",
  httpStatus: 503,
};

it("distinguishes signed out, empty, loading and missing states", async () => {
  workspace
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ owner, data: { system, sources: [] } });
  expect(renderToStaticMarkup(await SourcesPage())).toContain(
    "Sign in with Google",
  );
  expect(workspace).toHaveBeenCalledWith("/sources/health");
  expect(renderToStaticMarkup(await SourcesPage())).toContain(
    "No sources enabled",
  );
  expect(renderToStaticMarkup(<Loading />)).toContain("Loading source health");
  expect(renderToStaticMarkup(<NotFound />)).toContain(
    "Source history is unavailable",
  );
});

it("renders recent runs with clock, error and origin without inventing a success", async () => {
  workspace.mockResolvedValueOnce({
    owner,
    data: {
      system: { ...system, lastAutomaticAt: date },
      sources: [
        { name: "DOU", lastSuccessAt: null, runs: [] },
        {
          name: "DJINNI",
          lastSuccessAt: null,
          runs: [
            {
              ...run,
              status: "FAILED",
              code: "LEASE_EXPIRED",
              httpStatus: null,
              trigger: "MANUAL",
            },
          ],
        },
        {
          name: "WEB3_CAREER",
          lastSuccessAt: date,
          runs: [
            {
              ...run,
              trigger: "LOCAL",
              status: "RUNNING",
              finishedAt: null,
              code: null,
              httpStatus: null,
            },
            run,
          ],
        },
      ],
    },
  });
  const html = renderToStaticMarkup(await SourcesPage());
  for (const text of [
    "0 min ago",
    "1.0 MiB · 6 ms",
    "No runs",
    "Never",
    "Web3.career",
    "14:00",
    "Mac",
    "Manual",
    "GitHub Actions",
    "Partial",
    "Awaiting completion",
    "4 processed · 1 new · 1 rejected",
    "Earlier runs (1)",
    "HTTP_ERROR · HTTP 503",
    "LEASE_EXPIRED",
  ])
    expect(html).toContain(text);
  expect(html).not.toContain("LEASE_EXPIRED · HTTP");
});

it("flags a sustained drop on complete feeds without confusing cached or interrupted runs", async () => {
  const sample = (jobsNormalized: number): SourceRun => ({
    ...run,
    status: "SUCCESS",
    jobsNormalized,
    code: null,
  });
  const source = {
    name: "DOU",
    lastSuccessAt: date,
    runs: [2, 2, 0, 8, 5, 8, 9, 11].map(sample),
  };
  expect(lowVolume(source)).toBe(true);
  for (const name of ["ROBOTA_UA", "WEB3_CAREER"])
    expect(lowVolume({ ...source, name })).toBe(false);
  for (const runs of [
    [run, ...source.runs],
    [sample(3), ...source.runs],
    Array(8).fill(sample(0)),
  ])
    expect(lowVolume({ ...source, runs })).toBe(false);
  workspace.mockResolvedValueOnce({
    owner,
    data: {
      system: { ...system, lastAutomaticAt: "2027-01-01T11:00:00Z" },
      sources: [source],
    },
  });
  const html = renderToStaticMarkup(await SourcesPage());
  expect(html).toContain("Low volume");
  expect(html).toContain('class="text-bright">60 min ago');
});
