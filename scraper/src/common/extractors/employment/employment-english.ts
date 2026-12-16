import { EmploymentType } from '../../enums/job.enums.js';
import { normalizeText } from '../../utils/normalize-text.js';

import { ENGLISH_EMPLOYMENT_PATTERNS } from './employment-english.patterns.js';

/** Collect distinct employment types supported by an English clause. */
export function extractEnglishEmploymentCandidates(
  text: string,
): EmploymentType[] {
  const value = normalizeText(text);

  const candidates = new Set<EmploymentType>();

  for (const { type, pattern } of ENGLISH_EMPLOYMENT_PATTERNS) {
    if (pattern.test(value)) {
      candidates.add(type);
    }
  }

  return [...candidates];
}
