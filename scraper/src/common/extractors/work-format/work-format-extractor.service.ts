import { Injectable } from '@nestjs/common';
import { hasExplicitHybridSchedule } from './work-format-hybrid-schedule.js';
import { WorkFormat } from '../../enums/job.enums.js';
import { normalizeText } from '../../utils/normalize-text.js';
import { extractAlternativeWorkFormats } from './work-format-alternatives.js';
import { shouldIgnoreWorkFormatContext } from './work-format-context.js';
import {
  OfficeAttendance,
  extractOfficeAttendance,
  removeOptionalOfficeAttendance,
} from './work-format-office-attendance.js';
import { extractEnglishWorkFormats } from './work-format-english.js';
import { normalizeExtendedWorkFormatChoice } from './work-format-extended-alternatives.js';
import { extractUkrainianWorkFormats } from './work-format-ukrainian.js';
import {
  isLimitedRemoteSchedule,
  normalizeCurrentWorkFormatFragment,
} from './work-format-arrangements.js';

/** Section label used to distinguish offered terms from unrelated vacancy text. */
type DescriptionSection =
  | 'GENERAL'
  | 'REQUIREMENTS'
  | 'OFFER'
  | 'COMPANY'
  | 'OPTIONAL'
  | 'RESPONSIBILITIES';

/** Arrangements, attendance constraints and alternative groups from a text fragment. */
type WorkFormatEvidence = {
  formats: Set<WorkFormat>;
  attendance: Set<OfficeAttendance>;
  hasLimitedRemoteSchedule: boolean;

  alternativeGroups: WorkFormat[][];
  hasStandaloneFormatEvidence: boolean;
};

/** Describe how completely the available signals identify a workplace arrangement. */
export type WorkFormatExtractionStatus =
  'RESOLVED' | 'NO_EVIDENCE' | 'PARTIAL_EVIDENCE' | 'CONFLICT';

/** Selected workplace format with attendance constraints and explicit alternatives. */
export interface WorkFormatExtractionResult {
  readonly format: WorkFormat;

  readonly status: WorkFormatExtractionStatus;

  readonly hasExtractionConflict: boolean;

  readonly hasMandatoryOfficeAttendance: boolean;

  readonly hasOptionalOfficeAttendance: boolean;

  readonly hasLimitedRemoteSchedule: boolean;

  readonly availableFormats: readonly WorkFormat[];

  readonly evidence: {
    readonly formats: readonly WorkFormat[];
    readonly attendance: readonly OfficeAttendance[];
    readonly alternativeGroups: readonly (readonly WorkFormat[])[];
  };
}

/**
 * Combine title and description evidence to distinguish hybrid work from genuine
 * choices.
 */
@Injectable()
export class WorkFormatExtractor {
  /** Return the single resolved workplace format for storage. */
  extract(title: string, description: string): WorkFormat {
    return this.extractDetailed(title, description).format;
  }

