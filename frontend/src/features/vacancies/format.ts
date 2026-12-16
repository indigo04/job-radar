import type { JobSummary } from "./types";
const labels: Record<string, string> = {
  DOU: "DOU",
  DJINNI: "Djinni",
  JOBICO: "Jobico",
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
export function date(job: JobSummary) {
  return new Date(job.publishedAt ?? job.firstSeenAt).toLocaleDateString(
    "en-GB",
    {
      timeZone: "Europe/Kyiv",
      day: "numeric",
      month: "short",
      year: "numeric",
    },
  );
}
