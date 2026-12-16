import type { Job } from '../generated/prisma/client.js';
import { locationEligibility } from './location.js';
import {
  levels,
  proficiencyLevels,
  seniorities,
  type MatchingProfile,
} from './profile.js';

/** Stored evidence shared by ingestion and offline rescoring. */
type Vacancy = Pick<
  Job,
  | 'title'
  | 'description'
  | 'category'
  | 'seniority'
  | 'experienceYears'
  | 'workFormat'
  | 'location'
  | 'englishLevel'
> & {
  skills: { name: string }[];
};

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
function canonical(value: string): string {
  const key = value
    .trim()
    .toLowerCase()
    .replace(/(react|next|node|express)\.js\b/g, '$1js');
  return Object.hasOwn(aliases, key) ? aliases[key] : key;
}

const optional =
  /nice[- ]to[- ]have|preferred|bonus|would be a plus|як плюс|буде плюсом|бажан/iu;
const required = /requirements|required|must[- ]have|вимоги|обов’язков/iu;
const heading =
  /^(?:requirements|must[- ]haves?|preferred|nice[- ]to[- ]haves?|вимоги|буде плюсом)$/iu;
const sectionEnd = /responsibilit|we offer|обов’язки|пропонуємо/iu;

/** Give structured tags neutral priority unless a requirement or preference explicitly labels them. */
function skillEvidence(job: Vacancy) {
  const tags = new Map(job.skills.map(({ name }) => [canonical(name), name]));
  const body = job.title + '\n' + job.description;
  for (const tool of ['ChatGPT', 'Codex']) {
    if (new RegExp('\\b' + tool + '\\b', 'i').test(body))
      tags.set(canonical(tool), tool);
  }
  const lines = body.split(/\n|<br\s*\/?\s*>|<\/p>/iu);
  const requiredLevels = new Map<string, (typeof proficiencyLevels)[number]>();
  const evidence = new Map<string, Set<string>>();
  let section = 'listed';
  for (const line of lines) {
    const priority = optional.test(line)
      ? 'preferred'
      : required.test(line)
        ? 'required'
        : sectionEnd.test(line)
          ? 'listed'
          : section;
    if (
      /[:：]\s*$/.test(line.trim()) ||
      heading.test(line.trim()) ||
      sectionEnd.test(line)
    )
      section = priority;
    for (const [key, name] of tags) {
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (
        !new RegExp(
          '(?<![\\p{L}\\p{N}])' + escaped + '(?![\\p{L}\\p{N}])',
          'iu',
        ).test(line)
      )
        continue;
      // Accept only levels directly attached to this skill, such as "advanced React".
      for (const level of proficiencyLevels) {
        if (
          new RegExp(
            '\\b' + level + '\\s+' + escaped + '(?![\\p{L}\\p{N}])',
            'iu',
          ).test(line)
        ) {
          requiredLevels.set(key, level);
        }
      }
      const seen = evidence.get(key) ?? new Set<string>();
      seen.add(priority);
      evidence.set(key, seen);
    }
  }
  return [...tags.keys()].sort().map((skill) => {
    const seen = evidence.get(skill);
    const isRequired = seen?.has('required') === true;
    const isPreferred = seen?.has('preferred') === true;
    const priority =
      isRequired === isPreferred
        ? 'listed'
        : isRequired
          ? 'required'
          : 'preferred';
    return {
      skill,
      priority,
      requiredLevel: requiredLevels.get(skill) ?? null,
      weight: { required: 3, listed: 2, preferred: 1 }[priority],
    };
  });
}

const roles = {
  FRONTEND: /\bfront[- ]?end\b/i,
  FULLSTACK: /\bfull[- ]?stack\b/i,
  BACKEND: /\bback[- ]?end\b/i,
  BLOCKCHAIN:
    /\b(?:blockchain|web3|solidity|smart[- ]contract)\s+(?:engineer|dev)/i,
};

/** Explicit job titles distinguish engineering direction from an employer's Web3 domain. */
function roleEvidence(job: Vacancy) {
  const titles = Object.entries(roles)
    .filter(([, pattern]) => pattern.test(job.title))
    .map(([name]) => name);
  if (titles.length) return titles;
  return job.category === 'OTHER' ? [] : [job.category];
}

/** Retain alternative arrangements explicitly present in the normalized location. */
function formatEvidence(job: Vacancy) {
  const formats = new Set<string>();
  if (job.workFormat !== 'UNKNOWN') formats.add(job.workFormat);
  const location = job.location ?? '';
  for (const [name, regex] of [
    ['REMOTE', /remote|віддален/i],
    ['HYBRID', /hybrid|гібрид/i],
    ['OFFICE', /office|офіс/i],
  ] as const) {
    if (regex.test(location)) formats.add(name);
  }
  return [...formats].sort();
}

