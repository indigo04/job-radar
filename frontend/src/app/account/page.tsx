import { Suspense } from "react";
import { Workspace } from "../../components/layout/workspace";
import { SignIn } from "../../features/auth/sign-in";
import {
  listQuery,
  type SearchParams,
} from "../../features/vacancies/filters/query";
import { Results } from "../../features/vacancies/list/results";
import { ResultsSkeleton } from "../../features/vacancies/list/skeleton";
import { readPrivate, type Owner } from "../../lib/private-api";

/** Keep the header stable on filter changes and stream preview-only navigation separately. */
export default async function Account({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const owner = await readPrivate<Owner>("/auth/me");
  const params = await searchParams;
  if (!owner) return <SignIn archive={params.view === "archive"} />;
  const query = listQuery(params);
  return (
    <Workspace
      owner={owner}
      section={query.has("view") ? "archive" : "vacancies"}
    >
      <Suspense key={query.toString()} fallback={<ResultsSkeleton />}>
        <Results query={query} selected={params.job} />
      </Suspense>
    </Workspace>
  );
}
