import { EmploymentType } from '../../enums/job.enums.js';

/** English expressions grouped by the employment type they indicate. */
interface EnglishEmploymentPattern {
  type: EmploymentType;
  pattern: RegExp;
}

/** English workload and engagement phrases used for candidate collection. */
export const ENGLISH_EMPLOYMENT_PATTERNS: EnglishEmploymentPattern[] = [
  {
    type: EmploymentType.FULL_TIME,
    pattern: /\bfull[\s-]?time\b/iu,
  },
  {
    type: EmploymentType.PART_TIME,
    pattern: /\bpart[\s-]?time\b/iu,
  },
  {
    type: EmploymentType.CONTRACT,
    pattern:
      /\bcontract[\s-]+(?:based|positions?|roles?|employment|jobs?|work)\b|\bfixed[\s-]+term\s+contracts?\b|\b(?:employment|job)\s+type\s*:\s*contract\b/iu,
  },
  {
    type: EmploymentType.INTERNSHIP,
    pattern: /\binternships?\b/iu,
  },
];
