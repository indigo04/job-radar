import { roleLabels } from "./presentation";
import { memberships, skillCatalog } from "./skills";
import { skillName, type ProfileSnapshot } from "./types";

type Profile = ProfileSnapshot["profile"];
export type Version = { replacedAt: string; profile: Profile };

/** Compare effective roles and levels, including aliases and shared tools. */
function descriptions(profile: Profile) {
  const roles = profile.tracks.map((t) => t.role);
  return new Map(
    [...skillCatalog(profile)].map(([key, entry]) => [
      key,
      [
        skillName(entry.skill),
        typeof entry.skill === "string" ? "Unspecified" : entry.skill.level,
        memberships(entry, roles)
          .map((role) => roleLabels[role])
          .join(", "),
      ].join(" · "),
    ]),
  );
}

/** Show what loading the old profile would change before placing it in the editor. */
export function Versions({
  items,
  current,
  locked,
  restore,
}: {
  items: Version[];
  current: Profile;
  locked: boolean;
  restore: (value: Profile) => void;
}) {
  const now = descriptions(current);
  if (!items.length)
    return (
      <p>No previous versions yet. Save a change to create the first backup.</p>
    );
  return (
    <>
      <p>
        Previous profiles, newest first. Loading a version replaces the entire
        draft, including preferences. Review it before saving.
      </p>
      {locked && (
        <p className="text-bright">
          Save or discard your edits before loading another version.
        </p>
      )}
      {items.map(({ profile, replacedAt }) => {
        const old = descriptions(profile);
        const changes = [...new Set([...now.keys(), ...old.keys()])].filter(
          (key) => now.get(key) !== old.get(key),
        );
        return (
          <details className="border-t border-edge py-3" key={replacedAt}>
            <summary className="cursor-pointer font-medium text-ink">
              Before {new Date(replacedAt).toLocaleString()} · {old.size} skills
              · {changes.length} changed
            </summary>
            <div className="my-3 grid gap-2">
              <p>
                English {profile.english ?? "unspecified"} ·{" "}
                {profile.tracks
                  .map(
                    (track) =>
                      roleLabels[track.role] +
                      (track.experienceMonths === undefined
                        ? ""
                        : " " + track.experienceMonths + " months"),
                  )
                  .join(" · ")}
              </p>
              {changes.map((key) => (
                <p key={key} className="border-l-2 border-edge pl-3">
                  {now.get(key) ?? "Absent"} →{" "}
                  <span className="text-ink">{old.get(key) ?? "Remove"}</span>
                </p>
              ))}
            </div>
            <button
              type="button"
              className="min-h-11 rounded-lg border border-accent px-4 text-bright disabled:opacity-50"
              disabled={locked}
              onClick={() => restore(profile)}
            >
              Load as draft
            </button>
          </details>
        );
      })}
    </>
  );
}
