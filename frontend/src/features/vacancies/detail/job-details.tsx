import { SourceLink } from "./source-link";
import { apiUrl } from "../../../lib/api-url";
import Link from "next/link";
import { Maximize2, ArrowUpRight } from "lucide-react";
import { primary, iconButton } from "../../../components/styles";
import { CompanyMark } from "../company-mark";
import { SkillTags } from "../skill-tags";
import { date, display } from "../format";
import type { Job } from "../types";
import { ApplicationLinks } from "./application-links";
import { ClosureNotice, PublicationHistory } from "./publication-history";
import { Facts } from "./facts";
import { Breakdown } from "./breakdown";

/** Share the server-rendered detail body between the preview and bookmarkable page. */
export function JobDetails({
  job,
  standalone = false,
}: {
  job: Job;
  standalone?: boolean;
}) {
  const Title = standalone ? "h1" : "h2";
  const { matchDetails, matchScore } = job;
  const { publications } = job;
  const multiple = publications && publications.length > (job.closedAt ? 0 : 1);
  const scored = matchDetails?.criteria && matchScore !== null;
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <div className="size-11 text-xl">
          <CompanyMark company={job.company} />
        </div>
        <div className="min-w-0 flex-[1_1_10rem]">
          <b className="text-base font-semibold">{job.company}</b>
          <span className="mt-0.5 block text-[.8rem] text-muted">
            {display(job.source.name)} ·{" "}
            {job.activityAt
              ? "Updated"
              : job.publishedAt
                ? "Published"
                : "First seen"}{" "}
            {date(job)}
          </span>
        </div>
        <div
          className={
            multiple
              ? "ml-auto"
              : "flex basis-full items-center gap-2 @min-[28rem]:ml-auto @min-[28rem]:basis-auto"
          }
        >
          {!standalone && (
            <Link
              className={iconButton + " border border-edge bg-control"}
              href={"/jobs/" + job.id}
              title="Open vacancy page"
              aria-label="Open vacancy page"
              prefetch={false}
            >
              <Maximize2 />
            </Link>
          )}
          {!job.closedAt && !multiple && (
            <SourceLink
              endpoint={apiUrl("/profile/opened")}
              className={primary + " grow"}
              url={job.url}
              id={job.id}
              publishedAt={job.publishedAt}
              opened={publications?.[0]?.opened}
            >
              Original listing <ArrowUpRight />
            </SourceLink>
          )}
        </div>
      </div>
      <Title className="mt-6 mb-4 text-[clamp(1.55rem,4.3cqw,2.2rem)] tracking-[-.04em]">
        {job.title}
      </Title>
      {job.closedAt && (
        <ClosureNotice source={job.source.name} at={job.closedAt} />
      )}
      {multiple && <ApplicationLinks publications={publications} />}
      {job.history && job.history.length > 1 && (
        <PublicationHistory events={job.history} current={job.id} />
      )}
      <Facts job={job} />
      {scored && <Breakdown match={matchDetails} score={matchScore} />}
      {(!scored || standalone) && job.skills.length > 0 && (
        <section>
          <h3 className="mt-6 mb-3">Listed skills</h3>
          <SkillTags skills={job.skills} />
        </section>
      )}
      <h3 className="mt-6 mb-3">Job description</h3>
      <div className="max-w-[80ch] text-base leading-[1.8] whitespace-pre-wrap text-[#d0ccd7]">
        {job.description}
      </div>
    </>
  );
}
