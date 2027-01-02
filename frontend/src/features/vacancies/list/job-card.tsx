import Link from "next/link";
import { panel } from "../../../components/styles";
import { CompanyMark } from "../company-mark";
import { SkillTags } from "../skill-tags";
import { calendarDate, display, date, salary, sources } from "../format";
import type { JobSummary } from "../types";

/** A plain navigation target keeps vacancy selection accessible without a client-side list. */
export function JobCard({
  job,
  selected,
  href,
}: {
  job: JobSummary;
  selected: boolean;
  href: string;
}) {
  const opened = job.publications?.filter((p) => p.opened).length;
  return (
    <Link
      href={href}
      prefetch={false}
      aria-current={selected ? "true" : undefined}
      className={
        panel +
        " grid grid-cols-1 content-start gap-2 p-4 hover:border-[#6d515e] focus-visible:-outline-offset-4 aria-[current=true]:border-accent aria-[current=true]:bg-linear-to-r aria-[current=true]:from-[#30121e] aria-[current=true]:to-[#1b1219] aria-[current=true]:shadow-[inset_.15rem_0_0_var(--color-accent)] wide:px-[1.15rem]"
      }
    >
      <span className="flex items-center gap-2.5">
        <span className="size-8 shrink-0 text-base">
          <CompanyMark company={job.company} />
        </span>
        <span className="min-w-0 text-sm font-medium">{job.company}</span>
        <span className="ml-auto rounded-md border border-accent/20 bg-accent/10 px-2 py-1 font-mono text-xs font-semibold whitespace-nowrap text-[#ff7888]">
          {job.matchScore === null ? "Unscored" : job.matchScore + "/100"}
        </span>
      </span>
      <strong className="text-lg leading-tight font-semibold tracking-tight">
        {job.title}
      </strong>
      <span className="text-[.83rem] text-muted">
        {display(job.workFormat)} · {display(job.seniority)} · {salary(job)}
      </span>
      <SkillTags skills={job.skills} limit={3} />
      <span className="mt-1 flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-muted">
        <span>{sources(job)}</span>
        {opened && job.publications ? (
          <span className="rounded-md bg-emerald-400/10 px-2 py-1 font-medium text-emerald-300">
            ✓ Opened
            {job.publications.length > 1 &&
              " " + opened + "/" + job.publications.length}
          </span>
        ) : null}
        <span className="whitespace-nowrap">
          {job.closedAt ? (
            <span className="text-amber-200">
              Closed · {calendarDate(job.closedAt)}
            </span>
          ) : (
            <>
              {job.activityAt && "Updated "}
              {date(job)}
            </>
          )}
        </span>
      </span>
    </Link>
  );
}
