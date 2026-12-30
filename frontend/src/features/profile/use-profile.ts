import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { skillName, type ProfileSnapshot } from "./types";
import {
  memberships,
  skillCatalog,
  skillKey,
  withSkills,
  type SkillEntry,
} from "./skills";

/** Retain edits across track changes and conflicts. Only confirmed saves advance the version. */
export function useProfile(initial: ProfileSnapshot, endpoint: string) {
  const router = useRouter();
  const [saved, setSaved] = useState(initial);
  const [snapshot, setSnapshot] = useState(initial);
  const [track, setTrack] = useState("");
  const [search, setSearch] = useState("");
  // Null closes the dialog. The empty key denotes a new skill.
  const [target, setTarget] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<"edit" | "restore" | null>(null);
  const dirty = draft !== null;

  // A failed request or a revision conflict must leave the unsaved draft protected.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const { profile } = snapshot;
  const roles = profile.tracks.map((item) => item.role);
  const catalog = skillCatalog(profile);
  const entries = [...catalog.values()];
  const visible = entries
    .filter(
      (item) =>
        (!track || memberships(item, roles).includes(track)) &&
        skillName(item.skill)
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
    )
    .sort((a, b) => skillName(a.skill).localeCompare(skillName(b.skill), "en"));
  const required = new Set(
    roles.filter(
      (role) =>
        entries.filter((item) => item.roles.includes(role)).length === 1,
    ),
  );

  /** Replace the whole entry by its original key so a rename reaches every role. */
  function apply(next: SkillEntry | null) {
    const items = entries.filter((entry) => skillKey(entry.skill) !== target);
    if (next) {
      items.push(next);
      if (track && !memberships(next, roles).includes(track)) setTrack("");
      if (
        !skillName(next.skill)
          .toLowerCase()
          .includes(search.trim().toLowerCase())
      )
        setSearch("");
    }
    setSnapshot({ ...snapshot, profile: withSkills(profile, items) });
    setDraft("edit");
    setStatus("Unsaved changes");
    setTarget(null);
  }

  /** Keep the current optimistic version even when loading historical data. */
  function restore(previous: ProfileSnapshot["profile"]) {
    setSnapshot({ ...saved, profile: previous });
    setStatus("Previous version loaded as a draft.");
    setTrack("");
    setSearch("");
    setDraft("restore");
  }

  function discard() {
    setSnapshot(saved);
    setDraft(null);
    setTrack("");
    setSearch("");
    setStatus("Draft discarded.");
  }

  async function save() {
    setSaving(true);
    setStatus("Updating vacancy scores…");
    try {
      const response = await fetch(endpoint, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        // Only normalize edited skills. Preserve the exact order and inline levels of a restore or retry.
        body: JSON.stringify(
          draft === "edit"
            ? { ...snapshot, profile: withSkills(profile, entries) }
            : snapshot,
        ),
      });
      if (response.status === 401 || response.status === 403) {
        router.replace("/");
        return;
      }
      if (response.status === 409) {
        setStatus(
          "Profile changed or read-only. Reload to check the current version.",
        );
        return;
      }
      if (!response.ok) throw new Error();
      const result = await response.json();
      setDraft(null);
      setSaved({ profile: result.profile, version: result.version });
      setSnapshot({ profile: result.profile, version: result.version });
      setStatus(
        result.rescored
          ? "Profile and scores updated."
          : "Profile saved. Save again to retry scoring.",
      );
      router.refresh();
    } catch {
      setStatus("Could not confirm save. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }
  return {
    snapshot,
    restore,
    discard,
    roles,
    track,
    setTrack,
    visible,
    required,
    search,
    setSearch,
    target,
    setTarget,
    catalog,
    apply,
    save,
    saving,
    dirty,
    status,
  };
}
