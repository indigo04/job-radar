import { useState } from "react";
import { useRouter } from "next/navigation";
import { skillName, type ProfileSnapshot, type Skill } from "./types";

/** Retain edits across track changes and conflicts. Only confirmed saves advance the version. */
export function useProfile(initial: ProfileSnapshot, endpoint: string) {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState(initial);
  const [track, setTrack] = useState("");
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const { profile } = snapshot;
  const skills =
    profile.tracks.find((item) => item.role === track)?.skills ??
    profile.sharedSkills;
  function replace(items: Skill[]) {
    const next = track
      ? {
          tracks: profile.tracks.map((item) =>
            item.role === track ? { ...item, skills: items } : item,
          ),
        }
      : { sharedSkills: items };
    setSnapshot({ ...snapshot, profile: { ...profile, ...next } });
    setStatus("Unsaved changes");
  }
  function add(name: string) {
    if (
      skills.some(
        (skill) => skillName(skill).toLowerCase() === name.toLowerCase(),
      )
    ) {
      setStatus("This skill is already listed.");
      return false;
    }
    replace([...skills, name]);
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
        body: JSON.stringify(snapshot),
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
    profile,
    track,
    setTrack,
    skills,
    replace,
    add,
    save,
    saving,
    status,
  };
}
