import { LoadingFrame, Skeleton } from "../../../components/feedback/skeleton";
import { panel } from "../../../components/styles";
import { columns } from "../../../features/profile/presentation";

/** Reserve the responsive search toolbar and the aligned read-only rows. */
export default function Loading() {
  return (
    <LoadingFrame label="Loading profile…">
      <div className="mx-auto my-6 grid max-w-[62rem] gap-4 tablet:grid-cols-[1fr_auto]">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-11 w-full tablet:w-36" />
        <div className={panel + " col-span-full"}>
          <div className="grid grid-cols-2 gap-3 p-4 tablet:grid-cols-[1fr_2fr_10rem_7rem] split:p-6">
            <Skeleton className="h-11 w-24" />
            <Skeleton className="col-span-full h-11 tablet:col-span-1" />
            <Skeleton className="col-span-full h-11 tablet:col-span-1" />
            <Skeleton className="col-start-2 row-start-1 h-11 tablet:col-start-auto tablet:row-start-auto" />
          </div>
          <Skeleton className="hidden h-9 tablet:block" />
          {Array.from({ length: 8 }, (_, i) => (
            <div
              key={i}
              className={columns + " border-t border-edge py-3 tablet:py-2"}
            >
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="col-start-1 row-start-2 h-5 w-28 tablet:col-start-auto tablet:row-start-auto" />
              <Skeleton className="col-span-full row-start-3 h-6 w-40 tablet:col-span-1 tablet:row-start-auto" />
              <Skeleton className="col-start-2 row-span-2 row-start-1 h-11 w-16 tablet:col-start-auto tablet:row-span-1 tablet:row-start-auto" />
            </div>
          ))}
        </div>
      </div>
    </LoadingFrame>
  );
}
