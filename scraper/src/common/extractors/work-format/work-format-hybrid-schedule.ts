import { normalizeText } from '../../utils/normalize-text.js';

import { shouldIgnoreWorkFormatContext } from './work-format-context.js';

const RESTRICTED_CONTEXT =
  /\b(?:not|never|unless|except|after|until|only|experience|previous|prior|or)\b|(?<!\p{L})(?:не|після|лише|тільки|крім|досвід|або|чи)(?!\p{L})/iu;

const OTHER_FORMAT_CONTEXT =
  /\b(?:remote|remotely|hybrid|office|on[\s-]?site)\b|(?<!\p{L})(?:віддален\p{L}*|дистанційн\p{L}*|гібрид\p{L}*|офіс\p{L}*|ремоут)(?!\p{L})/iu;

const COUNT = String.raw`[1-7]`;

const UKRAINIAN_DAYS = String.raw`${COUNT}\s+д(?:ень|ні|нів)`;

const UKRAINIAN_OFFICE_DAYS = String.raw`${UKRAINIAN_DAYS}\s+(?:в|у)\s+офісі`;

const UKRAINIAN_REMOTE_DAYS = String.raw`${UKRAINIAN_DAYS}\s+(?:віддалено|дистанційно|(?:з|із|зі)\s+дому)`;

const ENGLISH_DAYS = String.raw`${COUNT}\s+days?`;

const ENGLISH_OFFICE_DAYS = String.raw`${ENGLISH_DAYS}\s+(?:in|at|from)\s+(?:(?:the|our)\s+)?office`;

const ENGLISH_REMOTE_DAYS = String.raw`${ENGLISH_DAYS}\s+(?:remote(?:ly)?|(?:working\s+)?from\s+home)`;

const UKRAINIAN_SEPARATOR = String.raw`\s*(?:[,/+]|(?<!\p{L})(?:і|й|та)(?!\p{L}))\s*`;

const ENGLISH_SEPARATOR = String.raw`\s*(?:[,/+]|\band\b)\s*`;

const PAIRED_SCHEDULE_PATTERNS: readonly RegExp[] = [
  new RegExp(
    `^${UKRAINIAN_OFFICE_DAYS}${UKRAINIAN_SEPARATOR}${UKRAINIAN_REMOTE_DAYS}$`,
    'iu',
  ),

  new RegExp(
    `^${UKRAINIAN_REMOTE_DAYS}${UKRAINIAN_SEPARATOR}${UKRAINIAN_OFFICE_DAYS}$`,
    'iu',
  ),

  new RegExp(
    `^${ENGLISH_OFFICE_DAYS}${ENGLISH_SEPARATOR}${ENGLISH_REMOTE_DAYS}$`,
    'iu',
  ),

  new RegExp(
    `^${ENGLISH_REMOTE_DAYS}${ENGLISH_SEPARATOR}${ENGLISH_OFFICE_DAYS}$`,
    'iu',
  ),
];

const SHORTHAND_HYBRID_SCHEDULE =
  /(?:^|,\s*)гібридний\s+формат(?:\s+роботи)?\s*\(\s*(?:[1-7]\s+офіс\s*\/\s*[1-7]\s+(?:віддалено|дистанційно)|[1-7]\s+(?:віддалено|дистанційно)\s*\/\s*[1-7]\s+офіс)\s*\)$/iu;

const EXPLICIT_PARTIAL_REMOTE_HYBRID =
  /^гібридний\s+формат(?:\s+роботи)?\s*[:-]\s*офіс(?!\p{L})[^.!?;\n]{0,160}\s+з\s+можливістю\s+часткової\s+(?:віддаленої|дистанційної)\s+роботи$/iu;

/** Detect schedules that combine mandatory office time with home working. */
export function hasExplicitHybridSchedule(text: string): boolean {
  const normalized = normalizeText(text)
    .replace(/^[-•*]\s*/u, '')
    .replace(/[.!?;]+$/u, '')
    .trim();

  if (
    !normalized ||
    shouldIgnoreWorkFormatContext(normalized) ||
    RESTRICTED_CONTEXT.test(normalized)
  ) {
    return false;
  }

  if (PAIRED_SCHEDULE_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return true;
  }

  const shorthand = normalized.match(SHORTHAND_HYBRID_SCHEDULE);

  if (shorthand !== null && shorthand.index !== undefined) {
    const prefix = normalized.slice(0, shorthand.index);

    // Do not hide separate work format evidence
    // appearing before the schedule.
    if (!OTHER_FORMAT_CONTEXT.test(prefix)) {
      return true;
    }
  }

  return EXPLICIT_PARTIAL_REMOTE_HYBRID.test(normalized);
}
