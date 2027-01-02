import { allowsDevelopmentRole } from './development-role.js';
import type { MatchingProfile } from './profile.js';
import { canonical } from './profile-skills.js';

// Frameworks in the same language family are learnable gaps. Infrastructure,
// version control and an industry's name are not evidence of language experience.
const siebel = /\bsiebel\b/iu;
const families = [
  siebel,
  /\b(?:javascript|typescript|js|ts|node|nest|next\.js|react|vue|angular|express|svelte|nuxt|electron|reactjs|nextjs|nodejs|nestjs|expressjs|vuejs)\b/iu,
  /\b(?:python|django|fastapi|flask)\b/iu,
  /\b(?:php|laravel|symfony)\b/iu,
  /\b(?:ruby|rails)\b/iu,
  /\b(?:java|kotlin|spring)\b/iu,
  /\b(?:go|golang)\b/iu,
  /\b(?:solidity|vyper)\b/iu,
  /\brust\b/iu,
  /\bswift\b/iu,
  /\bdart\b/iu,
  /\bscala\b/iu,
  /\bui[ -]?path\b/iu,
  /(?:\bc#|\.net\b|\bdotnet\b)/iu,
  /\bc\+\+/iu,
  // BAS applications run on BAF. Older titles also use 1C with either Latin or Cyrillic C.
  /(?<![\p{L}\p{N}_])(?:bas|baf|1[cс])(?![\p{L}\p{N}_])/iu,
];

type Vacancy = {
  title: string;
  experienceYears: number | null;
  description?: string;
};
type Evidence = { skill: string; priority: string };

// Web React experience alone cannot meet a requirement to have shipped native apps.
const native = /\breact[ -]?native\b/iu;
const nativeExperience =
  /\b(?:commercial|professional|production|hands-on) (?:react[ -]?native experience|experience (?:with|in) react[ -]?native)\b|\b(?:must[ -]have|mandatory|required)[:\s]+(?:experience (?:with|in) )?react[ -]?native\b|\breact[ -]?native (?:experience )?(?:is )?(?:required|mandatory)\b|(?:обов[’'ʼ]язков\p{L}*|комерційний) (?:практичний )?досвід (?:роботи )?(?:саме )?(?:з |у |в )?react[ -]?native\b/iu;
const alternativeOrOptional =
  /\bor\b|або|nice to have|preferred|as a plus|would be a plus|integration|\bapi\b|not required|\bno (?:prior )?(?:commercial )?react[ -]?native experience|optional|not mandatory|a bonus|буде (?:плюсом|перевагою)|не обов[’'ʼ]язков/iu;

/** Use explicit title or required stack evidence. Never exclude solely for missing data. */
export function exclusionReason(
  job: Vacancy,
  profile: MatchingProfile,
  tags: Evidence[],
  levels: string[],
) {
  if (!allowsDevelopmentRole(job.title)) return 'occupation';
  const months = profile.tracks.map((track) => track.experienceMonths);
  // Allow a one-year stretch and mixed junior/middle postings. An unknown track stays open.
  if (months.every((value) => value !== undefined)) {
    const available = Math.max(...months);
    if (
      job.experienceYears !== null &&
      job.experienceYears * 12 > available + 12
    )
      return 'experience';
    if (
      available < 24 &&
      levels.length &&
      levels.every((level) => level === 'SENIOR' || level === 'LEAD')
    )
      return 'seniority';
  }
  const known = [
    ...profile.sharedSkills,
    ...profile.tracks.flatMap((track) => track.skills),
  ].map((skill) => canonical(typeof skill === 'string' ? skill : skill.name));
  // Explicit title alternatives take precedence over incidental tools in the requirements.
  const named = families.filter((pattern) => pattern.test(job.title));
  const primary = named.length
    ? named
    : families.filter((pattern) =>
        tags.some(
          (tag) => tag.priority === 'required' && pattern.test(tag.skill),
        ),
      );
  const familiar = families.filter((pattern) =>
    known.some((name) => pattern.test(name)),
  );
  // A familiar client stack cannot substitute for an explicitly mandatory server language.
  // Keep alternatives and integration references open, including work against external APIs.
  if (familiar.length) {
    const clauses = (job.description ?? '').split(/[\n;•]|\. (?=[A-Z])/u);
    if (
      !known.some((skill) => native.test(skill)) &&
      clauses.some(
        (line) =>
          nativeExperience.test(line) && !alternativeOrOptional.test(line),
      )
    )
      return 'stack';
    // Siebel Open UI can mention JavaScript and CSS as bonuses for a CRM developer.
    // Commercial platform experience remains mandatory even under a generic title.
    if (
      !familiar.includes(siebel) &&
      clauses.some(
        (line) =>
          /(?:досвід комерційної розробки (?:з|на)|комерційний досвід (?:роботи )?з|commercial experience (?:with|in))\s+(?:oracle\s+)?siebel\b/iu.test(
            line,
          ) && !alternativeOrOptional.test(line),
      )
    )
      return 'stack';
    const mandatory = clauses.filter(
      (line) =>
        /\b(?:required|must have|mandatory|commercial experience with|(?:years?|yrs?) (?:of )?(?:professional )?experience (?:with|in))\b|обов’язково|комерційний досвід/iu.test(
          line,
        ) && !alternativeOrOptional.test(line),
    );
    const combined =
      /\s(?:\+|and|&|та)\s/iu.test(job.title) &&
      !/\bor\b|або|integration|\bapi\b/iu.test(job.title);
    const missing = families.some(
      (pattern) =>
        !familiar.includes(pattern) &&
        ((combined && named.includes(pattern)) ||
          mandatory.some((line) => pattern.test(line))),
    );
    if (missing) return 'stack';
  }
  if (
    primary.length &&
    familiar.length &&
    !primary.some((pattern) => familiar.includes(pattern))
  )
    return 'stack';
  return null;
}
