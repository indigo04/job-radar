import { Plus, Search } from "lucide-react";
import { SelectField } from "../../components/select-field";
import { roleLabels } from "./presentation";

/** Both controls filter the draft locally, without changing role assignments. */
export function SkillToolbar({
  roles,
  track,
  onTrack,
  search,
  onSearch,
  onAdd,
  count,
}: {
  roles: string[];
  track: string;
  onTrack: (track: string) => void;
  search: string;
  onSearch: (value: string) => void;
  onAdd: () => void;
  count: number;
}) {
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4 tablet:grid-cols-[auto_minmax(0,1fr)_10rem_auto] split:gap-4 split:p-6">
      <h2 className="flex items-center gap-2 text-lg">
        Skills{" "}
        <span className="rounded-md bg-white/6 px-2 py-0.5 font-mono text-xs font-medium tracking-normal text-muted">
          {count}
        </span>
      </h2>
      <label className="col-span-full flex h-11 min-w-0 items-center gap-2 rounded-lg border border-edge bg-control px-3 text-muted focus-within:border-accent tablet:col-span-1 tablet:ml-auto tablet:w-full tablet:max-w-xs">
        <Search className="size-4" aria-hidden />
        <input
          aria-label="Search skills"
          type="search"
          placeholder="Search skills"
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          className="h-full flex-1 bg-transparent text-base text-ink outline-none placeholder:text-sm placeholder:text-muted tablet:text-sm"
        />
      </label>
      <div className="col-span-full grid tablet:col-span-1">
        <SelectField
          label="Skills for"
          value={track}
          onChange={onTrack}
          options={[
            { value: null, label: "All roles" },
            ...roles.map((value) => ({ value, label: roleLabels[value] })),
          ]}
        />
      </div>
      <button
        type="button"
        onClick={onAdd}
        className="col-start-2 row-start-1 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-accent/40 bg-accent/10 px-3 text-sm font-semibold text-bright hover:bg-accent/20 tablet:col-start-auto tablet:row-start-auto"
      >
        <Plus className="size-4" aria-hidden /> Add skill
      </button>
    </div>
  );
}
