import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ProfileSnapshot, Skill } from "./types";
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
  const [snapshot, setSnapshot] = useState(initial);
  const [track, setTrack] = useState("");
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const { profile } = snapshot;
  const roles = profile.tracks.map((item) => item.role);
  const catalog = skillCatalog(profile);
  const entries = [...catalog.values()];
  const visible = entries.filter(
    (item) => !track || memberships(item, roles).includes(track),
  );
  const required = new Set(
    roles.filter(
      (role) =>
        entries.filter((item) => item.roles.includes(role)).length === 1,
    ),
  );

  function update(items: SkillEntry[]) {
    setSnapshot({ ...snapshot, profile: withSkills(profile, items) });
    setStatus("Unsaved changes");
  }

  function change(item: SkillEntry, skill: Skill) {
    update(
      entries.map((entry) => (entry === item ? { ...item, skill } : entry)),
    );
  }

  function assign(item: SkillEntry, nextRoles: string[]) {
    update(
      entries.flatMap((entry) =>
        entry !== item
          ? [entry]
          : nextRoles.length
            ? [{ ...item, shared: false, roles: nextRoles }]
            : [],
      ),
    );
  }

  function add(name: string) {
    const existing = catalog.get(skillKey(name));
    if (existing) {
      if (!track || memberships(existing, roles).includes(track)) {
        setStatus("This skill is already listed.");
        return false;
      }
      assign(existing, [...existing.roles, track]);
    } else {
      update([
        ...entries,
        { skill: name, shared: !track, roles: track ? [track] : [] },
      ]);
    }
    return true;
  }
  async function save() {
    setSaving(true);
    setStatus("Updating vacancy scores…");
    try {
      const response = await fetch(endpoint, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...snapshot,
          profile: withSkills(profile, entries),
        }),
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
    roles,
    track,
    setTrack,
    visible,
    required,
    change,
    assign,
    add,
    save,
    saving,
    status,
  };
}
