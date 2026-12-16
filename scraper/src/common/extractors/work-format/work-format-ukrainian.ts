import { WorkFormat } from '../../enums/job.enums.js';

import { normalizeText } from '../../utils/normalize-text.js';

import { shouldIgnoreWorkFormatContext } from './work-format-context.js';

import {
  UKRAINIAN_WORK_FORMAT_PATTERNS,
  UKRAINIAN_HYBRID_SCHEDULE_PATTERNS,
  UKRAINIAN_WORK_FORMAT_ALTERNATIVE_PATTERN,
  UKRAINIAN_WORK_FORMAT_ALTERNATIVE_SEPARATOR,
} from './work-format-ukrainian.patterns.js';

/** Map a single workplace option to a known format or leave it unclassified. */
function normalizeFormatToken(token: string): WorkFormat | undefined {
  const value = normalizeText(token).toLowerCase();

  switch (value) {
    case 'віддалено':
    case 'дистанційно':
    case 'з дому':
    case 'із дому':
    case 'зі дому':
      return WorkFormat.REMOTE;

    case 'гібрид':
    case 'гібридно':
      return WorkFormat.HYBRID;

    case 'офіс':
    case 'в офісі':
    case 'у офісі':
      return WorkFormat.OFFICE;

    default:
      return undefined;
  }
}

/** Collect distinct Ukrainian workplace options after filtering irrelevant context. */
export function extractUkrainianWorkFormats(text: string): WorkFormat[] {
  const normalized = normalizeText(text);

  if (!normalized) {
    return [];
  }

  if (shouldIgnoreWorkFormatContext(normalized)) {
    return [];
  }

  const hasHybridSchedule = UKRAINIAN_HYBRID_SCHEDULE_PATTERNS.some((pattern) =>
    pattern.test(normalized),
  );

  if (hasHybridSchedule) {
    return [WorkFormat.HYBRID];
  }

  const formats = new Set<WorkFormat>();

  for (const match of normalized.matchAll(
    UKRAINIAN_WORK_FORMAT_ALTERNATIVE_PATTERN,
  )) {
    const tokens = match[0].split(UKRAINIAN_WORK_FORMAT_ALTERNATIVE_SEPARATOR);

    for (const token of tokens) {
      const format = normalizeFormatToken(token);

      if (format !== undefined) {
        formats.add(format);
      }
    }
  }

  for (const { type, patterns } of UKRAINIAN_WORK_FORMAT_PATTERNS) {
    if (patterns.some((pattern) => pattern.test(normalized))) {
      formats.add(type);
    }
  }

  return [...formats];
}