  /** Preserve conflicts and attendance constraints alongside all compatible options. */
  extractDetailed(
    title: string,
    description: string,
  ): WorkFormatExtractionResult {
    const titleEvidence = this.extractFromFragment(title);

    const descriptionEvidence = this.extractFromDescription(description);

    const formats = new Set([
      ...titleEvidence.formats,
      ...descriptionEvidence.formats,
    ]);

    const attendance = new Set([
      ...titleEvidence.attendance,
      ...descriptionEvidence.attendance,
    ]);

    const hasLimitedRemoteSchedule =
      titleEvidence.hasLimitedRemoteSchedule ||
      descriptionEvidence.hasLimitedRemoteSchedule;

    const alternativeGroups = [
      ...titleEvidence.alternativeGroups,
      ...descriptionEvidence.alternativeGroups,
    ];

    const hasStandaloneFormatEvidence =
      titleEvidence.hasStandaloneFormatEvidence ||
      descriptionEvidence.hasStandaloneFormatEvidence;

    formats.delete(WorkFormat.UNKNOWN);
    attendance.delete(OfficeAttendance.UNKNOWN);

    const hasMandatoryOfficeAttendance = attendance.has(
      OfficeAttendance.MANDATORY,
    );

    const hasOptionalOfficeAttendance = attendance.has(
      OfficeAttendance.OPTIONAL,
    );

    const resolvedFormat = this.resolveFormats(
      new Set(formats),
      new Set(attendance),
    );

    const hasLimitedFormatConflict =
      hasLimitedRemoteSchedule &&
      (resolvedFormat === WorkFormat.REMOTE ||
        resolvedFormat === WorkFormat.OFFICE);

    const format = hasLimitedFormatConflict
      ? WorkFormat.UNKNOWN
      : resolvedFormat;

    const hasAttendanceConflict =
      hasMandatoryOfficeAttendance && hasOptionalOfficeAttendance;

    const hasFormatConflict = format === WorkFormat.UNKNOWN && formats.size > 1;

    const hasExtractionConflict =
      hasAttendanceConflict || hasFormatConflict || hasLimitedFormatConflict;

    const availableFormats =
      !hasExtractionConflict &&
      !hasStandaloneFormatEvidence &&
      !hasMandatoryOfficeAttendance &&
      !hasOptionalOfficeAttendance &&
      !hasLimitedRemoteSchedule
        ? this.resolveAvailableFormats(alternativeGroups)
        : [];

    let status: WorkFormatExtractionStatus;

    if (hasExtractionConflict) {
      status = 'CONFLICT';
    } else if (format !== WorkFormat.UNKNOWN) {
      status = 'RESOLVED';
    } else if (
      formats.size > 0 ||
      attendance.size > 0 ||
      hasLimitedRemoteSchedule
    ) {
      status = 'PARTIAL_EVIDENCE';
    } else {
      status = 'NO_EVIDENCE';
    }

    return {
      format,
      status,

      hasExtractionConflict,
      hasMandatoryOfficeAttendance,
      hasOptionalOfficeAttendance,
      hasLimitedRemoteSchedule,

      availableFormats,

      evidence: {
        formats: [...formats],
        attendance: [...attendance],
        alternativeGroups,
      },
    };
  }

  /** Evaluate sections separately so requirements and benefits retain their context. */
  private extractFromDescription(description: string): WorkFormatEvidence {
    const formats = new Set<WorkFormat>();

    const attendance = new Set<OfficeAttendance>();

    let hasLimitedRemoteSchedule = false;

    const alternativeGroups: WorkFormat[][] = [];

    let hasStandaloneFormatEvidence = false;

    let section: DescriptionSection = 'GENERAL';

    const lines = normalizeText(description)
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    for (const line of lines) {
      const detectedSection = this.detectSection(line);

      if (detectedSection !== undefined) {
        section = detectedSection;
        continue;
      }

      if (
        section === 'COMPANY' ||
        section === 'OPTIONAL' ||
        section === 'RESPONSIBILITIES'
      ) {
        continue;
      }

      for (const sentence of this.splitSentences(line)) {
        if (
          section === 'REQUIREMENTS' &&
          !this.isExplicitWorkFormatStatement(sentence) &&
          extractOfficeAttendance(sentence) === OfficeAttendance.UNKNOWN
        ) {
          continue;
        }

        const evidence = this.extractFromFragment(sentence);

        hasLimitedRemoteSchedule ||= evidence.hasLimitedRemoteSchedule;

        alternativeGroups.push(...evidence.alternativeGroups);

        hasStandaloneFormatEvidence ||= evidence.hasStandaloneFormatEvidence;

        for (const format of evidence.formats) {
          formats.add(format);
        }

        for (const value of evidence.attendance) {
          attendance.add(value);
        }
      }
    }

    return {
      formats,
      attendance,
      hasLimitedRemoteSchedule,
      alternativeGroups,
      hasStandaloneFormatEvidence,
    };
  }

