import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { iconButton } from "../../../components/styles";
import { accountLink } from "../filters/query";
import type { JobPage } from "../types";

/** Disabled controls are not links, so neither history nor prefetch can request an invalid page. */
export function Pagination({
  page,
  query,
}: {
  page: JobPage;
  query: URLSearchParams;
}) {
  const button = iconButton + " border border-edge bg-control";
  return (
    <div className="mb-3 flex items-center justify-between">
      <strong className="text-base font-semibold">
        {page.total} {page.total === 1 ? "result" : "results"}
      </strong>
      <nav
        aria-label="Pages"
        className="flex items-center gap-2 font-mono text-xs text-muted"
      >
        {page.page > 1 ? (
          <Link
            href={accountLink(query, { page: String(page.page - 1) })}
            aria-label="Previous page"
            className={button}
          >
            <ChevronLeft />
          </Link>
        ) : (
          <button disabled aria-label="Previous page" className={button}>
            <ChevronLeft />
          </button>
        )}
        Page {page.page}
        {page.hasNext ? (
          <Link
            href={accountLink(query, { page: String(page.page + 1) })}
            aria-label="Next page"
            className={button}
          >
            <ChevronRight />
          </Link>
        ) : (
          <button disabled aria-label="Next page" className={button}>
            <ChevronRight />
          </button>
        )}
      </nav>
    </div>
  );
}
