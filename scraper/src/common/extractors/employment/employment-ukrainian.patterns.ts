import { EmploymentType } from '../../enums/job.enums.js';

/** Ukrainian expressions grouped by their employment classification. */
interface UkrainianEmploymentPattern {
  type: EmploymentType;
  pattern: RegExp;
}

const LEFT_BOUNDARY = String.raw`(?<![\p{L}\p{N}_])`;
const RIGHT_BOUNDARY = String.raw`(?![\p{L}\p{N}_])`;

const FULL = String.raw`повн(?:а|у|ої|ою|ій)`;
const PART = String.raw`(?:неповн|частков)(?:а|у|ої|ою|ій)`;

const EMPLOYMENT = String.raw`зайнят(?:ість|ості|істю)`;

const FULL_DAY = String.raw`повн(?:ий|ого|ому|им)`;
const PART_DAY = String.raw`неповн(?:ий|ого|ому|им)`;

const WORKING_DAY = String.raw`робоч(?:ий|ого|ому|им)\s+д(?:ень|ня|ню|нем)`;

const ALTERNATIVE = String.raw`\s*(?:або|чи|/)\s*`;

/** Inflected Ukrainian terms for workloads and engagement types. */
export const UKRAINIAN_EMPLOYMENT_PATTERNS: UkrainianEmploymentPattern[] = [
  {
    type: EmploymentType.FULL_TIME,
    pattern: new RegExp(
      String.raw`${LEFT_BOUNDARY}(?:${FULL}\s+${EMPLOYMENT}|${FULL_DAY}\s+${WORKING_DAY})${RIGHT_BOUNDARY}`,
      'iu',
    ),
  },
  {
    type: EmploymentType.PART_TIME,
    pattern: new RegExp(
      String.raw`${LEFT_BOUNDARY}(?:${PART}\s+${EMPLOYMENT}|${PART_DAY}\s+${WORKING_DAY})${RIGHT_BOUNDARY}`,
      'iu',
    ),
  },
  {
    type: EmploymentType.CONTRACT,
    pattern: new RegExp(
      String.raw`${LEFT_BOUNDARY}(?:контрактн(?:а|у|ої|ою|ій)\s+(?:робот(?:а|у|и|ою|і)|${EMPLOYMENT})|строков(?:ий|ого|ому|им)\s+трудов(?:ий|ого|ому|им)\s+договор(?:у|ом|і)?|строковий\s+трудовий\s+договір)${RIGHT_BOUNDARY}`,
      'iu',
    ),
  },
  {
    type: EmploymentType.INTERNSHIP,
    pattern: new RegExp(
      String.raw`${LEFT_BOUNDARY}стажуван(?:ня|ню|ні|ням|ь)${RIGHT_BOUNDARY}`,
      'iu',
    ),
  },
];

/** Coordinated workloads sharing a single employment or working-day noun. */
export const UKRAINIAN_SHARED_EMPLOYMENT_PATTERNS: RegExp[] = [
  // Full-time and part-time alternatives in either order.
  new RegExp(
    String.raw`${LEFT_BOUNDARY}(?:${FULL}${ALTERNATIVE}${PART}|${PART}${ALTERNATIVE}${FULL})\s+${EMPLOYMENT}${RIGHT_BOUNDARY}`,
    'iu',
  ),

  // Full and reduced working days in either order.
  new RegExp(
    String.raw`${LEFT_BOUNDARY}(?:${FULL_DAY}${ALTERNATIVE}${PART_DAY}|${PART_DAY}${ALTERNATIVE}${FULL_DAY})\s+${WORKING_DAY}${RIGHT_BOUNDARY}`,
    'iu',
  ),
];
