import { X } from "lucide-react";
import { field, iconButton } from "../../components/styles";
import { skillName, type Skill } from "./types";

/** Preserve the compact string format when the owner clears a proficiency. */
export function SkillRow({
  skill,
  required,
  onChange,
  onRemove,
}: {
  skill: Skill;
  required: boolean;
  onChange: (next: Skill) => void;
  onRemove: () => void;
}) {
  const name = skillName(skill);
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-1 border-t border-edge py-2.5 phone:flex phone:gap-2">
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
        disabled={required}
        className={iconButton}
        aria-label={"Remove " + name}
        onClick={onRemove}
      >
        <X />
      </button>
    </div>
  );
}
