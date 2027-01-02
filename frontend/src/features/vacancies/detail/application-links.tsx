import { SourceLink } from "./source-link";
import { apiUrl } from "../../../lib/api-url";
import { ArrowUpRight } from "lucide-react";
import { date, display } from "../format";
import type { Publication } from "../types";

/** Keep every posting accessible, including multiple links on one board on the same day. */
export function ApplicationLinks({
  publications,
}: {
  publications: Publication[];
}) {
  return (
    <section aria-label="Application links" className="mb-5">
      <h3 className="mb-2 text-sm font-semibold">Where to apply</h3>
      <div className="grid gap-2 @min-[29rem]:grid-cols-2">
        {publications.map((posting, i) => (
          <SourceLink
            endpoint={apiUrl("/profile/opened")}
            key={posting.id}
            url={posting.url}
            id={posting.id}
            publishedAt={posting.publishedAt}
            opened={posting.opened}
            className="group flex min-h-14 items-center gap-2 rounded-xl border border-edge bg-control px-3 py-2 transition-colors hover:border-accent/60 hover:bg-accent/5 focus-visible:border-accent"
          >
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="text-sm font-semibold">
                {display(posting.name)}
                <span className="sr-only"> listing {i + 1}</span>
              </span>
              <span className="text-xs text-muted">
                {posting.publishedAt ? "Published" : "First seen"}{" "}
                {date(posting)}
              </span>
            </span>
            <ArrowUpRight aria-hidden className="size-5 shrink-0 text-accent" />
          </SourceLink>
        ))}
      </div>
    </section>
  );
}
