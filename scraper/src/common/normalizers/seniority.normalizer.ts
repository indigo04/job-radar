import { Seniority } from '../enums/job.enums.js';
import { normalizeText } from '../utils/normalize-text.js';

const WORD_CHARACTERS = String.raw`\p{L}\p{M}\p{N}_`;

/** Career progression used to sort candidates and expand inclusive ranges. */
export const SENIORITY_ORDER: readonly Seniority[] = [
  Seniority.TRAINEE,
  Seniority.JUNIOR,
  Seniority.STRONG_JUNIOR,
  Seniority.MIDDLE,
  Seniority.SENIOR,
  Seniority.LEAD,
];

/** A canonical level and its expression for matching title or description text. */
interface SeniorityPattern {
  readonly level: Seniority;
  readonly source: string;
}

/** Matched level with half-open offsets in normalized text. */
export interface SeniorityMatch {
  readonly level: Seniority;
  readonly text: string;
  readonly start: number;
  readonly end: number;
}

const JUNIOR_ALIAS = String.raw`(?:junior|jr|джуніор(?:а|ом|и|ів)?|джун(?:а|ом|и|ів)?)`;

const SENIORITY_PATTERNS: readonly SeniorityPattern[] = [
  {
    level: Seniority.STRONG_JUNIOR,
    source: String.raw`(?:strong|стронг)[ -]+${JUNIOR_ALIAS}|${JUNIOR_ALIAS} *\+|${JUNIOR_ALIAS}[ -]+plus`,
  },
  {
    level: Seniority.LEAD,
    source: String.raw`(?:team|tech)[ -]*lead|lead(?![\s-]+generation(?![${WORD_CHARACTERS}]))|staff|principal|head|cto|тім[ -]*лід|тим[ -]*лід|тех[ -]*лід`,
  },
  {
    level: Seniority.SENIOR,
    source: String.raw`senior|sr|сеньйор(?:а|ом|и|ів)?|сеніор(?:а|ом|и|ів)?`,
  },
  {
    level: Seniority.MIDDLE,
    source: String.raw`middle|medior|mid(?:[ -]+level)?|мідд?л(?:а|ом|и|ів)?`,
  },
  {
    level: Seniority.JUNIOR,
    source: JUNIOR_ALIAS,
  },
  {
    level: Seniority.TRAINEE,
    source: String.raw`trainee|internship|intern|стажер(?:а|ка|ку|ки|ом)?|інтерн(?:а|ка|ку|ки|ом)?`,
  },
];

const LEVEL_PATTERN = new RegExp(
  [
    `(?<![${WORD_CHARACTERS}])`,
    '(?:',
    SENIORITY_PATTERNS.map(
      ({ level, source }) => `(?<${level}>${source})`,
    ).join('|'),
    ')',
    `(?![${WORD_CHARACTERS}])`,
  ].join(''),
  'giu',
);

/** Locate multilingual seniority labels while respecting Unicode word boundaries. */
export function extractSeniorityMatches(text: string): SeniorityMatch[] {
  const value = normalizeText(text);

  if (!value) {
    return [];
  }

  const matches: SeniorityMatch[] = [];

  for (const match of value.matchAll(LEVEL_PATTERN)) {
    // LEVEL_PATTERN has one named capture per alternative, so exactly one is set.
    for (const { level } of SENIORITY_PATTERNS) {
      if (match.groups?.[level] !== undefined) {
        matches.push({
          level,
          text: match[0],
          start: match.index,
          end: match.index + match[0].length,
        });
        break;
      }
    }
  }

  return matches;
}

/** Deduplicate matched levels in increasing order of seniority. */
export function extractSeniorityLevels(text: string): Seniority[] {
  const matches = extractSeniorityMatches(text);

  const levels = new Set(matches.map((match) => match.level));

  return SENIORITY_ORDER.filter((level) => levels.has(level));
}

/** Return the highest matched level or UNKNOWN when the text supplies none. */
export function normalizeSeniority(text: string): Seniority {
  const levels = extractSeniorityLevels(text);

  return levels.at(-1) ?? Seniority.UNKNOWN;
}
