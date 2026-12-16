import { WorkFormat } from '../../enums/job.enums.js';

/** Group workplace expressions by their canonical arrangement. */
interface WorkFormatPattern {
  type: WorkFormat;
  patterns: RegExp[];
}

/** English workplace labels and descriptions of current arrangements. */
export const ENGLISH_WORK_FORMAT_PATTERNS: WorkFormatPattern[] = [
  {
    type: WorkFormat.REMOTE,
    patterns: [
      /\b(?:fully|completely|entirely|100\s*%)\s+remote\b/iu,

      /\bremote[\s-]+only\b/iu,
      /\bonly\s+remote\b/iu,
      /\bremote[\s-]+first\b/iu,

      /\bremote\s+(?:work|working|positions?|roles?|jobs?|employment|opportunit(?:y|ies)|options?|format|setup|arrangements?)\b/iu,

      /\b(?:work|working)\s+remotely\b/iu,

      /\b(?:work|working)\s+from\s+home\b/iu,

      /\bhome[\s-]based\s+(?:work|positions?|roles?|jobs?)\b/iu,

      /\bwfh\b/iu,

      /^remote$/iu,

      /\b(?:work\s+format|work\s+mode|location|workplace|working\s+model)\s*:\s*remote\b/iu,
    ],
  },
  {
    type: WorkFormat.HYBRID,
    patterns: [
      /\bhybrid\s+(?:work|working|positions?|roles?|jobs?|employment|format|setup|schedule|arrangements?)\b/iu,

      /\bhybrid\s+(?:work|working)\s+model\b/iu,

      /^hybrid\s+model$/iu,

      /\bhybrid\s+model\s+(?:of\s+work|of\s+working)\b/iu,

      /\b(?:work\s+format|work\s+mode|working\s+model)\s*:\s*hybrid\s+model\b/iu,

      /\bhybrid[\s-]+remote\b/iu,

      /^hybrid$/iu,

      /\b(?:work\s+format|work\s+mode|location|workplace|working\s+model)\s*:\s*hybrid\b/iu,
    ],
  },
  {
    type: WorkFormat.OFFICE,
    patterns: [
      /\bon[\s-]?site\s+(?:work|working|positions?|roles?|jobs?|employment|format)\b/iu,

      /\boffice[\s-]based\b/iu,

      /\b(?:work|working)\s+(?:in|from|at)\s+(?:(?:the|an?|our)\s+)?office\b/iu,

      /\bin[\s-]office\s+(?:work|working|positions?|roles?|jobs?)\b/iu,

      /\boffice[\s-]+only\b/iu,
      /\bonly\s+(?:in\s+the\s+)?office\b/iu,

      /\bfully\s+on[\s-]?site\b/iu,

      /^(?:office|on[\s-]?site|in[\s-]office)$/iu,

      /\b(?:work\s+format|work\s+mode|location|workplace|working\s+model)\s*:\s*(?:office|on[\s-]?site|in[\s-]office)\b/iu,
    ],
  },
];

/** English schedules combining required office and remote days. */
export const ENGLISH_HYBRID_SCHEDULE_PATTERNS: RegExp[] = [
  /\b\d+\s+days?\s+(?:in|at|from)\s+(?:(?:the|our)\s+)?office\b[^.!?;\n]{0,80}\b\d+\s+days?\s+(?:remote(?:ly)?|(?:working\s+)?from\s+home)\b/iu,

  /\b\d+\s+days?\s+(?:remote(?:ly)?|(?:working\s+)?from\s+home)\b[^.!?;\n]{0,80}\b\d+\s+days?\s+(?:in|at|from)\s+(?:(?:the|our)\s+)?office\b/iu,

  /\b\d+\s+office\s+days?\b[^.!?;\n]{0,80}\b\d+\s+remote\s+days?\b/iu,

  /\b\d+\s+remote\s+days?\b[^.!?;\n]{0,80}\b\d+\s+office\s+days?\b/iu,

  /\b(?:split|divide)\s+(?:your\s+)?(?:working\s+)?time\s+between\s+(?:the\s+)?office\s+and\s+(?:home|remote\s+work)\b/iu,
];

const ENGLISH_FORMAT_TOKEN = String.raw`(?:remote|hybrid|office|on[\s-]?site)`;

const ENGLISH_ALTERNATIVE_SEPARATOR = String.raw`\s*(?:\bor\b|\/|\|)\s*`;

/** Match a sequence of English workplace choices as a single phrase. */
export const ENGLISH_WORK_FORMAT_ALTERNATIVE_PATTERN = new RegExp(
  `\\b${ENGLISH_FORMAT_TOKEN}(?:${ENGLISH_ALTERNATIVE_SEPARATOR}${ENGLISH_FORMAT_TOKEN})+\\b`,
  'giu',
);

/** Split matched choices without dividing multiword workplace labels. */
export const ENGLISH_WORK_FORMAT_ALTERNATIVE_SEPARATOR =
  /\s*(?:\bor\b|\/|\|)\s*/iu;