/** Recognize explicit career-level ranges before falling back to the provider's single level. */
function seniorityEvidence(job: Vacancy) {
  const mentions = [
    ...job.title
      .toUpperCase()
      .matchAll(
        /\b(TRAINEE|STRONG[- ]JUNIOR|JUNIOR|MIDDLE|MID|SENIOR|LEAD)\b/g,
      ),
  ].map(([label]) => (label === 'MID' ? 'MIDDLE' : label.replace(/[- ]/, '_')));
  if (!mentions.length)
    return job.seniority === 'UNKNOWN' ? [] : [job.seniority];
  const indices = mentions.map((label) =>
    seniorities.indexOf(label as (typeof seniorities)[number]),
  );
  return seniorities.slice(Math.min(...indices), Math.max(...indices) + 1);
}

/** Unknown criteria contribute half their weight and remain visibly unassessed. */
function criterion(weight: number, fit: number | null) {
  return { weight, assessed: fit !== null, points: weight * (fit ?? 0.5) };
}

/** Evaluate each career track independently and persist the highest score and its evidence. */
export function scoreVacancy(job: Vacancy, profile: MatchingProfile) {
  const tags = skillEvidence(job);
  const directions = roleEvidence(job);
  const formats = formatEvidence(job);
  const jobLevels = seniorityEvidence(job);
  // AI tool mentions alone provide insufficient evidence about the engineering stack.
  const hasStackEvidence = tags.some(
    ({ skill }) => skill !== 'chatgpt' && skill !== 'codex',
  );
  const location = profile.locationPolicy
    ? locationEligibility(formats, job.location, job.description)
    : null;
  const formatFit =
    profile.workFormats && formats.length
      ? Number(profile.workFormats.some((item) => formats.includes(item)))
      : null;
  const work =
    location === null
      ? formatFit
      : formatFit === 0 || location.fit === 0
        ? 0
        : profile.workFormats && formatFit === null
          ? null
          : location.fit;
  const english =
    job.englishLevel === 'NONE'
      ? 1
      : profile.english && job.englishLevel !== 'UNKNOWN'
        ? Number(
            levels.indexOf(profile.english) >= levels.indexOf(job.englishLevel),
          )
        : null;
  const tracks = profile.tracks.map((track) => {
    // Track entries override shared aliases, allowing different proficiency by career direction.
    const known = new Map<string, (typeof proficiencyLevels)[number] | null>();
    for (const entry of [...profile.sharedSkills, ...track.skills]) {
      if (typeof entry === 'string') known.set(canonical(entry), null);
      else known.set(canonical(entry.name), entry.level);
    }
    const skills = tags.map((tag) => {
      const level = known.get(tag.skill);
      const matched = level !== undefined;
      let fit = Number(matched);
      if (matched && tag.requiredLevel) {
        fit =
          level === null
            ? 0.5
            : Number(
                proficiencyLevels.indexOf(level) >=
                  proficiencyLevels.indexOf(tag.requiredLevel),
              );
      }
      return { ...tag, matched, level: level ?? null, fit };
    });
    const total = skills.reduce((sum, tag) => sum + tag.weight, 0);
    const matched = skills.reduce((sum, tag) => sum + tag.fit * tag.weight, 0);
    const yearsFit =
      job.experienceYears !== null && track.experienceMonths !== undefined
        ? Number(track.experienceMonths >= job.experienceYears * 12)
        : null;
    const levelFit =
      track.seniority && jobLevels.length
        ? Number(jobLevels.includes(track.seniority))
        : null;
    const experience =
      yearsFit !== null && levelFit !== null && yearsFit !== levelFit
        ? null
        : (yearsFit ?? levelFit);
    const criteria = {
      skills: criterion(40, hasStackEvidence ? matched / total : null),
      experience: criterion(20, experience),
      role: criterion(
        15,
        directions.length ? Number(directions.includes(track.role)) : null,
      ),
      work: criterion(10, work),
      english: criterion(10, english),
      salary: criterion(5, null),
    };
    const score = Object.values(criteria).reduce(
      (sum, value) => sum + value.points,
      0,
    );
    return {
      role: track.role,
      score,
      criteria,
      skills,
      seniority: track.seniority ?? null,
      experienceMonths: track.experienceMonths ?? null,
    };
  });
  tracks.sort((a, b) => b.score - a.score);
  const best = tracks[0];
  return {
    matchScore: Math.round(best.score),
    matchDetails: {
      version: 2,
      locationPolicy: profile.locationPolicy ?? null,
      locationReason: location?.reason ?? null,
      role: best.role,
      criteria: best.criteria,
      skills: best.skills,
      experienceMonths: best.experienceMonths,
      requiredYears: job.experienceYears,
      seniority: best.seniority,
      jobLevels,
      directions,
      formats,
      location: job.location,
      englishRequired: job.englishLevel,
      englishProfile: profile.english ?? null,
      acceptedFormats: profile.workFormats ?? [],
      salaryReason: 'Pay period unavailable',
      tracks: tracks.map(({ role, score }) => ({
        role,
        score: Math.round(score),
      })),
    },
  };
}
