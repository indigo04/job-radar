import { redirect } from "next/navigation";
import { readPrivate } from "../../../lib/private-api";
import { JobDetails } from "./job-details";
import type { Job } from "../types";

/** Stream the selected vacancy only after the server has verified list membership. */
export async function Preview({ id }: { id: string }) {
  const job = await readPrivate<Job>("/jobs/" + id);
  if (!job) redirect("/");
  return <JobDetails job={job} />;
}
