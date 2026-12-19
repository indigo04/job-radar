import { Pencil } from "lucide-react";
import { columns, proficiency, roleLabels } from "./presentation";
import { skillName, type Skill } from "./types";

const colors: Record<string, string> = {
  FRONTEND: "bg-teal-400/8 text-teal-200",
  FULLSTACK: "bg-violet-400/10 text-violet-200",
  BLOCKCHAIN: "bg-amber-400/8 text-amber-200",
  BACKEND: "bg-sky-400/10 text-sky-200",
};

/** Show the shared proficiency in plain text. Only the Edit button starts an interaction. */
export function SkillRow({
  skill,
  roles,
  onEdit,
}: {
  skill: Skill;
  roles: string[];
  onEdit: () => void;
}) {
  const name = skillName(skill);
  const rank =
    typeof skill === "string"
      ? 0
      : proficiency.findIndex((item) => item.value === skill.level);
  return (
    <li
      className={
        columns +
        " scroll-mt-32 border-t border-edge/80 py-3 hover:bg-white/2 tablet:py-2"
      }
    >
      <span className="min-w-0 truncate font-semibold" title={name}>
        {name}
      </span>
      <span
        role="group"
        aria-label={name + " level"}
        className="col-start-1 row-start-2 flex items-center gap-2 text-sm text-muted tablet:col-start-auto tablet:row-start-auto"
      >
        <span aria-hidden className="flex h-4 items-end gap-0.5">
          {["h-1.5", "h-2", "h-3", "h-4"].map((height, i) => (
            <span
              key={height}
              className={
                height +
                " w-1 rounded-xs " +
                (i < rank ? "bg-bright" : "bg-white/15")
              }
            />
          ))}
        </span>
        {proficiency[rank].label}
      </span>
      <span
        role="group"
        aria-label={name + " roles"}
        className="col-span-full row-start-3 flex flex-wrap gap-1.5 tablet:col-span-1 tablet:row-start-auto"
      >
        {roles.map((role) => (
          <span
            key={role}
            className={
              "rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap " +
              colors[role]
            }
          >
            {roleLabels[role]}
          </span>
        ))}
      </span>
      <button
        type="button"
        aria-label={"Edit " + name}
        onClick={onEdit}
        className="col-start-2 row-span-2 row-start-1 inline-flex min-h-11 items-center justify-center gap-2 self-center justify-self-end rounded-lg px-2.5 text-sm font-medium text-muted hover:bg-accent/10 hover:text-bright focus-visible:text-bright tablet:col-start-auto tablet:row-span-1 tablet:row-start-auto"
      >
        <Pencil className="size-4" aria-hidden /> Edit
      </button>
    </li>
  );
}
