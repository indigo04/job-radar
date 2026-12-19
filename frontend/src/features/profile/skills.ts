import { proficiency } from "./presentation";
import { skillName, type Skill, type ProfileSnapshot } from "./types";

type Profile = ProfileSnapshot["profile"];

/** A shared entry belongs to every role. Keep explicit memberships for the API's nonempty tracks. */
export type SkillEntry = {
  skill: Skill;
  shared: boolean;
  roles: string[];
};

const levels = proficiency.map((item) => item.value);

// Keep the editor aligned with the matching engine's technology aliases.
const aliases = new Map(
  Object.entries({
    js: "javascript",
    ts: "typescript",
    reactjs: "react",
    nextjs: "next.js",
    nodejs: "node.js",
    expressjs: "express.js",
    postgres: "postgresql",
    "react query": "tanstack query",
    sass: "scss",
    tailwind: "tailwind css",
    "rest api": "rest",
    websocket: "websockets",
    "openai codex": "codex",
  }),
);

/** Use the same identity for additions, filtering and legacy duplicate entries. */
export function skillKey(skill: Skill) {
  const key = skillName(skill)
    .trim()
    .toLowerCase()
    .replace(/(react|next|node|express)\.js\b/g, "$1js");
  return aliases.get(key) ?? key;
}

function rank(skill: Skill) {
  return typeof skill === "string" ? -1 : levels.indexOf(skill.level);
}

/** Merge old duplicates without letting an unspecified entry erase an explicit level. */
export function skillCatalog(profile: Profile) {
  const catalog = new Map<string, SkillEntry>();
  function include(skill: Skill, role?: string) {
    const key = skillKey(skill);
    const item = catalog.get(key) ?? {
      skill,
      shared: !role,
      roles: [] as string[],
    };
    if (rank(skill) > rank(item.skill) && typeof skill !== "string") {
      item.skill = { name: skillName(item.skill), level: skill.level };
    }
    if (role && !item.roles.includes(role)) item.roles.push(role);
    catalog.set(key, item);
  }
  for (const skill of profile.sharedSkills) include(skill);
  for (const track of profile.tracks) {
    for (const skill of track.skills) include(skill, track.role);
  }
  for (const [name, level] of Object.entries(profile.skillLevels ?? {})) {
    const item = catalog.get(skillKey(name));
    if (item) item.skill = { name: skillName(item.skill), level };
  }
  return catalog;
}

/** Keep the existing profile contract and every preference outside the skill lists. */
export function withSkills(profile: Profile, entries: SkillEntry[]): Profile {
  return {
    ...profile,
    skillLevels: Object.fromEntries(
      entries.flatMap(({ skill }) =>
        typeof skill === "string" ? [] : [[skill.name, skill.level]],
      ),
    ),
    sharedSkills: entries
      .filter((item) => item.shared)
      .map((item) => skillName(item.skill)),
    tracks: profile.tracks.map((track) => ({
      ...track,
      skills: entries
        .filter((item) => item.roles.includes(track.role))
        .map((item) => skillName(item.skill)),
    })),
  };
}

/** Removing one role from a shared skill makes the remaining assignments explicit. */
export function memberships(item: SkillEntry, roles: string[]) {
  return item.shared ? roles : item.roles;
}
