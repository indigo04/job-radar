/** The browser changes skill entries only. Preserve all other validated preferences on save. */
export type Skill = string | { name: string; level: string };
export type ProfileSnapshot = {
  version: string;
  profile: {
    sharedSkills: Skill[];
    tracks: { role: string; skills: Skill[] }[];
    english?: string;
  };
};

/** Ungraded skills are stored as plain strings in the matching profile. */
export function skillName(skill: Skill) {
  return typeof skill === "string" ? skill : skill.name;
}
