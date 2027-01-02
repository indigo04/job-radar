import { expect, it, vi } from "vitest";
import { renderToStaticMarkup as html } from "react-dom/server";
import { job, other, list } from "./fixtures";
import { display, salary } from "../src/features/vacancies/format";
import { JobCard } from "../src/features/vacancies/list/job-card";
import { JobDetails } from "../src/features/vacancies/detail/job-details";
import { Pagination } from "../src/features/vacancies/list/pagination";
import {
  listQuery,
  accountLink,
} from "../src/features/vacancies/filters/query";
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
it.each([
  ["ASHBY_WEB3", "Ashby Web3"],
  ["LEVER_WEB3", "Lever Web3"],
  ["CAREERS", "Company careers"],
  ["JOBICO", "Jobico"],
  ["WEB3_CAREER", "Web3.career"],
  ["FIND_WEB3", "FindWeb3"],
])("filters and labels %s listings", (source, label) => {
  expect(listQuery({ source }).get("source")).toBe(source);
  expect(display(source)).toBe(label);
});

it("formats missing, single and bounded decimal amounts without assuming a period", () => {
  expect(salary(job)).toBe("1,500–2,400 USD");
  expect(salary({ ...job, salaryMin: null })).toBe("Up to 2,400 USD");
  expect(salary({ ...job, salaryMax: null })).toBe("From 1,500 USD");
  expect(salary({ ...job, salaryMax: "1500.00", currency: null })).toBe(
    "1,500",
  );
  expect(salary({ ...job, salaryMax: null, salaryMin: null })).toBe(
    "Undisclosed",
  );
});

it("explains missing evidence, renders source text safely and preserves original links", () => {
  const view = html(<JobDetails job={job} />);
  for (const text of [
    "22.8/40",
    "Check eligible countries",
    "Insufficient information",
    "Missing: Vue",
    "(preferred)",
    "Below level: Nuxt",
    "Level unknown: SQL",
    "2 yrs experience",
    "English: B1",
    "Published",
    "Original listing",
    job.url,
    "noopener noreferrer",
    "&lt;script&gt;",
  ])
    expect(view).toContain(text);
  expect(view).not.toContain("<script>");
  const unscored = html(<JobDetails job={other} />);
  expect(unscored).toContain("First seen");
  expect(unscored).toContain("Excel");
  expect(unscored).toContain("Experience unspecified");
  expect(unscored).not.toContain("Match breakdown");
});

it("renders a fully assessed vacancy without unknown notices or duplicate skill headings", () => {
  const view = html(
    <JobDetails
      standalone
      job={{
        ...job,
        skills: [],
        matchDetails: {
          role: "BACKEND",
          criteria: { role: { weight: 15, points: 15, assessed: true } },
          skills: [],
        },
      }}
    />,
  );
  expect(view).toContain("Backend");
  expect(view).not.toContain("Listed skills");
  expect(view).not.toContain("Insufficient information");
});

it("keeps filter parameters canonical and selection independent of pagination", () => {
  const query = listQuery({
    category: "FULLSTACK",
    seniority: "MIDDLE",
    workFormat: "REMOTE",
    source: "DOU",
    minScore: "50",
    sort: "score",
    page: "2",
    q: " C++ ",
  });
  expect(query.toString()).toBe(
    "q=C%2B%2B&category=FULLSTACK&seniority=MIDDLE&workFormat=REMOTE&source=DOU&minScore=50&sort=score&page=2",
  );
  expect(accountLink(query, { job: "first" })).toContain("page=2&job=first");
  expect(accountLink(query)).not.toContain("job=");
  expect(
    accountLink(
      listQuery({
        page: "100001",
        source: ["DOU"],
        q: " ",
        category: "invalid",
      }),
    ),
  ).toBe("/account");
  expect(listQuery({ q: "a".repeat(300) }).get("q")).toHaveLength(200);
  const last = html(
    <Pagination page={{ ...list, page: 2, hasNext: false }} query={query} />,
  );
  expect(last).toContain("page=1");
  expect(last).toContain("disabled");
  expect(last).not.toContain("page=3");
});

it("keeps every named board link, including same-day reposts and a missing publication date", () => {
  const publications = ["ROBOTA_UA", "DJINNI", "ROBOTA_UA"].map((name, i) => ({
    id: String(i),
    opened: i === 0,
    name,
    url: "https://example.org/apply/" + i,
    firstSeenAt: job.firstSeenAt,
    publishedAt: i ? job.publishedAt : null,
  }));
  const grouped = { ...job, activityAt: "2026-03-01T23:00:00Z", publications };
  const output = html(<JobDetails job={grouped} />);
  expect(output).toContain("Updated 2 Mar 2026");
  expect(output).toContain("First seen 1 Feb 2026");
  expect(output).toContain("Published 31 Jan 2026");
  expect(output).not.toContain("Original listing");
  expect(output.match(/target="_blank"/gu)).toHaveLength(3);
  for (const { url } of publications) expect(output).toContain(url);
  const card = html(
    <JobCard job={grouped} selected={false} href="/account?job=first" />,
  );
  expect(card).toContain("Robota.ua ×2 · Djinni");
  expect(card).toContain("Updated 2 Mar 2026");
  expect(card).toContain("Opened 1/3");
  expect(
    html(
      <JobCard
        job={{ ...job, publications: publications.slice(0, 1) }}
        selected={false}
        href="/account"
      />,
    ),
  ).toContain("Opened</span>");
  expect(
    html(
      <JobDetails job={{ ...job, publications: publications.slice(0, 1) }} />,
    ),
  ).toContain("Original listing");
});

it("uses archive sort defaults and ignores unsupported views", () => {
  expect(accountLink(listQuery({ sort: "newest" }))).toBe("/account");
  expect(accountLink(listQuery({ view: "archive", sort: "newest" }))).toBe(
    "/account?view=archive",
  );
  expect(
    accountLink(listQuery({ view: "archive", sort: "score" }), { page: "2" }),
  ).toBe("/account?view=archive&sort=score&page=2");
  expect(accountLink(listQuery({ view: "hidden" }))).toBe("/account");
});

it("preserves active alternatives and distinguishes renewals from reopening", () => {
  const time = "2026-12-30T15:30Z";
  const seen = {
    jobId: job.id,
    name: "DOU",
    observedAt: time,
    previousPublishedAt: null,
    publishedAt: null,
  };
  const closed = {
    ...job,
    source: { name: "CAREERS" },
    closedAt: time,
    publications: [
      {
        id: "available",
        name: "DOU",
        url: "https://example.org/available",
        publishedAt: null,
        firstSeenAt: time,
      },
    ],
  };
  const view = html(
    <JobDetails
      job={{
        ...closed,
        history: [
          { ...seen, kind: "CLOSED" },
          {
            ...seen,
            kind: "REPUBLISHED",
            previousPublishedAt: "2026-12-03T00:00Z",
            publishedAt: "2026-12-29T00:00Z",
          },
          { ...seen, kind: "REOPENED" },
          { ...seen, kind: "FIRST_SEEN", jobId: "related" },
        ],
      }}
    />,
  );
  for (const label of [
    "permanently removed",
    "Publication history",
    "Closure confirmed",
    "Listed again",
    "3 Dec 2026 → 29 Dec 2026",
    "Where to apply",
    "https://example.org/available",
    "/jobs/related",
  ])
    expect(view).toContain(label);
  expect(view).not.toContain(job.url);
  expect(
    html(
      <JobDetails
        job={{ ...job, history: [{ ...seen, kind: "FIRST_SEEN" }] }}
      />,
    ),
  ).not.toContain("Publication history");
});
