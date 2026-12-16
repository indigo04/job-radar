import type { ReactNode } from "react";
import { container } from "../styles";

/** Pulse only for users who allow motion. Announce one status for the entire skeleton. */
export function Skeleton({ className }: { className: string }) {
  return (
    <div
      aria-hidden="true"
      className={
        "rounded-lg bg-white/10 motion-safe:animate-pulse " + className
      }
    />
  );
}

/** Reserve the workspace header and use the same fluid width as the resolved route. */
export function LoadingFrame({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div role="status" className={container + " pb-6"}>
      <span className="sr-only">{label}</span>
      <div className="flex h-16 items-center justify-between border-b border-edge split:h-[4.5rem]">
        <Skeleton className="h-7 w-28" />
        <Skeleton className="h-8 w-24" />
      </div>
      <div aria-hidden="true">{children}</div>
    </div>
  );
}
