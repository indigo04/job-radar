import { Check, X } from "lucide-react";
import { field, iconButton } from "../../components/styles";
import { skillName, type Skill } from "./types";
import { memberships, type SkillEntry } from "./skills";

/** Level edits apply everywhere. Membership changes only affect the selected roles. */
export function SkillRow({
  item,
  roles,
  labels,
  track,
  required,
  onChange,
  onAssign,
}: {
  item: SkillEntry;
  roles: string[];
  labels: Record<string, string>;
  track: string;
  required: Set<string>;
  onChange: (next: Skill) => void;
  onAssign: (roles: string[]) => void;
}) {
  const { skill } = item;
  const name = skillName(skill);
  const assigned = memberships(item, roles);
  const locked = (role: string) =>
    item.roles.includes(role) && required.has(role);
  const remaining = (role: string) =>
    assigned.filter((value) => value !== role);
  const protectedSkill = track ? locked(track) : item.roles.some(locked);
  return (
    <div className="grid min-w-0 content-start gap-1 border-t border-edge py-3">
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-1 phone:flex phone:gap-2">
        <b className="col-span-full min-w-0 flex-1 font-medium">{name}</b>
        <select
          aria-label={name + " level"}
          className={field}
          value={typeof skill === "string" ? "" : skill.level}
          onChange={(event) => {
            const level = event.target.value;
            onChange(level ? { name, level } : name);
          }}
        >
          <option value="">Unspecified</option>
          <option value="basic">Basic</option>
          <option value="intermediate">Intermediate</option>
          <option value="advanced">Advanced</option>
          <option value="expert">Expert</option>
        </select>
        <button
          disabled={protectedSkill}
          title={
            protectedSkill
              ? "Each role needs at least one dedicated skill."
              : "Remove " + name
          }
          className={iconButton}
          aria-label={"Remove " + name}
          onClick={() => onAssign(track ? remaining(track) : [])}
        >
          <X />
        </button>
      </div>
      <div
        role="group"
        aria-label={name + " roles"}
        className="flex flex-wrap gap-x-1"
      >
        {roles.map((role) => {
          const selected = assigned.includes(role);
          return (
            <button
              type="button"
              key={role}
              aria-pressed={selected}
              disabled={locked(role) || (selected && assigned.length === 1)}
              onClick={() =>
                onAssign(selected ? remaining(role) : [...assigned, role])
              }
              className="group inline-flex min-h-11 items-center text-xs font-medium text-muted aria-pressed:text-bright"
            >
              <span className="inline-flex items-center gap-1 rounded-full border border-edge px-2 py-1 group-hover:border-muted group-aria-pressed:border-accent/40 group-aria-pressed:bg-accent/10">
                {selected && <Check className="size-3" aria-hidden />}
                {labels[role]}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
