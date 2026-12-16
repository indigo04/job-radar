import type { SkillCandidate } from './skill-candidate.js';
import {
  SKILLS_DICTIONARY,
  type SkillDefinition,
} from './skills.dictionary.js';
import { isValidSkillContext } from './skill-context.js';
import { findMalformedCompoundRanges } from './compound-alias-boundary.js';

/** Collect valid dictionary matches with offsets before resolving overlaps. */
export function collectSkillCandidates(
  text: string,
  dictionary: readonly SkillDefinition[] = SKILLS_DICTIONARY,
): SkillCandidate[] {
  const candidates: SkillCandidate[] = [];

  if (!text.trim()) {
    return candidates;
  }

  const malformedRanges = findMalformedCompoundRanges(text);

  for (const skill of dictionary) {
    const flags = skill.pattern.global
      ? skill.pattern.flags
      : `${skill.pattern.flags}g`;

    const pattern = new RegExp(skill.pattern.source, flags);

    for (const result of text.matchAll(pattern)) {
      const match = result[0];
      const start = result.index;

      if (!match || start === undefined) {
        continue;
      }

      const end = start + match.length;

      const overlapsMalformedCompound = malformedRanges.some(
        (range) => start < range.end && range.start < end,
      );

      if (overlapsMalformedCompound) {
        continue;
      }

      if (!isValidSkillContext(skill.name, match, start, text)) {
        continue;
      }

      candidates.push({
        name: skill.name,
        match,
        start,
        end,
        priority: skill.priority ?? 0,
      });
    }
  }

  return candidates;
}
