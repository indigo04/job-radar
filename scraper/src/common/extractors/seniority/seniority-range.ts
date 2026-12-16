import { Seniority } from '../../enums/job.enums.js';
import {
  extractSeniorityMatches,
  SENIORITY_ORDER,
  type SeniorityMatch,
} from '../../normalizers/seniority.normalizer.js';
import { normalizeText } from '../../utils/normalize-text.js';

/** Span in normalized text and every career level between its endpoints. */
export interface SeniorityRange {
  readonly start: number;
  readonly end: number;
  readonly levels: readonly Seniority[];
}

const RANGE_SEPARATOR_PATTERN =
  /^[ \t]*\+?[ \t]*(?:-|to|до)[ \t]*(?:(?:low|lower|high|upper)[ -]+)?$/iu;

/** Expand adjacent level matches connected by an explicit range separator. */
function collectRanges(
  text: string,
  matches: readonly SeniorityMatch[],
): SeniorityRange[] {
  const ranges: SeniorityRange[] = [];

  for (let i = 0; i < matches.length - 1; i++) {
    const current = matches[i];
    const next = matches[i + 1];

    const separator = text.slice(current.end, next.start);

    if (!RANGE_SEPARATOR_PATTERN.test(separator)) {
      continue;
    }

    const currentRank = SENIORITY_ORDER.indexOf(current.level);

    const nextRank = SENIORITY_ORDER.indexOf(next.level);

    // Both matches come from the ranked levels in SENIORITY_PATTERNS.
    const minRank = Math.min(currentRank, nextRank);

    const maxRank = Math.max(currentRank, nextRank);

    ranges.push({
      start: current.start,
      end: next.end,
      levels: SENIORITY_ORDER.slice(minRank, maxRank + 1),
    });
  }

  return ranges;
}

/** Locate inclusive ranges and their offsets in normalized text. */
export function findSeniorityRanges(text: string): SeniorityRange[] {
  const value = normalizeText(text);
  const matches = extractSeniorityMatches(value);

  return collectRanges(value, matches);
}

/** Combine standalone levels and expanded ranges in ascending order. */
export function extractSeniorityRangeLevels(text: string): Seniority[] {
  const value = normalizeText(text);

  const matches = extractSeniorityMatches(value);

  const levels = new Set<Seniority>(matches.map((match) => match.level));

  const ranges = collectRanges(value, matches);

  for (const range of ranges) {
    for (const level of range.levels) {
      levels.add(level);
    }
  }

  return SENIORITY_ORDER.filter((level) => levels.has(level));
}
