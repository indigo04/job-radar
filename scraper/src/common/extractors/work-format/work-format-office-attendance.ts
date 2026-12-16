import { normalizeText } from '../../utils/normalize-text.js';

import { shouldIgnoreWorkFormatContext } from './work-format-context.js';

/** Degree of obligation to attend an office. */
export enum OfficeAttendance {
  MANDATORY = 'MANDATORY',
  OPTIONAL = 'OPTIONAL',
  UNKNOWN = 'UNKNOWN',
}

const OPTIONAL_ATTENDANCE_PATTERNS: RegExp[] = [
  /\boptional\s+office\s+(?:visits?|attendance)\b/iu,

  /\boffice\s+(?:visits?|attendance)\s+(?:is|are)\s+optional\b/iu,

  /\boffice\s+(?:visits?|attendance)\s+(?:is|are)\s+not\s+(?:required|mandatory)\b/iu,

  /\boffice\s+(?:access|available)\s+(?:if\s+desired|on\s+request)\b/iu,

  /\b(?:work|working)\s+(?:in|from)\s+(?:the\s+)?office\s+(?:if\s+desired|if\s+you\s+prefer)\b/iu,

  /\b(?:you\s+can\s+)?visit\s+(?:the\s+)?office\s+if\s+desired\b/iu,

  /(?<!\p{L})необов'язков(?:е|і|им|ого)\s+відвідуван(?:ня|ь|ням)\s+офісу/iu,

  /відвідування\s+офісу\s+(?:за\s+бажанням|не\s+обов'язкове)/iu,

  /не\s+потрібно\s+(?:обов'язково\s+)?відвідувати\s+офіс/iu,

  /можна\s+відвідувати\s+офіс\s+за\s+бажанням/iu,

  /робота\s+в\s+офісі\s+за\s+бажанням/iu,

  /офіс\s+за\s+бажанням/iu,
];

const MANDATORY_ATTENDANCE_PATTERNS: RegExp[] = [
  /\b(?:mandatory|required)\s+(?:(?:weekly|monthly|daily)\s+)?office\s+(?:visits?|attendance)\b/iu,

  /\b(?:(?:weekly|monthly|daily)\s+)?office\s+(?:visits?|attendance)\s+(?:(?:is|are)\s+)?(?:required|mandatory)\b/iu,

  /\bmust\s+(?:visit|attend|come\s+to)\s+(?:the\s+)?office\b/iu,

  /\bmust\s+be\s+in\s+(?:the\s+)?office\b/iu,

  /\brequired\s+to\s+(?:visit|attend|come\s+to)\s+(?:the\s+)?office\b/iu,

  /(?<!\p{L})обов'язков(?:е|і|им|ого)\s+відвідуван(?:ня|ь|ням)\s+офісу/iu,

  /(?<!\p{L})(?:потрібно|необхідно)\s+відвідувати\s+офіс/iu,

  /(?<!\p{L})(?:потрібно|необхідно)\s+бути\s+(?:в|у)\s+офісі/iu,

  /(?<!\p{L})обов'язково\s+(?:відвідувати\s+офіс|бути\s+(?:в|у)\s+офісі)/iu,
];

/** Distinguish a required visit from an optional opportunity to attend. */
export function extractOfficeAttendance(text: string): OfficeAttendance {
  const normalized = normalizeText(text);

  if (!normalized || shouldIgnoreWorkFormatContext(normalized)) {
    return OfficeAttendance.UNKNOWN;
  }

  if (
    OPTIONAL_ATTENDANCE_PATTERNS.some((pattern) => pattern.test(normalized))
  ) {
    return OfficeAttendance.OPTIONAL;
  }

  if (
    MANDATORY_ATTENDANCE_PATTERNS.some((pattern) => pattern.test(normalized))
  ) {
    return OfficeAttendance.MANDATORY;
  }

  return OfficeAttendance.UNKNOWN;
}

/** Remove optional office wording before determining the primary workplace. */
export function removeOptionalOfficeAttendance(text: string): string {
  let normalized = normalizeText(text);

  for (const pattern of OPTIONAL_ATTENDANCE_PATTERNS) {
    normalized = normalized.replace(pattern, ' ');
  }

  return normalized
    .replace(
      /(?:\bwith\b|\bbut\b|(?<!\p{L})(?:з|із|зі|але)(?!\p{L}))\s*[,;.!]?\s*$/iu,
      '',
    )
    .replace(/[\s,;.!]+$/, '')
    .trim();
}