  /** Collect arrangement and attendance signals from the current offer. */
  private extractFromFragment(text: string): WorkFormatEvidence {
    const normalized = normalizeCurrentWorkFormatFragment(text);

    const formats = new Set<WorkFormat>();
    const attendance = new Set<OfficeAttendance>();

    const alternativeGroups: WorkFormat[][] = [];

    let hasStandaloneFormatEvidence = false;

    if (!normalized) {
      return {
        formats,
        attendance,
        hasLimitedRemoteSchedule: false,
        alternativeGroups,
        hasStandaloneFormatEvidence,
      };
    }

    if (isLimitedRemoteSchedule(normalized)) {
      return {
        formats,
        attendance,
        hasLimitedRemoteSchedule: true,
        alternativeGroups,
        hasStandaloneFormatEvidence,
      };
    }

    if (
      hasExplicitHybridSchedule(normalized) &&
      extractOfficeAttendance(normalized) === OfficeAttendance.UNKNOWN
    ) {
      formats.add(WorkFormat.HYBRID);

      return {
        formats,
        attendance,
        hasLimitedRemoteSchedule: false,
        alternativeGroups,
        hasStandaloneFormatEvidence: true,
      };
    }

    const clauses = this.splitClauses(normalized);

    for (const clause of clauses) {
      if (shouldIgnoreWorkFormatContext(clause)) {
        continue;
      }

      const officeAttendance = extractOfficeAttendance(clause);

      if (officeAttendance !== OfficeAttendance.UNKNOWN) {
        attendance.add(officeAttendance);
      }

      const formatText =
        officeAttendance === OfficeAttendance.OPTIONAL
          ? removeOptionalOfficeAttendance(clause)
          : clause;

      if (!formatText) {
        continue;
      }

      const alternativeText =
        this.normalizeExplicitOfficeRemoteChoice(formatText);

      let alternatives = extractAlternativeWorkFormats(alternativeText);

      if (alternatives.length < 2) {
        const extendedChoice =
          normalizeExtendedWorkFormatChoice(alternativeText);

        if (extendedChoice !== undefined) {
          alternatives = extractAlternativeWorkFormats(extendedChoice);
        }
      }

      if (alternatives.length >= 2) {
        alternativeGroups.push([...alternatives]);

        // Alternatives contain at least two distinct, known formats. Reuse the
        // same preference order as the final list of available formats.
        formats.add(this.resolveAvailableFormats([alternatives])[0]);
        continue;
      }

      const candidates = new Set([
        ...extractEnglishWorkFormats(formatText),
        ...extractUkrainianWorkFormats(formatText),
      ]);

      if (candidates.size > 0) {
        hasStandaloneFormatEvidence = true;
      }

      for (const candidate of candidates) {
        formats.add(candidate);
      }
    }

    return {
      formats,
      attendance,
      hasLimitedRemoteSchedule: false,
      alternativeGroups,
      hasStandaloneFormatEvidence,
    };
  }

  /** Rewrite an explicit office or remote choice into comparable labels. */
  private normalizeExplicitOfficeRemoteChoice(text: string): string {
    const hybridChoicePattern =
      /^(?:гібридний формат роботи|hybrid (?:work format|work(?:ing)? model|work))\s*\(\s*(?:(?:ремоут|remote|віддалено|дистанційно)\s*(?:або|or|\/)\s*(?:офіс|office)|(?:офіс|office)\s*(?:або|or|\/)\s*(?:ремоут|remote|віддалено|дистанційно))\s*\)$/iu;

    const officeOrRemotePattern =
      /^(?:work|working)\s+from\s+(?:(?:the|an?)\s+)?office\s+or\s+remotely$/iu;

    const remoteOrOfficePattern =
      /^(?:work|working)\s+remotely\s+or\s+from\s+(?:(?:the|an?)\s+)?office$/iu;

    const officeBenefitChoicePattern =
      /^(?:(?:modern|comfortable)\s+){0,2}office\s+or\s+remote\s+work$/iu;

    if (
      hybridChoicePattern.test(text) ||
      officeOrRemotePattern.test(text) ||
      remoteOrOfficePattern.test(text) ||
      officeBenefitChoicePattern.test(text)
    ) {
      return 'Remote or office';
    }

    return text;
  }

  /**
   * Intersect choice groups and order common options by remote, hybrid and office
   * preference.
   */
  private resolveAvailableFormats(
    groups: readonly (readonly WorkFormat[])[],
  ): WorkFormat[] {
    if (groups.length === 0) {
      return [];
    }

    const commonFormats = new Set(groups[0]);

    for (const group of groups.slice(1)) {
      for (const format of commonFormats) {
        if (!group.includes(format)) {
          commonFormats.delete(format);
        }
      }
    }

    return [WorkFormat.REMOTE, WorkFormat.HYBRID, WorkFormat.OFFICE].filter(
      (format) => commonFormats.has(format),
    );
  }

