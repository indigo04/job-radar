import { WorkFormat } from '../../enums/job.enums.js';

import { normalizeText } from '../../utils/normalize-text.js';

import {
  ENGLISH_WORK_FORMAT_PATTERNS,
  ENGLISH_HYBRID_SCHEDULE_PATTERNS,
  ENGLISH_WORK_FORMAT_ALTERNATIVE_PATTERN,
  ENGLISH_WORK_FORMAT_ALTERNATIVE_SEPARATOR,
} from './work-format-english.patterns.js';

import { shouldIgnoreWorkFormatContext } from './work-format-context.js';

const EXPLICIT_REMOTE_STATEMENT_PATTERNS: readonly RegExp[] = [
  /^(?:flexibility:\s*)?(?:work|working)\s+100\s*%\s+remotely(?:\s+with\s+flexible\s+hours(?:\s+that\s+support\b[^.!?;\n]*)?)?$/iu,

  /^remote,\s*(?:full|part)[\s-]+time$/iu,

  /^remote,\s*with\s+working\s+hours\s+overlapping\s+[\p{L}\p{N}][\p{L}\p{N} \t+:/()-]*$/iu,

  /^remote\s+(?:з|із|зі)\s+гнучким\s+початком\s+робочого\s+дня$/iu,
];

const REMOTE_STATEMENT_RESTRICTION_PATTERN =
  /\b(?:not|never|unless|except|after|until|during|subject\s+to|only\s+if)\b|(?<!\p{L})(?:після|лише\s+якщо|тільки\s+якщо|не|крім)(?!\p{L})/iu;

/** Map a single workplace option to a known format or leave it unclassified. */
function normalizeFormatToken(token: string): WorkFormat | undefined {
  const value = token.toLowerCase();

  switch (value) {
    case 'remote':
      return WorkFormat.REMOTE;

    case 'hybrid':
      return WorkFormat.HYBRID;

    case 'office':
    case 'on-site':
    case 'on site':
    case 'onsite':
      return WorkFormat.OFFICE;

    default:
      return undefined;
  }
}

/**
 * Collect English workplace options after checking hybrid schedules and exclusion
 * contexts.
 */
export function extractEnglishWorkFormats(text: string): WorkFormat[] {
  const normalized = normalizeText(text);

  if (!normalized) {
    return [];
  }

  if (shouldIgnoreWorkFormatContext(normalized)) {
    return [];
  }

  const hasHybridSchedule = ENGLISH_HYBRID_SCHEDULE_PATTERNS.some((pattern) =>
    pattern.test(normalized),
  );

  if (hasHybridSchedule) {
    return [WorkFormat.HYBRID];
  }

  const formats = new Set<WorkFormat>();

  const hasExplicitRemoteStatement =
    !REMOTE_STATEMENT_RESTRICTION_PATTERN.test(normalized) &&
    EXPLICIT_REMOTE_STATEMENT_PATTERNS.some((pattern) =>
      pattern.test(normalized),
    );

  if (hasExplicitRemoteStatement) {
    formats.add(WorkFormat.REMOTE);
  }

  for (const match of normalized.matchAll(
    ENGLISH_WORK_FORMAT_ALTERNATIVE_PATTERN,
  )) {
    const tokens = match[0].split(ENGLISH_WORK_FORMAT_ALTERNATIVE_SEPARATOR);

    for (const token of tokens) {
      const format = normalizeFormatToken(token);

      if (format !== undefined) {
        formats.add(format);
      }
    }
  }

  for (const { type, patterns } of ENGLISH_WORK_FORMAT_PATTERNS) {
    if (patterns.some((pattern) => pattern.test(normalized))) {
      formats.add(type);
    }
  }

  return [...formats];
}
