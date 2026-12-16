import { Injectable } from '@nestjs/common';
import { EnglishLevel } from '../../enums/job.enums.js';
import {
  ENGLISH_LEVEL_ORDER,
  extractEnglishLevels,
} from '../../normalizers/english.normalizer.js';
import { normalizeText } from '../../utils/normalize-text.js';

/** Language requirement scope for subsequent lines of a vacancy description. */
type Section = 'REQUIRED' | 'OPTIONAL' | 'OTHER';

/** Extract required language proficiency while separating preferences and exclusions. */
@Injectable()
export class EnglishExtractor {
  private readonly englishPattern = /\benglish\b|англійськ/iu;

  private readonly noEnglishPatterns = [
    /\benglish\s+(?:is\s+)?not\s+required\b/i,
    /\bno\s+english\s+(?:is\s+)?required\b/i,
    /\bno\s+english\s+required\b/i,
    /англійська\s+не\s+(?:потрібна|обов'язкова|вимагається)/iu,
    /без\s+знання\s+англійської/iu,
  ];

  private readonly optionalPattern =
    /\bnice[\s-]+to[\s-]+have\b|\bpreferred\b|\boptional\b|\b(?:a|an)\s+(?:plus|advantage|bonus)\b|\bdesirable\b|бажано|буде\s+(?:плюсом|перевагою)|необов'язково/iu;

  private readonly rangePattern =
    /\b(?:a1|a2|b1|b2|c1|c2)\s*(?:-|\/|or|to|або|до)\s*(?:a1|a2|b1|b2|c1|c2)\b/iu;

  /**
   * Return the required level, NONE for an explicit waiver or UNKNOWN for ambiguous
   * evidence.
   */
  extract(description: string): EnglishLevel {
    const text = normalizeText(description);

    if (!text) {
      return EnglishLevel.UNKNOWN;
    }

    const requiredLevels = new Set<EnglishLevel>();

    let currentSection: Section = 'REQUIRED';

    let noEnglishRequired = false;

    for (const line of text.split('\n')) {
      const section = this.detectSection(line);

      if (section !== undefined) {
        currentSection = section;
        continue;
      }

      if (currentSection !== 'REQUIRED') {
        continue;
      }

      const sentences = line.split(/[.!?;](?=\s|$)/u);

      for (const sentence of sentences) {
        if (!this.englishPattern.test(sentence)) {
          continue;
        }

        if (this.noEnglishPatterns.some((pattern) => pattern.test(sentence))) {
          noEnglishRequired = true;
          continue;
        }

        const requiredText = this.removeOptionalSuffix(sentence);

        if (!requiredText) {
          continue;
        }

        const level = this.extractRequiredLevel(requiredText);

        if (level !== EnglishLevel.UNKNOWN) {
          requiredLevels.add(level);
        }
      }
    }

    if (noEnglishRequired) {
      return requiredLevels.size === 0
        ? EnglishLevel.NONE
        : EnglishLevel.UNKNOWN;
    }

    if (requiredLevels.size !== 1) {
      return EnglishLevel.UNKNOWN;
    }

    return [...requiredLevels][0];
  }

  /** Remove a parenthesized label only when it repeats the same CEFR level. */
  private removeEquivalentLevelAnnotations(text: string): string {
    return text.replace(
      /\b(a1|a2|b1|b2|c1|c2)\s*\(([^()\n]+)\)/giu,
      (match: string, cefr: string, annotation: string) => {
        const label = normalizeText(annotation)
          .toLowerCase()
          .replace(/\b(upper|pre)[\s-]+intermediate\b/g, '$1-intermediate');

        if (
          !/^(?:beginner|elementary|pre-intermediate|intermediate|upper-intermediate|advanced|proficient)$/u.test(
            label,
          )
        ) {
          return match;
        }

        const cefrLevels = extractEnglishLevels(cefr);
        const annotationLevels = extractEnglishLevels(label);

        if (
          cefrLevels.length === 1 &&
          annotationLevels.length === 1 &&
          cefrLevels[0] === annotationLevels[0]
        ) {
          return cefr;
        }

        return match;
      },
    );
  }

  /** Keep the lower bound of a recognized range and reject unrelated multiple levels. */
  private extractRequiredLevel(text: string): EnglishLevel {
    const levels = extractEnglishLevels(text);

    if (levels.length === 0) {
      return EnglishLevel.UNKNOWN;
    }

    if (levels.length === 1) {
      return levels[0];
    }

    const rangeText = this.removeEquivalentLevelAnnotations(text);

    if (levels.length === 2 && this.rangePattern.test(rangeText)) {
      return levels.sort(
        (a, b) => ENGLISH_LEVEL_ORDER[a] - ENGLISH_LEVEL_ORDER[b],
      )[0];
    }

    return EnglishLevel.UNKNOWN;
  }

  /** Keep only clauses containing a required English reference. */
  private removeOptionalSuffix(text: string): string | undefined {
    if (!this.optionalPattern.test(text)) {
      return text;
    }

    const parts = text.split(/[,;()]/u);

    const requiredParts = parts.filter(
      (part) => !this.optionalPattern.test(part),
    );

    const requiredText = requiredParts.join(' ').trim();

    if (!this.englishPattern.test(requiredText)) {
      return undefined;
    }

    return requiredText;
  }

  /**
   * Map recognized English or Ukrainian headings to extraction rules for subsequent
   * lines.
   */
  private detectSection(line: string): Section | undefined {
    const heading = line
      .toLowerCase()
      .replace(/[:：]\s*$/, '')
      .trim();

    if (
      /^(?:requirements|technical requirements|required skills|must[\s-]+have|qualifications|what we expect|what we are looking for|what makes you (?:a (?:great|good)|the right) fit\??|вимоги|основні вимоги|необхідні навички)$/iu.test(
        heading,
      )
    ) {
      return 'REQUIRED';
    }

    if (
      /^(?:nice[\s-]+to[\s-]+have|preferred skills|preferred qualifications|optional skills|will be a plus|буде плюсом|буде перевагою|бажані навички|додаткові переваги)$/iu.test(
        heading,
      )
    ) {
      return 'OPTIONAL';
    }

    if (
      /^(?:about us|about the company|about our company|responsibilities|duties|benefits|what we offer|your day-to-day in this position|why work with us\??|про нас|про компанію|обов'язки|ми пропонуємо|умови роботи)$/iu.test(
        heading,
      )
    ) {
      return 'OTHER';
    }

    return undefined;
  }
}
