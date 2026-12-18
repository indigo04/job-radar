import { proficiencyLevels, type MatchingProfile } from './profile.js';

const aliases: Record<string, string> = {
  js: 'javascript',
  ts: 'typescript',
  reactjs: 'react',
  nextjs: 'next.js',
  nodejs: 'node.js',
  expressjs: 'express.js',
  postgres: 'postgresql',
  'react query': 'tanstack query',
  sass: 'scss',
  tailwind: 'tailwind css',
  'rest api': 'rest',
  websocket: 'websockets',
  'openai codex': 'codex',
};

/** Collapse common spelling variants while preserving distinct technologies such as C++ and C#. */
export function canonical(value: string): string {
  const key = value
    .trim()
    .toLowerCase()
    .replace(/(react|next|node|express)\.js\b/g, '$1js');
  return Object.hasOwn(aliases, key) ? aliases[key] : key;
}

type Level = (typeof proficiencyLevels)[number];

/** One proficiency per technology, even for legacy profiles with conflicting aliases. */
export function profileLevels(profile: MatchingProfile) {
  const result = new Map<string, Level>();
  for (const skill of [
    ...profile.sharedSkills,
    ...profile.tracks.flatMap((track) => track.skills),
  ]) {
    if (typeof skill === 'string') continue;
    const key = canonical(skill.name);
    const current = result.get(key);
    if (
      !current ||
      proficiencyLevels.indexOf(skill.level) >
        proficiencyLevels.indexOf(current)
    ) {
      result.set(key, skill.level);
    }
  }
  // The owner's latest global edit supersedes any older inline level.
  for (const [name, level] of Object.entries(profile.skillLevels ?? {})) {
    result.set(canonical(name), level);
  }
  return result;
}
