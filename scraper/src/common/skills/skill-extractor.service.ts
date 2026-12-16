import { Injectable } from '@nestjs/common';
import { normalizeSkillText } from './skill-text.normalizer.js';
import { collectSkillCandidates } from './skill-candidate-collector.js';
import { resolveSkillOverlaps } from './skill-overlap-resolver.js';

/** Identify canonical technologies without matching across unrelated lines. */
@Injectable()
export class SkillExtractor {
  /** Return sorted unique skill names across all supplied text fields. */
  extract(...texts: string[]): string[] {
    const skills = new Set<string>();

    for (const text of texts) {
      const lines = text.split(/\r\n|[\n\r\v\f\u0085\u2028\u2029]/u);

      for (const line of lines) {
        this.extractFromLine(line, skills);
      }
    }

    return Array.from(skills).sort();
  }

  /** Normalize one line and add only the candidates that survive overlap resolution. */
  private extractFromLine(line: string, skills: Set<string>): void {
    const normalizedText = normalizeSkillText(line);

    if (!normalizedText) {
      return;
    }

    const candidates = collectSkillCandidates(normalizedText);

    const resolvedCandidates = resolveSkillOverlaps(candidates);

    for (const candidate of resolvedCandidates) {
      skills.add(candidate.name);
    }
  }
}
