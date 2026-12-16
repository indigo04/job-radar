import { LoadingFrame, Skeleton } from "../../../components/feedback/skeleton";
import { panel } from "../../../components/styles";

/** Reserve the editor controls and proficiency rows before the private profile resolves. */
export default function Loading() {
  return (
    <LoadingFrame label="Loading profile…">
      <div className="mx-auto my-6 grid max-w-[62rem] gap-5 tablet:grid-cols-[1fr_auto]">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-11 w-36" />
        <div
          className={panel + " col-span-full grid gap-5 p-5 tablet:grid-cols-2"}
        >
          <Skeleton className="col-span-full h-11" />
          {Array.from({ length: 8 }, (_, i) => (
            <div
              key={i}
              className="flex items-center justify-between gap-3 border-t border-edge pt-3"
            >
              <Skeleton className="h-5 w-1/3" />
              <Skeleton className="h-11 w-1/2" />
            </div>
          ))}
        </div>
      </div>
    </LoadingFrame>
  );
}
