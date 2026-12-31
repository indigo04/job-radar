import type { JobSummary, Publication } from "./types";
const labels: Record<string, string> = {
  DOU: "DOU",
  DJINNI: "Djinni",
  JOBICO: "Jobico",
  ASHBY_WEB3: "Ashby Web3",
  LEVER_WEB3: "Lever Web3",
  CAREERS: "Company careers",
  WEB3_CAREER: "Web3.career",
  FIND_WEB3: "FindWeb3",
  WORK_UA: "Work.ua",
  ROBOTA_UA: "Robota.ua",
  FRONTEND: "Frontend",
  FULLSTACK: "Full-stack",
  BLOCKCHAIN: "Blockchain",
  STRONG_JUNIOR: "Strong junior",
  FULL_TIME: "Full-time",
  PART_TIME: "Part-time",
  UNKNOWN: "Unspecified",
  NONE: "None",
};

/** Turn API enum values into compact human-readable labels. */
export function display(value: string) {
  return labels[value] ?? value[0].toUpperCase() + value.slice(1).toLowerCase();
}

/** Format decimal salary bounds without inferring an unreported pay period. */
export function salary(job: JobSummary) {
  const { salaryMin: min, salaryMax: max, currency } = job;
  if (min === null && max === null) return "Undisclosed";
  const format = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
  const lower = min === null ? "" : format.format(Number(min));
  const upper = max === null ? "" : format.format(Number(max));
  const range = !lower
    ? "Up to " + upper
    : !upper
      ? "From " + lower
      : lower === upper
        ? lower
        : lower + "–" + upper;
  return [range, currency].filter(Boolean).join(" ");
}

/** Use a stable server time zone when rendering published and first-seen dates. */
export function date(job: JobSummary | Publication) {
  return calendarDate(
    ("activityAt" in job && job.activityAt) ||
      job.publishedAt ||
      job.firstSeenAt,
  );
}

/** Use the same calendar for provider dates and archived observations. */
export function calendarDate(value: string) {
  return new Date(value).toLocaleDateString("en-GB", {
    timeZone: "Europe/Kyiv",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** Count reposts without repeating a site name on compact cards. */
export function sources(job: JobSummary) {
  if (!job.publications?.length) return display(job.source.name);
  const counts = new Map<string, number>();
  for (const { name } of job.publications)
    counts.set(name, (counts.get(name) ?? 0) + 1);
  return Array.from(
    counts,
    ([name, n]) => display(name) + (n > 1 ? " ×" + n : ""),
  ).join(" · ");
}
