import Link from "next/link";
import { Archive, ChevronDown, History } from "lucide-react";
import type { PublicationEvent } from "../types";
import { calendarDate, display } from "../format";

const labels = {
  FIRST_SEEN: "First seen",
  CLOSED: "Closure confirmed",
  REOPENED: "Listed again",
  REPUBLISHED: "Republished",
};

const reasons: Record<string, string> = {
  DOU: "DOU marked the listing as inactive.",
  DJINNI: "Djinni marked the listing as inactive.",
  ROBOTA_UA: "Robota.ua reported the listing as inactive.",
  JOBICO: "Jobico no longer lists this posting at its original address.",
};

/** Report the check date without inferring when the employer stopped hiring. */
export function ClosureNotice({ source, at }: { source: string; at: string }) {
  return (
    <aside className="mb-5 flex items-start gap-3 rounded-xl border border-amber-300/20 bg-amber-300/5 p-3 text-sm">
      <Archive aria-hidden className="mt-0.5 size-5 shrink-0 text-amber-200" />
      <div>
        <p className="font-semibold text-amber-200">
          Closure confirmed · <time dateTime={at}>{calendarDate(at)}</time>
        </p>
        <p className="mt-1 text-ink">
          {reasons[source] ??
            "The source marked this listing as closed or permanently removed it."}
        </p>
      </div>
    </aside>
  );
}

/** Keep history accessible without adding a client bundle or exposing dead application links. */
export function PublicationHistory({
  events,
  current,
}: {
  events: PublicationEvent[];
  current: string;
}) {
  return (
    <details className="group mb-5 rounded-xl border border-edge bg-control/60">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-3 text-sm font-semibold">
        <History aria-hidden className="size-4 shrink-0 text-bright" />
        Publication history
        <span className="ml-auto font-mono text-xs text-muted">
          {events.length}
        </span>
        <ChevronDown
          aria-hidden
          className="size-4 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      <ol className="mx-4 mb-3 max-h-64 overflow-y-auto border-t border-edge">
        {events.map((event, i) => (
          <li
            key={i}
            className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-edge py-3 text-sm last:border-0"
          >
            <div className="grid gap-1">
              <strong>{labels[event.kind]}</strong>
              {event.jobId === current ? (
                <span className="text-muted">{display(event.name)}</span>
              ) : (
                <Link
                  className="text-bright underline underline-offset-4"
                  href={"/jobs/" + event.jobId}
                  prefetch={false}
                >
                  {display(event.name)} listing
                </Link>
              )}
              {event.previousPublishedAt && event.publishedAt && (
                <span className="text-xs text-muted">
                  {calendarDate(event.previousPublishedAt)} →{" "}
                  {calendarDate(event.publishedAt)}
                </span>
              )}
            </div>
            <time
              dateTime={event.observedAt}
              className="font-mono text-xs text-muted"
            >
              {calendarDate(event.observedAt)}
            </time>
          </li>
        ))}
      </ol>
    </details>
  );
}
