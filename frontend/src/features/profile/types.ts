/** The browser changes skill entries only. Preserve all other validated preferences on save. */
export type Skill = string | { name: string; level: string };
export type ProfileSnapshot = {
  version: string;
  profile: {
    sharedSkills: Skill[];
    skillLevels?: Record<string, string>;
    tracks: { role: string; skills: Skill[]; experienceMonths?: number }[];
    english?: string;
  };
};

/** Role membership uses names. Older profiles can also contain inline proficiency. */
export function skillName(skill: Skill) {
  return typeof skill === "string" ? skill : skill.name;
}
