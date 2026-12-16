import {
  Banknote,
  BriefcaseBusiness,
  CalendarDays,
  Globe2,
  MapPin,
  Signal,
} from "lucide-react";
import { display, salary } from "../format";
import type { Job } from "../types";

/** Keep unknown requirements explicit instead of presenting them as a zero. */
export function Facts({ job }: { job: Job }) {
  return (
    <div className="mb-6 flex flex-wrap gap-x-5 gap-y-3 text-sm text-muted [&>span]:flex [&>span]:min-w-0 [&>span]:items-center [&>span]:gap-1.5 [&_svg]:size-4 [&_svg]:text-[#e394a3]">
      <span>
        <MapPin />
        {[display(job.workFormat), job.location].filter(Boolean).join(" · ")}
      </span>
      <span>
        <Banknote />
        {salary(job)}
      </span>
      <span>
        <BriefcaseBusiness />
        {display(job.employmentType)}
      </span>
      <span>
        <Signal />
        {display(job.seniority)}
      </span>
      <span>
        <CalendarDays />
        {job.experienceYears === null
          ? "Experience unspecified"
          : job.experienceYears + " yrs experience"}
      </span>
      <span>
        <Globe2 />
        English: {display(job.englishLevel)}
      </span>
    </div>
  );
}
