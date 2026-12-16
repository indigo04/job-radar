import { normalizeText } from '../../utils/normalize-text.js';

import {
  UKRAINIAN_EXPERIENCE_PATTERNS,
  UKRAINIAN_NO_EXPERIENCE_PATTERNS,
  UKRAINIAN_MAXIMUM_EXPERIENCE_PATTERN,
} from './experience-ukrainian.patterns.js';

/** Convert Ukrainian durations to distinct year values while excluding upper bounds. */
export function extractUkrainianExperienceCandidates(text: string): number[] {
  const value = normalizeText(text);

  const candidates: number[] = [];

  for (const pattern of UKRAINIAN_EXPERIENCE_PATTERNS) {
    for (const match of value.matchAll(pattern)) {
      const amount = Number(match[1].replace(',', '.'));

      const unit = match[2].toLowerCase();

      if (!Number.isFinite(amount) || amount < 0) {
        continue;
      }

      const prefix = value.slice(Math.max(0, match.index - 40), match.index);

      const context = `${prefix}${match[0]}`;

      if (UKRAINIAN_MAXIMUM_EXPERIENCE_PATTERN.test(context)) {
        continue;
      }

      const years = unit.startsWith('місяц') ? amount / 12 : amount;

      candidates.push(Number(years.toFixed(4)));
    }
  }

  return [...new Set(candidates)];
}

/** Recognize an explicit waiver of prior experience in Ukrainian. */
export function hasUkrainianNoExperienceRequirement(text: string): boolean {
  const value = normalizeText(text);

  return UKRAINIAN_NO_EXPERIENCE_PATTERNS.some((pattern) =>
    pattern.test(value),
  );
}
