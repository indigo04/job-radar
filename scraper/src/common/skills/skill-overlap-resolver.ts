import type { SkillCandidate } from './skill-candidate.js';

/** Break otherwise equal matches in deterministic lexical order. */
function compareNames(first: string, second: string): number {
  if (first === second) {
    return 0;
  }

  return first < second ? -1 : 1;
}

/** Prefer higher priority, then longer spans, earlier positions and lexical order. */
function compareCandidates(
  first: SkillCandidate,
  second: SkillCandidate,
): number {
  const priorityDifference = second.priority - first.priority;

  if (priorityDifference !== 0) {
    return priorityDifference;
  }

  const firstLength = first.end - first.start;
  const secondLength = second.end - second.start;

  const lengthDifference = secondLength - firstLength;

  if (lengthDifference !== 0) {
    return lengthDifference;
  }

  const startDifference = first.start - second.start;

  if (startDifference !== 0) {
    return startDifference;
  }

  return compareNames(first.name, second.name);
}

/** Check whether two half-open candidate spans share a character. */
export function hasSkillOverlap(
  first: SkillCandidate,
  second: SkillCandidate,
): boolean {
  return first.start < second.end && second.start < first.end;
}

/** Greedily retain the strongest nonoverlapping matches and restore text order. */
export function resolveSkillOverlaps(
  candidates: readonly SkillCandidate[],
): SkillCandidate[] {
  const sortedCandidates = [...candidates].sort(compareCandidates);

  const accepted: SkillCandidate[] = [];

  for (const candidate of sortedCandidates) {
    const hasOverlap = accepted.some((existing) =>
      hasSkillOverlap(existing, candidate),
    );

    if (hasOverlap) {
      continue;
    }

    accepted.push(candidate);
  }

  return accepted.sort((first, second) => first.start - second.start);
}
