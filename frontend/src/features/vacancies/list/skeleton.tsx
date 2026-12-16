import { Skeleton } from "../../../components/feedback/skeleton";
import { panel } from "../../../components/styles";
import { DetailSkeleton } from "../detail/skeleton";

/** Keep controls, card rows and the nested preview aligned while changing filters. */
export function ResultsSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading vacancies…</span>
      <div aria-hidden="true">
        <div className="my-6 flex justify-between">
          <Skeleton className="h-9 w-36" />
          <Skeleton className="h-8 w-24" />
        </div>
        <div className="mb-5 grid grid-cols-[1fr_5rem] gap-2 tablet:grid-cols-3 split:grid-cols-6 wide:grid-cols-[2fr_repeat(6,1fr)]">
          <Skeleton className="h-11 tablet:col-span-full wide:col-auto" />
          <Skeleton className="h-11" />
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="hidden h-11 tablet:block" />
          ))}
        </div>
        <div className="grid gap-5 split:grid-cols-[.9fr_1.6fr]">
          <div>
            <Skeleton className="mb-4 h-9 w-1/2" />
            <div className="grid gap-3 tablet:grid-cols-2 split:grid-cols-1">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className={panel + " space-y-4 p-5"}>
                  <div className="flex justify-between">
                    <Skeleton className="h-7 w-1/3" />
                    <Skeleton className="h-6 w-14" />
                  </div>
                  <Skeleton className="h-6 w-3/4" />
                  <Skeleton className="h-4 w-5/6" />
                  <Skeleton className="h-6 w-1/2" />
                  <Skeleton className="h-3 w-1/4" />
                </div>
              ))}
            </div>
          </div>
          <div className={panel + " @container hidden p-7 split:block"}>
            <DetailSkeleton />
          </div>
        </div>
      </div>
    </div>
  );
}
