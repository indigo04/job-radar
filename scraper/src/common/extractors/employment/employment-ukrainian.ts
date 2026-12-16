import { EmploymentType } from '../../enums/job.enums.js';
import { normalizeText } from '../../utils/normalize-text.js';

import {
  UKRAINIAN_EMPLOYMENT_PATTERNS,
  UKRAINIAN_SHARED_EMPLOYMENT_PATTERNS,
} from './employment-ukrainian.patterns.js';

/** Collect employment signals including coordinated Ukrainian workload alternatives. */
export function extractUkrainianEmploymentCandidates(
  text: string,
): EmploymentType[] {
  const value = normalizeText(text);

  const candidates = new Set<EmploymentType>();

  const hasSharedEmployment = UKRAINIAN_SHARED_EMPLOYMENT_PATTERNS.some(
    (pattern) => pattern.test(value),
  );

  if (hasSharedEmployment) {
    candidates.add(EmploymentType.FULL_TIME);
    candidates.add(EmploymentType.PART_TIME);
  }

  for (const { type, pattern } of UKRAINIAN_EMPLOYMENT_PATTERNS) {
    if (pattern.test(value)) {
      candidates.add(type);
    }
  }

  return [...candidates];
}
