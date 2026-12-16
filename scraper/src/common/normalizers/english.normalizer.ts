import { EnglishLevel } from '../enums/job.enums.js';
import { normalizeText } from '../utils/normalize-text.js';

const ENGLISH_LEVEL_MAP: Record<string, EnglishLevel> = {
  a1: EnglishLevel.A1,
  a2: EnglishLevel.A2,
  b1: EnglishLevel.B1,
  b2: EnglishLevel.B2,
  c1: EnglishLevel.C1,
  c2: EnglishLevel.C2,

  beginner: EnglishLevel.A1,
  elementary: EnglishLevel.A2,
  'pre-intermediate': EnglishLevel.A2,
  intermediate: EnglishLevel.B1,
  'upper-intermediate': EnglishLevel.B2,
  advanced: EnglishLevel.C1,
  proficient: EnglishLevel.C2,
};

// The aliases contain only letters, digits and hyphens. Keep the matcher in sync with the map.
const LEVEL_PATTERN = new RegExp(
  '\\b(?:' + Object.keys(ENGLISH_LEVEL_MAP).join('|') + ')\\b',
  'g',
);

/** Numeric ordering for comparing CEFR levels and the two non-CEFR states. */
export const ENGLISH_LEVEL_ORDER: Record<EnglishLevel, number> = {
  [EnglishLevel.UNKNOWN]: -1,
  [EnglishLevel.NONE]: 0,
  [EnglishLevel.A1]: 1,
  [EnglishLevel.A2]: 2,
  [EnglishLevel.B1]: 3,
  [EnglishLevel.B2]: 4,
  [EnglishLevel.C1]: 5,
  [EnglishLevel.C2]: 6,
};

/** Collect distinct CEFR levels after normalizing equivalent language labels. */
export function extractEnglishLevels(text: string): EnglishLevel[] {
  const value = normalizeText(text)
    .toLowerCase()
    .replace(/\b(upper|pre)[\s-]+intermediate\b/g, '$1-intermediate');

  const levels = new Set<EnglishLevel>();

  for (const match of value.matchAll(LEVEL_PATTERN)) {
    levels.add(ENGLISH_LEVEL_MAP[match[0]]);
  }

  return [...levels];
}

/** Return a single unambiguous level or UNKNOWN. */
export function normalizeEnglishLevel(text: string): EnglishLevel {
  const levels = extractEnglishLevels(text);

  if (levels.length !== 1) {
    return EnglishLevel.UNKNOWN;
  }

  return levels[0];
}
