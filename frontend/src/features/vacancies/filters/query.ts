export const filters = [
  [
    "category",
    "All roles",
    ["FRONTEND", "FULLSTACK", "BACKEND", "BLOCKCHAIN", "OTHER"],
  ],
  [
    "seniority",
    "All levels",
    [
      "TRAINEE",
      "JUNIOR",
      "STRONG_JUNIOR",
      "MIDDLE",
      "SENIOR",
      "LEAD",
      "UNKNOWN",
    ],
  ],
  ["workFormat", "Work format", ["REMOTE", "HYBRID", "OFFICE", "UNKNOWN"]],
  [
    "source",
    "All sources",
    [
      "DOU",
      "DJINNI",
      "JOBICO",
      "WORK_UA",
      "ROBOTA_UA",
      "ASHBY_WEB3",
      "LEVER_WEB3",
      "CAREERS",
      "WEB3_CAREER",
      "FIND_WEB3",
    ],
  ],
  ["minScore", "Any score", ["50", "60", "70", "80", "90"]],
] as const;

export type SearchParams = Record<string, string | string[] | undefined>;

/** Keep view-only selection and arbitrary URL parameters out of the strict API contract. */
export function listQuery(params: SearchParams) {
  const query = new URLSearchParams();
  if (typeof params.q === "string" && params.q.trim())
    query.set("q", params.q.trim().slice(0, 200));
  for (const [key, , options] of filters) {
    const value = params[key];
    if (typeof value === "string" && options.some((option) => option === value))
      query.set(key, value);
  }
  if (params.view === "archive") {
    query.set("view", "archive");
    if (params.sort === "score") query.set("sort", "score");
  } else if (params.sort === "newest") query.set("sort", "newest");
  if (
    typeof params.page === "string" &&
    /^[1-9]\d*$/.test(params.page) &&
    Number(params.page) <= 100000
  )
    query.set("page", params.page);
  return query;
}

/** Build links from the current canonical query without mutating sibling destinations. */
export function accountLink(
  query: URLSearchParams,
  changes: Record<string, string> = {},
) {
  const next = new URLSearchParams(query);
  for (const [key, value] of Object.entries(changes)) next.set(key, value);
  return next.size ? "/account?" + next : "/account";
}
