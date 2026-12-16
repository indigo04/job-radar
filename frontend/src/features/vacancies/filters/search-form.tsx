"use client";

import Form from "next/form";
import { ListFilter } from "lucide-react";
import { useState, type ReactNode } from "react";

/** Enhance the GET form with immediate selects and a mobile tray. The fields are server children. */
export function SearchForm({
  heading,
  search,
  children,
}: {
  heading: ReactNode;
  search: ReactNode;
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <Form
      action="/account"
      role="search"
      prefetch={false}
      onChange={(event) => {
        const input = event.target;
        if (
          input instanceof HTMLSelectElement ||
          (input instanceof HTMLInputElement && !input.value)
        )
          event.currentTarget.requestSubmit();
      }}
    >
      {heading}
      <div className="mb-4 grid grid-cols-[minmax(0,1fr)_auto] gap-2 tablet:grid-cols-1 wide:mb-6 wide:grid-cols-[2fr_5fr] wide:gap-3">
        {search}
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls="filters"
          className="flex items-center gap-1.5 rounded-lg border border-edge bg-control px-3 text-sm aria-expanded:border-accent tablet:hidden"
          onClick={() => setExpanded(!expanded)}
        >
          <ListFilter className="text-bright" />
          Filters
        </button>
        <div
          id="filters"
          className={
            "col-span-full grid-cols-2 gap-2 tablet:grid tablet:grid-cols-3 split:grid-cols-[repeat(5,minmax(0,1fr))_3.7rem] wide:col-auto " +
            (expanded ? "grid" : "hidden")
          }
        >
          {children}
        </div>
      </div>
    </Form>
  );
}
