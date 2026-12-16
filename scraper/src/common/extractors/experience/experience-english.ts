import { normalizeText } from '../../utils/normalize-text.js';

import {
  ENGLISH_EXPERIENCE_PATTERNS,
  ENGLISH_NO_EXPERIENCE_PATTERNS,
  ENGLISH_MAXIMUM_EXPERIENCE_PATTERN,
} from './experience-english.patterns.js';

/** Convert English durations to distinct year values and discard upper bounds. */
export function extractEnglishExperienceCandidates(text: string): number[] {
  const value = normalizeText(text);

  const candidates: number[] = [];

  for (const pattern of ENGLISH_EXPERIENCE_PATTERNS) {
    for (const match of value.matchAll(pattern)) {
      const amount = Number(match[1].replace(',', '.'));

      const unit = match[2].toLowerCase();

      if (!Number.isFinite(amount) || amount < 0) {
        continue;
      }

      const prefix = value.slice(Math.max(0, match.index - 40), match.index);

      if (ENGLISH_MAXIMUM_EXPERIENCE_PATTERN.test(`${prefix}${match[1]}`)) {
        continue;
      }

      const years = unit.startsWith('month') ? amount / 12 : amount;

      candidates.push(Number(years.toFixed(4)));
    }
  }

  return [...new Set(candidates)];
}

/** Recognize an explicit waiver of prior experience in English. */
export function hasEnglishNoExperienceRequirement(text: string): boolean {
  const value = normalizeText(text);

  return ENGLISH_NO_EXPERIENCE_PATTERNS.some((pattern) => pattern.test(value));
}
