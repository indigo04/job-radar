import { Injectable } from '@nestjs/common';
import { Seniority } from '../../enums/job.enums.js';

import { extractSeniorityMatches } from '../../normalizers/seniority.normalizer.js';
import { normalizeText } from '../../utils/normalize-text.js';

import { isCompanyExperienceContext } from './experience-context.js';

import {
  extractEnglishExperienceCandidates,
  hasEnglishNoExperienceRequirement,
} from './experience-english.js';

import {
  extractUkrainianExperienceCandidates,
  hasUkrainianNoExperienceRequirement,
} from './experience-ukrainian.js';

/** Reconcile candidate requirements across sentences and seniority-specific sections. */
@Injectable()
export class ExperienceExtractor {
  private readonly optionalPatterns = [
    /\bnice[\s-]+to[\s-]+have\b/i,
    /\bpreferred\b/i,
    /\boptional\b/i,
    /\b(?:a|an)\s+(?:plus|advantage|bonus)\b/i,
    /\bdesirable\b/i,
    /буде\s+перевагою/iu,
    /буде\s+плюсом/iu,
    /бажано/iu,
    /необов'язково/iu,
  ];

  private readonly companyContextPatterns = [
    /\b(?:our|the)\s+company\b/i,
    /\bour\s+team\b/i,
    /\bwe\s+have\b/i,
    /\bwe\s+bring\b/i,
    /\bcombined\s+experience\b/i,
    /наша\s+компанія/iu,
    /наша\s+команда/iu,
    /ми\s+маємо/iu,
  ];

  /**
   * Return required years, preserving zero and taking the least demanding complete
   * seniority alternative.
   */
  extract(description: string): number | undefined {
    const text = normalizeText(description);

    if (!text) {
      return undefined;
    }

    const lines = text
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    const candidates: number[] = [];

    const commonCandidates: number[] = [];

    const seniorityGroups = new Map<Seniority, number[]>();

    let activeSeniorityGroup: number[] | undefined;

    let isRequiredSection = false;
    let isOptionalSection = false;
    let isCompanySection = false;

    let noExperienceRequired = false;

    for (const line of lines) {
      const section = this.detectSection(line);

      if (section !== undefined) {
        isRequiredSection = section === 'REQUIRED';
        isOptionalSection = section === 'OPTIONAL';
        isCompanySection = section === 'COMPANY';

        activeSeniorityGroup = undefined;

        continue;
      }

      if (isOptionalSection || isCompanySection) {
        continue;
      }

      if (isRequiredSection) {
        const seniority = this.detectSeniorityHeading(line);

        if (seniority !== undefined) {
          let group = seniorityGroups.get(seniority);

          if (group === undefined) {
            group = [];

            seniorityGroups.set(seniority, group);
          }

          activeSeniorityGroup = group;

          continue;
        }
      }

      const sentences = this.splitSentences(line);

      for (const sentence of sentences) {
        if (this.shouldSkip(sentence)) {
          continue;
        }

        if (this.hasNoExperienceRequirement(sentence)) {
          noExperienceRequired = true;
        }

        const sentenceCandidates = [
          ...extractEnglishExperienceCandidates(sentence),

          ...extractUkrainianExperienceCandidates(sentence),
        ];

        candidates.push(...sentenceCandidates);

        if (activeSeniorityGroup !== undefined) {
          activeSeniorityGroup.push(...sentenceCandidates);
        } else {
          commonCandidates.push(...sentenceCandidates);
        }
      }
    }

    // Preserve existing no-experience policy.
    if (noExperienceRequired) {
      return candidates.length === 0 ? 0 : undefined;
    }

    if (candidates.length === 0) {
      return undefined;
    }

    const groups = [...seniorityGroups.values()];

    // Resolve alternative seniority requirements
    // only when every detected group has evidence.
    if (groups.length >= 2 && groups.every((group) => group.length > 0)) {
      const seniorityMinimums = groups.map((group) => Math.max(...group));

      const alternativeMinimum = Math.min(...seniorityMinimums);

      return Math.max(alternativeMinimum, ...commonCandidates);
    }

    // Default policy for ordinary vacancies
    // or incomplete seniority-specific evidence.
    return Math.max(...candidates);
  }

  /** Recognize a standalone seniority label that starts a group of requirements. */
  private detectSeniorityHeading(line: string): Seniority | undefined {
    const heading = normalizeText(line.replace(/[:：]\s*$/u, ''));

    if (!heading) {
      return undefined;
    }

    const matches = extractSeniorityMatches(heading);

    if (matches.length !== 1) {
      return undefined;
    }

    const [match] = matches;

    if (match.start !== 0 || match.end !== heading.length) {
      return undefined;
    }

    return match.level;
  }

  /** Separate statements without losing context needed by the extractor. */
  private splitSentences(text: string): string[] {
    const sentences = text
      .split(/(?<=[.!?;])\s+/u)
      .map((sentence) => sentence.trim())
      .filter(Boolean);

    const result: string[] = [];

    for (let index = 0; index < sentences.length; index++) {
      const current = sentences[index];
      const next = sentences[index + 1];

      if (
        next !== undefined &&
        current.endsWith('?') &&
        hasEnglishNoExperienceRequirement(`${current} ${next}`)
      ) {
        result.push(`${current} ${next}`);

        index++;

        continue;
      }

      result.push(current);
    }

    return result;
  }

  /** Check both supported languages for an explicit zero-experience requirement. */
  private hasNoExperienceRequirement(text: string): boolean {
    return (
      hasEnglishNoExperienceRequirement(text) ||
      hasUkrainianNoExperienceRequirement(text)
    );
  }

  /** Exclude optional requirements and descriptions of company tenure. */
  private shouldSkip(text: string): boolean {
    return (
      this.optionalPatterns.some((pattern) => pattern.test(text)) ||
      this.companyContextPatterns.some((pattern) => pattern.test(text)) ||
      isCompanyExperienceContext(text)
    );
  }

  /**
   * Map recognized English or Ukrainian headings to extraction rules for subsequent
   * lines.
   */
  private detectSection(
    line: string,
  ): 'REQUIRED' | 'OPTIONAL' | 'COMPANY' | 'OTHER' | undefined {
    const heading = line
      .toLowerCase()
      .replace(/[:：]\s*$/, '')
      .trim();

    if (
      /^(?:requirements|technical requirements|required skills|must[\s-]+have|qualifications|work experience|what we expect|what we are looking for|вимоги|основні вимоги|необхідні навички|досвід роботи)$/iu.test(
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
      /^(?:about us|about the company|about our company|про нас|про компанію)$/iu.test(
        heading,
      )
    ) {
      return 'COMPANY';
    }

    if (
      /^(?:responsibilities|duties|benefits|what we offer|about the role|обов'язки|ми пропонуємо|умови роботи)$/iu.test(
        heading,
      )
    ) {
      return 'OTHER';
    }

    return undefined;
  }
}
