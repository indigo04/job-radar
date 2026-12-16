import { normalizeText } from '../../utils/normalize-text.js';

import { shouldIgnoreWorkFormatContext } from './work-format-context.js';

const LIMITED_REMOTE_SCHEDULE_PATTERNS: readonly RegExp[] = [
  /^(?:(?:opportunity|option|possibility)\s+to\s+)?(?:work|working)\s+(?:remotely|from\s+home)\s+(?:for\s+)?(?:(?:only|up\s+to)\s+)?[1-4]\s+days?\s+per\s+week$/iu,

  /^(?:(?:opportunity|option|possibility)\s+to\s+)?(?:work|working)\s+(?:remotely|from\s+home)\s+(?:for\s+)?(?:(?:only|up\s+to)\s+)?(?:[1-9]\s+days?|a\s+few\s+days|a\s+couple\s+of\s+days)\s+per\s+month$/iu,
];

const CONDITIONAL_HYBRID_TAIL =
  /(?:^|,\s*(?:тому\s+)?|\s+)за\s+бажанням\s+(?:і\s+наявності\s+можливості\s+)?можна\s+розглянути\s+гібридний\s+формат(?:\s+роботи)?$/iu;

const FUTURE_HYBRID_TAIL =
  /,\s*після\s+випробувального\s+терміну\s*[-:]\s*гібридний(?:\s+формат(?:\s+роботи)?)?$/iu;

const FUTURE_HYBRID_TRANSITION_TAIL =
  /(?:^|\s+)з\s+можливістю\s+переходу\s+на\s+гібридний\s+формат(?:\s+роботи)?\s+після\s+випробувального\s+терміну$/iu;

/** Normalize a workplace phrase for comparison with anchored schedule patterns. */
function cleanFragment(text: string): string {
  return normalizeText(text)
    .replace(/^[-•*]\s*/u, '')
    .replace(/[.!?;]+$/u, '')
    .trim();
}

/** Detect limited home-working days that do not establish a fully remote arrangement. */
export function isLimitedRemoteSchedule(text: string): boolean {
  const normalized = cleanFragment(text);

  if (!normalized || shouldIgnoreWorkFormatContext(normalized)) {
    return false;
  }

  return LIMITED_REMOTE_SCHEDULE_PATTERNS.some((pattern) =>
    pattern.test(normalized),
  );
}

/** Isolate the currently offered arrangement from conditional or future options. */
export function normalizeCurrentWorkFormatFragment(text: string): string {
  return cleanFragment(text)
    .replace(CONDITIONAL_HYBRID_TAIL, '')
    .replace(FUTURE_HYBRID_TAIL, '')
    .replace(FUTURE_HYBRID_TRANSITION_TAIL, '')
    .replace(/[\s,;]+$/u, '')
    .trim();
}
