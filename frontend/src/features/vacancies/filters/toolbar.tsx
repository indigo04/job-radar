import Link from "next/link";
import { ArrowDownWideNarrow, Search } from "lucide-react";
import { field, title } from "../../../components/styles";
import { display } from "../format";
import { filters } from "./query";
import { SearchForm } from "./search-form";
import { Wave } from "./wave";

/** Render all choices on the server. Key the controls to reflect history navigation. */
export function Toolbar({ query }: { query: URLSearchParams }) {
  const heading = (
    <div className="my-4 flex items-center justify-between gap-3 wide:mt-6 wide:mb-5">
      <h1 className={title}>Vacancies</h1>
      <Wave />
      <label className="flex items-center gap-1 text-sm font-medium">
        <ArrowDownWideNarrow className="text-bright max-phone:hidden" />
        <select
          name="sort"
          aria-label="Sort by"
          className="min-h-11"
          key={query.get("sort")}
          defaultValue={query.get("sort") ?? ""}
        >
          <option value="">Best match</option>
          <option value="newest">Newest first</option>
        </select>
      </label>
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
        <select
          key={key + query.get(key)}
          className={
            field +
            " has-[option:checked:not([value=''])]:border-accent/60 has-[option:checked:not([value=''])]:text-bright"
          }
          aria-label={label}
          name={key}
          defaultValue={query.get(key) ?? ""}
        >
          <option value="">{label}</option>
          {options.map((value) => (
            <option value={value} key={value}>
              {key === "minScore" ? value + "+ points" : display(value)}
            </option>
          ))}
        </select>
      ))}
      <Link
        href="/account"
        className="grid min-h-11 place-items-center font-semibold text-bright"
      >
        Reset
      </Link>
    </SearchForm>
  );
}
