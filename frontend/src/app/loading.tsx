import { Skeleton } from "../components/feedback/skeleton";

/** Use the sign-in screen's silhouette for the public route. */
export default function Loading() {
  return (
    <main
      role="status"
      className="m-auto grid w-[90%] max-w-sm justify-items-center gap-5"
    >
      <span className="sr-only">Loading JobRadar…</span>
      <div className="aspect-square w-2/3 rounded-full border-[3rem] border-accent/15 motion-safe:animate-pulse" />
      <Skeleton className="h-12 w-1/2" />
      <Skeleton className="h-5 w-3/4" />
      <Skeleton className="h-12 w-full" />
    </main>
  );
}
