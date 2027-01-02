import { LoadingFrame, Skeleton } from "../../../components/feedback/skeleton";
import { panel } from "../../../components/styles";
import { grid } from "../../../features/sources/source-card";

/** Reserve the same card columns while identity and collection history load. */
export default function Loading() {
  return (
    <LoadingFrame label="Loading source health…">
      <div className="my-6 grid gap-4">
        <Skeleton className="h-10 w-52" />
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-48 split:h-32" />
        <div className={grid}>
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className={panel + " grid gap-4 p-5"}>
              <Skeleton className="h-6 w-1/2" />
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-1.5" />
              <Skeleton className="h-12" />
              <Skeleton className="h-8 w-28" />
            </div>
          ))}
        </div>
      </div>
    </LoadingFrame>
  );
}
