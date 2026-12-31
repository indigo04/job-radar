import { notFound } from "next/navigation";
import { Workspace } from "../../../components/layout/workspace";
import { panel } from "../../../components/styles";
import { SignIn } from "../../../features/auth/sign-in";
import { JobDetails } from "../../../features/vacancies/detail/job-details";
import type { Job } from "../../../features/vacancies/types";
import { readWorkspace } from "../../../lib/private-api";

/** Render a private permalink without exposing credentials or requiring a list fetch. */
export default async function VacancyPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) notFound();
  const workspace = await readWorkspace<Job>("/jobs/" + id);
  if (!workspace) return <SignIn jobId={id} />;
  return (
    <Workspace
      owner={workspace.owner}
      section={workspace.data.closedAt ? "archiveDetail" : "detail"}
    >
      <article
        aria-label="Vacancy details"
        className={
          panel +
          " @container mx-auto my-5 max-w-[61rem] p-3 phone:p-4 tablet:my-8 tablet:p-8"
        }
      >
        <JobDetails job={workspace.data} standalone />
      </article>
    </Workspace>
  );
}
