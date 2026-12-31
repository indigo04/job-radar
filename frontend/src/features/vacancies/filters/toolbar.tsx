import Link from "next/link";
import { ArrowDownWideNarrow, Search } from "lucide-react";
import { FilterSelect } from "./filter-select";
import { title } from "../../../components/styles";
import { display } from "../format";
import { filters } from "./query";
import { SearchForm } from "./search-form";
import { Wave } from "./wave";

/** Prepare select labels and values on the server. Key the controls to reflect history navigation. */
export function Toolbar({ query }: { query: URLSearchParams }) {
  const archived = query.get("view") === "archive";
  const heading = (
    <div className="my-4 flex items-center justify-between gap-3 wide:mt-6 wide:mb-5">
      <h1 className={title}>{archived ? "Archive" : "Vacancies"}</h1>
      {archived && <input type="hidden" name="view" value="archive" />}
      <Wave />
      <div className="flex min-w-0 items-center gap-2">
        <ArrowDownWideNarrow className="text-bright max-phone:hidden" />
        <FilterSelect
          name="sort"
          label="Sort by"
          key={query.get("sort")}
          initial={query.get("sort") ?? ""}
          options={
            archived
              ? [
                  { value: null, label: "Last closed" },
                  { value: "score", label: "Best match" },
                ]
              : [
                  { value: null, label: "Best match" },
                  { value: "newest", label: "Newest first" },
                ]
          }
        />
      </div>
    </div>
  );
  const search = (
    <div className="flex h-11 min-w-0 items-center overflow-hidden rounded-lg border border-edge bg-control focus-within:border-accent">
      <button
        aria-label="Search"
        className="grid size-11 shrink-0 place-items-center text-bright focus-visible:-outline-offset-4"
      >
        <Search />
      </button>
      <input
        key={query.get("q")}
        type="search"
        name="q"
        defaultValue={query.get("q") ?? ""}
        aria-label="Search vacancies"
        placeholder="Search vacancies"
        title="Search jobs, companies, descriptions and skills"
        maxLength={200}
        className="h-full flex-1 pr-1 text-base outline-none placeholder:text-sm placeholder:text-muted tablet:text-sm"
      />
    </div>
  );
  return (
    <SearchForm heading={heading} search={search}>
      {filters.map(([key, label, options]) => (
        <FilterSelect
          key={key + query.get(key)}
          name={key}
          label={label}
          initial={query.get(key) ?? ""}
          options={[
            { value: null, label },
            ...options.map((value) => ({
              value,
              label: key === "minScore" ? value + "+ points" : display(value),
            })),
          ]}
        />
      ))}
      <Link
        href={archived ? "/account?view=archive" : "/account"}
        className="grid min-h-11 place-items-center font-semibold text-bright"
      >
        Reset
      </Link>
    </SearchForm>
  );
}
