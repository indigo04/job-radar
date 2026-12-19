import { Check, Plus } from "lucide-react";
import { roleLabels } from "./presentation";

/** Only the draft form offers interactive role chips. Locked assignments protect nonempty tracks. */
export function RolePicker({
  roles,
  assigned,
  locked,
  onChange,
}: {
  roles: string[];
  assigned: string[];
  locked: string[];
  onChange: (roles: string[]) => void;
}) {
  return (
    <fieldset>
      <legend className="text-sm font-medium">Roles</legend>
      <p className="mt-1 text-sm text-muted">Select one or more roles.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {roles.map((role) => {
          const selected = assigned.includes(role);
          const Icon = selected ? Check : Plus;
          return (
            <button
              key={role}
              type="button"
              aria-pressed={selected}
              disabled={locked.includes(role)}
              onClick={() =>
                onChange(
                  selected
                    ? assigned.filter((value) => value !== role)
                    : [...assigned, role],
                )
              }
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-edge px-3 text-sm font-medium text-muted hover:border-muted aria-pressed:border-accent/50 aria-pressed:bg-accent/10 aria-pressed:text-bright"
            >
              <Icon className="size-4" aria-hidden />
              {roleLabels[role]}
            </button>
          );
        })}
      </div>
      {locked.length > 0 && (
        <p className="mt-2 text-sm text-muted">
          Add another skill to{" "}
          {locked.map((role) => roleLabels[role]).join(", ")} before removing
          this one.
        </p>
      )}
    </fieldset>
  );
}
