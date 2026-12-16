import { expect, it } from "vitest";
import { renderToStaticMarkup as html } from "react-dom/server";
import { job, other, list } from "./fixtures";
import { salary } from "../src/features/vacancies/format";
import { JobDetails } from "../src/features/vacancies/detail/job-details";
import { Pagination } from "../src/features/vacancies/list/pagination";
import {
  listQuery,
  accountLink,
} from "../src/features/vacancies/filters/query";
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
    sort: "newest",
    page: "2",
    q: " C++ ",
  });
  expect(query.toString()).toBe(
    "q=C%2B%2B&category=FULLSTACK&seniority=MIDDLE&workFormat=REMOTE&source=DOU&minScore=50&sort=newest&page=2",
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
