import { Dialog } from "@base-ui/react/dialog";
import { useState } from "react";
import { Trash2, X } from "lucide-react";
import { SelectField } from "../../components/select-field";
import { field, iconButton, panel, primary } from "../../components/styles";
import { RolePicker } from "./role-picker";
import { proficiency } from "./presentation";
import { memberships, skillKey, type SkillEntry } from "./skills";
import { skillName } from "./types";

/** Keep field changes isolated until Apply. Cancel and Escape leave the profile draft untouched. */
export function SkillDialog({
  item,
  track,
  roles,
  required,
  catalog,
  onApply,
  onClose,
  onEdit,
}: {
  item: SkillEntry | undefined;
  track: string;
  roles: string[];
  required: Set<string>;
  catalog: Map<string, SkillEntry>;
  onApply: (next: SkillEntry | null) => void;
  onClose: () => void;
  onEdit: (key: string) => void;
}) {
  const original = item ? skillName(item.skill) : "";
  const [name, setName] = useState(original);
  const [level, setLevel] = useState(
    item && typeof item.skill !== "string" ? item.skill.level : "",
  );
  const [assigned, setAssigned] = useState(
    item ? memberships(item, roles) : track ? [track] : [],
  );
  const [removing, setRemoving] = useState(false);
  const locked = item ? item.roles.filter((role) => required.has(role)) : [];
  const key = skillKey(name);
  const duplicate = catalog.has(key) && key !== skillKey(original);
  const valid = name.trim() && assigned.length > 0 && !duplicate;
  return (
    <Dialog.Root open onOpenChange={onClose}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-30 bg-black/70 backdrop-blur-sm" />
        <Dialog.Popup
          className={
            panel +
            " fixed top-1/2 left-1/2 z-40 max-h-[calc(100dvh-1.5rem)] w-[min(30rem,calc(100%-1.5rem))] -translate-1/2 overflow-y-auto overscroll-contain p-4 text-ink shadow-2xl outline-none phone:p-6"
          }
        >
          <div className="mb-2 flex items-center justify-between">
            <Dialog.Title className="text-xl">
              {removing ? "Delete skill?" : item ? "Edit skill" : "Add skill"}
            </Dialog.Title>
            <Dialog.Close aria-label="Close" className={iconButton}>
              <X aria-hidden />
            </Dialog.Close>
          </div>
          {removing ? (
            <>
              <Dialog.Description className="text-sm text-muted">
                Remove <strong className="text-ink">{original}</strong> from all
                roles? This takes effect when you save the profile.
              </Dialog.Description>
              <div className="mt-6 flex justify-end gap-3">
                <button
                  type="button"
                  className="px-2"
                  onClick={() => setRemoving(false)}
                >
                  Back
                </button>
                <button
                  type="button"
                  className={primary}
                  onClick={() => onApply(null)}
                >
                  Delete skill
                </button>
              </div>
            </>
          ) : (
            <form
              className="grid min-w-0 gap-3 phone:gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                if (!valid) return;
                const shared =
                  Boolean(item?.shared) && assigned.length === roles.length;
                onApply({
                  skill: level ? { name: name.trim(), level } : name.trim(),
                  shared,
                  roles: shared ? item!.roles : assigned,
                });
              }}
            >
              <label className="grid gap-2 text-sm font-medium">
                Skill name
                <input
                  className={field}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="e.g. TypeScript"
                  maxLength={128}
                  required
                />
              </label>
              {duplicate && (
                <p role="alert" className="text-sm text-bright">
                  This skill is already listed.{" "}
                  <button
                    type="button"
                    className="underline underline-offset-4"
                    onClick={() => onEdit(key)}
                  >
                    Edit existing skill
                  </button>
                </p>
              )}
              <div className="grid gap-2 text-sm font-medium">
                <div className="flex flex-wrap justify-between gap-1">
                  Proficiency{" "}
                  <span className="text-xs font-normal text-muted">
                    Shared across roles
                  </span>
                </div>
                <SelectField
                  label="Proficiency"
                  value={level}
                  options={proficiency}
                  onChange={setLevel}
                />
              </div>
              <RolePicker
                roles={roles}
                assigned={assigned}
                locked={locked}
                onChange={setAssigned}
              />
              <Dialog.Description className="text-xs text-muted">
                Save the draft with Save &amp; rescore.
              </Dialog.Description>
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-edge pt-4">
                {item && (
                  <button
                    type="button"
                    aria-label="Delete skill"
                    title="Delete skill"
                    className={iconButton + " mr-auto hover:text-bright"}
                    disabled={locked.length > 0}
                    onClick={() => setRemoving(true)}
                  >
                    <Trash2 aria-hidden />
                  </button>
                )}
                <Dialog.Close className="min-h-11 px-2 text-sm text-muted hover:text-ink">
                  Cancel
                </Dialog.Close>
                <button
                  type="submit"
                  className={primary + " text-sm"}
                  disabled={!valid}
                >
                  {item ? "Apply changes" : "Add skill"}
                </button>
              </div>
            </form>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
