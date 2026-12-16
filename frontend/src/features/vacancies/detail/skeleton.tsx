import { Skeleton } from "../../../components/feedback/skeleton";

/** Reserve company, heading, metadata, score dial and description space while streaming. */
export function DetailSkeleton() {
  return (
    <div role="status" className="space-y-5">
      <span className="sr-only">Loading vacancy…</span>
      <div className="flex items-center gap-3">
        <Skeleton className="size-11" />
        <Skeleton className="h-7 w-1/3" />
        <Skeleton className="ml-auto h-11 w-1/4" />
      </div>
      <Skeleton className="h-9 w-3/4" />
      <Skeleton className="h-5 w-5/6" />
      <div className="rounded-xl border border-accent/20 bg-accent/5 p-5">
        <Skeleton className="mb-6 h-6 w-2/5" />
        <div className="flex flex-col items-center gap-5 @min-[28rem]:flex-row">
          <div className="size-24 rounded-full border-8 border-white/10 motion-safe:animate-pulse" />
          <div className="grid w-full flex-1 grid-cols-2 gap-4">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton className="h-5" key={i} />
            ))}
          </div>
        </div>
        <Skeleton className="mt-6 h-6 w-2/3" />
      </div>
      <Skeleton className="h-6 w-1/3" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-5/6" />
    </div>
  );
}