  /** Reconcile workplace signals with mandatory office attendance. */
  private resolveFormats(
    formats: Set<WorkFormat>,
    attendance: Set<OfficeAttendance>,
  ): WorkFormat {
    formats.delete(WorkFormat.UNKNOWN);

    const hasMandatoryAttendance = attendance.has(OfficeAttendance.MANDATORY);

    const hasOptionalAttendance = attendance.has(OfficeAttendance.OPTIONAL);

    if (formats.has(WorkFormat.REMOTE)) {
      if (hasMandatoryAttendance && hasOptionalAttendance) {
        return WorkFormat.UNKNOWN;
      }

      if (hasMandatoryAttendance) {
        formats.delete(WorkFormat.REMOTE);
        formats.delete(WorkFormat.OFFICE);
        formats.add(WorkFormat.HYBRID);
      }
    }

    if (formats.size !== 1) {
      return WorkFormat.UNKNOWN;
    }

    return [...formats][0];
  }

  /** Separate statements without losing context needed by the extractor. */
  private splitSentences(text: string): string[] {
    return text
      .split(/[.!?;](?=\s|$)/u)
      .map((sentence) => sentence.trim())
      .filter(Boolean);
  }

  /** Split statements into independently evaluated pieces of vacancy text. */
  private splitClauses(text: string): string[] {
    return text
      .split(
        /(?:,\s*|\s+)(?:but\b|але(?!\p{L})|а(?!\p{L}))\s+|\s+with\s+(?=(?:an?\s+)?(?:opportunity|possibility|option)\b)|\s+з\s+(?=можливістю)|,\s*(?=(?:experience|knowledge|досвід|знання)(?!\p{L}))/iu,
      )
      .map((clause) => clause.trim())
      .filter(Boolean);
  }

  /** Identify direct workplace terms even within less reliable sections. */
  private isExplicitWorkFormatStatement(text: string): boolean {
    return (
      /\b(?:work\s+format|work\s+mode|working\s+model|workplace)\s*:/iu.test(
        text,
      ) ||
      /\b(?:we\s+offer|this\s+is)\b/iu.test(text) ||
      /(?:формат|режим)\s+роботи\s*:/iu.test(text) ||
      /пропонуємо/iu.test(text)
    );
  }

  /**
   * Map recognized English or Ukrainian headings to extraction rules for subsequent
   * lines.
   */
  private detectSection(text: string): DescriptionSection | undefined {
    const value = text
      .trim()
      .replace(/^[-•*]\s*/, '')
      .replace(/[\s:：?\p{Extended_Pictographic}\uFE0F\u200D]+$/u, '')
      .trim()
      .toLowerCase();

    switch (value) {
      case 'requirements':
      case 'technical requirements':
      case 'required skills':
      case 'qualifications':
      case 'what we expect':
      case 'what we are looking for':
      case 'your skills':
      case 'вимоги':
      case 'основні вимоги':
      case 'необхідні навички':
        return 'REQUIREMENTS';

      case 'what we offer':
      case 'we offer':
      case 'benefits':
      case 'working conditions':
      case 'employment conditions':
      case 'ми пропонуємо':
      case 'пропонуємо':
      case 'умови роботи':
      case 'умови працевлаштування':
      case 'що отримаєш від нас':
      case 'що ми пропонуємо':
      case 'how we get things done':
      case 'how do we unwind':
      case 'what do we offer':
        return 'OFFER';

      case 'about us':
      case 'about the company':
      case 'our company':
      case 'про нас':
      case 'про компанію':
        return 'COMPANY';

      case 'nice to have':
      case 'nice-to-have':
      case 'preferred skills':
      case 'optional skills':
      case 'буде плюсом':
      case 'буде перевагою':
      case 'бажані навички':
        return 'OPTIONAL';

      case 'responsibilities':
      case 'your responsibilities':
      case 'duties':
      case "обов'язки":
      case "основні обов'язки":
      case 'завдання':
        return 'RESPONSIBILITIES';

      case 'about the role':
      case 'about the position':
      case 'job description':
      case 'про вакансію':
      case 'опис вакансії':
        return 'GENERAL';

      default:
        return undefined;
    }
  }
}
