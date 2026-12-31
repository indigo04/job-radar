import Link from "next/link";
import { redirect } from "next/navigation";
import { readPrivate } from "../../../lib/private-api";
import { Toolbar } from "../filters/toolbar";
import { Suspense } from "react";
import { ChevronLeft, Search } from "lucide-react";
import { panel } from "../../../components/styles";
import { DetailSkeleton } from "../detail/skeleton";
import { Preview } from "../detail/preview";
import type { JobPage } from "../types";
import { accountLink } from "../filters/query";
import { JobCard } from "./job-card";
import { Pagination } from "./pagination";

/** Only IDs in the current page may select a preview, even on a hand-edited URL. */
export async function Results({
  query,
  selected,
}: {
  query: URLSearchParams;
  selected?: string | string[];
}) {
  const archived = query.get("view") === "archive";
  const params = new URLSearchParams([["pageSize", "12"], ...query]);
  const page = await readPrivate<JobPage>("/jobs?" + params);
  if (!page) redirect("/");
  // A bookmarked selection may now be a sibling of the newest listing.
  const picked = page.items.find(
    (job) =>
      job.id === selected ||
      job.publications?.some((posting) => posting.id === selected),
  );
  const active = picked ?? page.items[0];
  return (
    <>
      <div className={picked ? "hidden split:block" : undefined}>
        <Toolbar query={query} />
      </div>
      {!active ? (
        <section className={panel + " grid justify-items-center gap-4 p-12"}>
          <Search className="size-8 text-bright" />
          <h2>
            {archived ? "No archived vacancies found" : "No vacancies found"}
          </h2>
          <Link
            className="text-bright"
            href={archived ? "/account?view=archive" : "/account"}
          >
            Clear filters
          </Link>
        </section>
      ) : (
        <div className="mb-6 grid min-w-0 gap-5 split:h-[max(28rem,calc(100dvh-19rem))] split:grid-cols-[minmax(0,.9fr)_minmax(0,1.6fr)] wide:h-[max(28rem,calc(100dvh-17rem))] wide:grid-cols-[minmax(0,.85fr)_minmax(0,1.65fr)]">
          <section
            aria-label="Vacancy list"
            className={
              "min-h-0 min-w-0 flex-col split:flex " +
              (picked ? "hidden" : "flex")
            }
          >
            <Pagination page={page} query={query} />
            <div className="grid min-h-0 grid-cols-1 content-start gap-3 tablet:grid-cols-2 split:grid-cols-1 split:overflow-y-auto split:overscroll-y-contain">
              {page.items.map((job) => (
                <JobCard
                  job={job}
                  key={job.id}
                  selected={job.id === active.id}
                  href={accountLink(query, { job: job.id })}
                />
              ))}
            </div>
          </section>
          <article
            aria-label="Vacancy details"
            key={active.id}
            className={
              panel +
              " @container p-3 phone:p-4 split:block split:overflow-y-auto split:overscroll-y-contain split:p-[clamp(1.2rem,2.2vw,2.2rem)] " +
              (picked ? "mt-4 split:mt-0" : "hidden")
            }
          >
            <Link
              href={accountLink(query)}
              className="mb-3 flex min-h-11 items-center gap-1 font-semibold text-bright split:hidden"
            >
              <ChevronLeft />
              {archived ? "Back to archive" : "All vacancies"}
            </Link>
            <Suspense fallback={<DetailSkeleton />}>
              <Preview id={active.id} />
            </Suspense>
          </article>
        </div>
      )}
    </>
  );
}
