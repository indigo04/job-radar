import { Injectable } from '@nestjs/common';
import { EmploymentType } from '../../enums/job.enums.js';
import { normalizeText } from '../../utils/normalize-text.js';
import {
  shouldIgnoreEmploymentContext,
  isOtherEmploymentRestriction,
} from './employment-context.js';
import { extractEnglishEmploymentCandidates } from './employment-english.js';
import { extractUkrainianEmploymentCandidates } from './employment-ukrainian.js';

/** Section label used to distinguish offered terms from unrelated vacancy text. */
type DescriptionSection =
  | 'GENERAL'
  | 'REQUIREMENTS'
  | 'OFFER'
  | 'COMPANY'
  | 'OPTIONAL'
  | 'RESPONSIBILITIES';

/** Weekly time commitment independent of the form of engagement. */
type EmploymentWorkload = EmploymentType.FULL_TIME | EmploymentType.PART_TIME;

/**
 * Types observed together and whether the employer explicitly offers a workload
 * choice.
 */
type EmploymentEvidenceGroup = {
  readonly types: readonly EmploymentType[];
  readonly hasWorkloadAlternatives: boolean;
};

/** Distinguish resolved terms, alternatives, missing evidence and conflicts. */
export type EmploymentExtractionStatus =
  'RESOLVED' | 'NO_EVIDENCE' | 'ALTERNATIVES' | 'CONFLICT';

/**
 * Chosen employment type with workload options, contradictions and supporting text
 * groups.
 */
export interface EmploymentExtractionResult {
  readonly employmentType: EmploymentType;

  readonly status: EmploymentExtractionStatus;

  readonly hasExtractionConflict: boolean;

  readonly extractedWorkloads: readonly EmploymentWorkload[];

  readonly hasWorkloadAlternatives: boolean;

  readonly evidence: {
    readonly titleTypes: readonly EmploymentType[];

    readonly descriptionTypes: readonly EmploymentType[];

    readonly allTypes: readonly EmploymentType[];

    readonly titleGroups: readonly EmploymentEvidenceGroup[];

    readonly descriptionGroups: readonly EmploymentEvidenceGroup[];
  };
}

/**
 * Interpret engagement type and weekly commitment across English and Ukrainian
 * postings.
 */
@Injectable()
export class EmploymentTypeExtractor {
  /** Prefer title evidence and fall back to relevant description sections. */
  extract(title: string, description: string): EmploymentType {
    const titleTypes = this.extractContextualTypes(normalizeText(title));

    if (titleTypes.size > 0) {
      return this.resolveTypes(titleTypes);
    }

    const descriptionGroups = this.extractDescriptionEvidence(description);

    return this.resolveTypes(this.collectTypes(descriptionGroups));
  }

  /**
   * Preserve independent workload choices and distinguish them from incompatible
   * requirements.
   */
  extractDetailed(
    title: string,
    description: string,
  ): EmploymentExtractionResult {
    const titleGroups = this.extractContextualEvidence(normalizeText(title));

    const descriptionGroups = this.extractDescriptionEvidence(description);

    const groups = [...titleGroups, ...descriptionGroups];

    const titleTypes = this.collectTypes(titleGroups);

    const descriptionTypes = this.collectTypes(descriptionGroups);

    const allTypes = this.collectTypes(groups);

    const workloads = [...allTypes].filter(
      (type): type is EmploymentWorkload =>
        type === EmploymentType.FULL_TIME || type === EmploymentType.PART_TIME,
    );

    const explicitWorkloads = new Set<EmploymentWorkload>();

    for (const group of groups) {
      if (group.hasWorkloadAlternatives) {
        continue;
      }

      for (const type of group.types) {
        if (
          type === EmploymentType.FULL_TIME ||
          type === EmploymentType.PART_TIME
        ) {
          explicitWorkloads.add(type);
        }
      }
    }

    const hasExplicitAlternatives = groups.some(
      (group) => group.hasWorkloadAlternatives,
    );

    const hasWorkloadConflict =
      explicitWorkloads.size > 1 ||
      (workloads.length > 1 && !hasExplicitAlternatives);

    const hasSpecificTypeConflict =
      allTypes.has(EmploymentType.CONTRACT) &&
      allTypes.has(EmploymentType.INTERNSHIP);

    const hasExtractionConflict =
      hasWorkloadConflict || hasSpecificTypeConflict;

    const extractedWorkloads =
      explicitWorkloads.size > 0 ? [...explicitWorkloads] : workloads;

    const hasWorkloadAlternatives =
      extractedWorkloads.length === 2 &&
      explicitWorkloads.size === 0 &&
      hasExplicitAlternatives;

    const effectiveTypes = new Set(allTypes);

    effectiveTypes.delete(EmploymentType.FULL_TIME);

    effectiveTypes.delete(EmploymentType.PART_TIME);

    for (const workload of extractedWorkloads) {
      effectiveTypes.add(workload);
    }

    const employmentType = hasExtractionConflict
      ? EmploymentType.UNKNOWN
      : this.resolveTypes(effectiveTypes);

    let status: EmploymentExtractionStatus;

    if (hasExtractionConflict) {
      status = 'CONFLICT';
    } else if (employmentType !== EmploymentType.UNKNOWN) {
      status = 'RESOLVED';
    } else if (hasWorkloadAlternatives) {
      status = 'ALTERNATIVES';
    } else {
      status = 'NO_EVIDENCE';
    }

    return {
      employmentType,
      status,
      hasExtractionConflict,
      extractedWorkloads,
      hasWorkloadAlternatives,

      evidence: {
        titleTypes: [...titleTypes],
        descriptionTypes: [...descriptionTypes],
        allTypes: [...allTypes],
        titleGroups,
        descriptionGroups,
      },
    };
  }

  /** Collect employment signals from relevant sections of the vacancy description. */
  private extractDescriptionEvidence(
    description: string,
  ): EmploymentEvidenceGroup[] {
    const groups: EmploymentEvidenceGroup[] = [];

    let section: DescriptionSection = 'GENERAL';

    let offerHasOtherBenefits = false;

    const lines = normalizeText(description)
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    for (const [index, line] of lines.entries()) {
      const detectedSection = this.detectSection(line);

      if (detectedSection !== undefined) {
        section = detectedSection;

        offerHasOtherBenefits = false;

        // Inspect only the current offer section.
        if (section === 'OFFER') {
          for (
            let nextIndex = index + 1;
            nextIndex < lines.length;
            nextIndex++
          ) {
            const nextLine = lines[nextIndex];

            if (this.detectSection(nextLine) !== undefined) {
              break;
            }

            if (this.isOrdinaryEmploymentBenefit(nextLine)) {
              offerHasOtherBenefits = true;
              break;
            }
          }
        }

        continue;
      }

      if (
        section === 'COMPANY' ||
        section === 'OPTIONAL' ||
        section === 'RESPONSIBILITIES'
      ) {
        continue;
      }

      const sentences = this.splitSentences(line);

      for (const sentence of sentences) {
        if (
          section === 'REQUIREMENTS' &&
          !this.isExplicitEmploymentStatement(sentence)
        ) {
          continue;
        }

        if (
          section === 'OFFER' &&
          this.isInternshipBenefit(sentence, offerHasOtherBenefits)
        ) {
          continue;
        }

        groups.push(...this.extractContextualEvidence(sentence));
      }
    }

    return groups;
  }

  /** Identify benefits that mention employment without defining the advertised terms. */
  private isOrdinaryEmploymentBenefit(text: string): boolean {
    const value = normalizeText(text);

    return (
      /(?<!\p{L})(?:відпустк\p{L}*|лікарнян\p{L}*)(?!\p{L})/iu.test(value) ||
      /\b(?:paid\s+leave|paid\s+vacation|sick\s+leave|health\s+insurance)\b/iu.test(
        value,
      )
    );
  }

  /** Detect internships offered as a benefit of another position. */
  private isInternshipBenefit(
    text: string,
    hasOtherBenefits: boolean,
  ): boolean {
    const value = normalizeText(text)
      .replace(/^[-•*]\s*/u, '')
      .replace(/[.!?;]+$/u, '')
      .trim();

    const onboardingInternshipPattern =
      /^оплачуване\s+стажування\s*,\s*підтримк[ау]\s+на\s+вході\s*,\s*чітк[ау]\s+адаптаці[яю]$/iu;

    const trainingInternshipPattern =
      /^(?:оплачуване\s+)?навчання\s*(?:,|та|і|й)\s*стажування(?:\s*,\s*кар'єрне\s+зростання)?$/iu;

    const genericPaidInternshipPattern = /^оплачуване\s+стажування$/iu;

    return (
      onboardingInternshipPattern.test(value) ||
      trainingInternshipPattern.test(value) ||
      (hasOtherBenefits && genericPaidInternshipPattern.test(value))
    );
  }

  /** Detect a list of company-wide options that does not define this opening. */
  private isGeneralEmploymentCatalog(text: string): boolean {
    return /^(?:we\s+(?:offer|provide)|our\s+company\s+(?:offers|provides))\s+(?:a\s+)?(?:wide\s+)?(?:variety|range|selection)\s+of\s+(?:full|part)[\s-]+time\s+(?:jobs|positions|roles),\s*(?:training|educational)\s+program(?:s|mes?)\s*(?:,\s*)?(?:and|&)\s+internships[.!?]?$/iu.test(
      normalizeText(text),
    );
  }

  /** Recognize explicit commitment, B2B and alternative workload wording. */
  private extractAdditionalEmploymentCandidates(
    text: string,
  ): EmploymentType[] {
    const value = normalizeText(text)
      .replace(/^[-•*]\s*/, '')
      .replace(/[.!?;]+$/u, '')
      .trim();

    const candidates = new Set<EmploymentType>();

    const internRolePattern =
      /^(?:(?:we\s+are|we're)\s+(?:looking\s+for|hiring)\s+(?:an?\s+)?(?:motivated\s+|talented\s+)?\s*)?intern\s+(?:(?:full[\s-]?stack|front[\s-]?end|back[\s-]?end|software|web|mobile|qa|javascript|typescript)\s+)?(?:developer|engineer|tester)(?=$|\s*\(|\s+to\b)/iu;

    const fullTimeCommitmentPattern =
      /^full[\s-]+time\s+(?:exclusive\s+)?commitment(?:,\s+with\s+working\s+arrangements\b[^.!?;\n]*)?$/iu;

    const b2bCooperationPattern =
      /^(?:long[\s-]+term\s+)?b2b\s+cooperation(?:\s+with\s+a\s+competitive\s+compensation\s+package)?$/iu;

    const alternativeWorkloadPattern =
      /^(?:часткова\s+(?:або|чи)\s+повна|повна\s+(?:або|чи)\s+часткова)\s+зайнятість(?:,\s*гнучкий\s+графік(?:\s*-\s*обговорюємо\s+індивідуально)?)?$/iu;

    if (internRolePattern.test(value)) {
      candidates.add(EmploymentType.INTERNSHIP);
    }

    if (fullTimeCommitmentPattern.test(value)) {
      candidates.add(EmploymentType.FULL_TIME);
    }

    if (b2bCooperationPattern.test(value)) {
      candidates.add(EmploymentType.CONTRACT);
    }

    if (alternativeWorkloadPattern.test(value)) {
      candidates.add(EmploymentType.FULL_TIME);
      candidates.add(EmploymentType.PART_TIME);
    }

    return [...candidates];
  }

  /** Collapse contextual evidence into distinct classifications. */
  private extractContextualTypes(text: string): Set<EmploymentType> {
    return this.collectTypes(this.extractContextualEvidence(text));
  }

  /** Union all employment types across evidence groups. */
  private collectTypes(
    groups: readonly EmploymentEvidenceGroup[],
  ): Set<EmploymentType> {
    return new Set(groups.flatMap((group) => group.types));
  }

  /** Expand shared time suffixes only when the alternatives differ. */
  private normalizeAbbreviatedWorkloadAlternative(text: string): string {
    return text.replace(
      /\b(full|part)\s*(?:\||\/|\bor\b)\s*(full|part)[\s-]+time\b/giu,
      (match: string, left: string, right: string) => {
        const first = left.toLowerCase();
        const second = right.toLowerCase();

        if (first === second) {
          return match;
        }

        return `${first}-time or ${second}-time`;
      },
    );
  }

  /**
   * Group compatible signals by clause while rejecting unrelated employment
   * references.
   */
  private extractContextualEvidence(text: string): EmploymentEvidenceGroup[] {
    const groups: EmploymentEvidenceGroup[] = [];

    for (const rawClause of this.splitClauses(text)) {
      const clause = this.normalizeAbbreviatedWorkloadAlternative(rawClause);
      if (
        shouldIgnoreEmploymentContext(clause) ||
        isOtherEmploymentRestriction(clause) ||
        this.isGeneralEmploymentCatalog(clause)
      ) {
        continue;
      }

      const types = new Set<EmploymentType>([
        ...extractEnglishEmploymentCandidates(clause),

        ...extractUkrainianEmploymentCandidates(clause),

        ...this.extractAdditionalEmploymentCandidates(clause),
      ]);

      types.delete(EmploymentType.UNKNOWN);

      if (types.size === 0) {
        continue;
      }

      groups.push({
        types: [...types],

        hasWorkloadAlternatives: this.isExplicitWorkloadAlternative(
          clause,
          types,
        ),
      });
    }

    return groups;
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
        /(?:,\s*(?:but\b|але(?!\p{L}))\s*|\s+(?:but\b|але(?!\p{L}))\s+|\s+with\s+(?=(?:an?\s+)?(?:opportunity|possibility|chance|potential)\b)|\s+з\s+(?=можливістю))/iu,
      )
      .map((clause) => clause.trim())
      .filter(Boolean);
  }

  /** Identify direct terms that can be interpreted outside standard offer sections. */
  private isExplicitEmploymentStatement(text: string): boolean {
    return (
      /\b(?:employment|job)\s+type\s*:/iu.test(text) ||
      /\b(?:this\s+is|we\s+offer|we\s+provide)\b/iu.test(text) ||
      /(?:тип|формат)\s+зайнятості\s*:/iu.test(text) ||
      /пропонуємо|запрошуємо\s+на/iu.test(text)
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
      .replace(/:$/, '')
      .trim()
      .toLowerCase();

    switch (value) {
      case 'requirements':
      case 'technical requirements':
      case 'required skills':
      case 'qualifications':
      case 'what we expect':
      case 'what we are looking for':
      case 'вимоги':
      case 'основні вимоги':
      case 'необхідні навички':
      case 'що для нас важливо':
        return 'REQUIREMENTS';

      case 'what we offer':
      case 'we offer':
      case 'benefits':
      case 'employment conditions':
      case 'working conditions':
      case 'ми пропонуємо':
      case 'пропонуємо':
      case 'умови роботи':
      case 'умови працевлаштування':
      case 'що пропонуємо':
      case 'бенефіти':
      case 'бенефіти, за які нас люблять':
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
      case 'preferred qualifications':
      case 'optional skills':
      case 'will be a plus':
      case 'буде плюсом':
      case 'буде перевагою':
      case 'бажані навички':
        return 'OPTIONAL';

      case 'responsibilities':
      case 'duties':
      case 'your responsibilities':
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

  /** Check for an explicit choice between full-time and part-time employment. */
  private isExplicitWorkloadAlternative(
    text: string,
    types: ReadonlySet<EmploymentType>,
  ): boolean {
    if (
      !types.has(EmploymentType.FULL_TIME) ||
      !types.has(EmploymentType.PART_TIME)
    ) {
      return false;
    }

    const value = normalizeText(text);

    const englishAlternativePattern =
      /\b(?:full|part)[\s-]+time(?:\s+(?:employment|work|position|role))?\s*(?:\bor\b|\/|\|)\s*(?:full|part)[\s-]+time\b/iu;

    const ukrainianEmploymentAlternativePattern =
      /(?<!\p{L})(?:повна|неповна|часткова)(?:\s+зайнятість)?\s*(?:або|чи|\/)\s*(?:повна|неповна|часткова)\s+зайнятість(?!\p{L})/iu;

    const ukrainianWorkingDayAlternativePattern =
      /(?<!\p{L})(?:повний|неповний)(?:\s+робочий\s+день)?\s*(?:або|чи|\/)\s*(?:повний|неповний)\s+робочий\s+день(?!\p{L})/iu;

    return (
      englishAlternativePattern.test(value) ||
      ukrainianEmploymentAlternativePattern.test(value) ||
      ukrainianWorkingDayAlternativePattern.test(value)
    );
  }

  /**
   * Prefer a specific engagement where compatible and return UNKNOWN for conflicting
   * commitments.
   */
  private resolveTypes(types: Set<EmploymentType>): EmploymentType {
    if (types.size === 0) {
      return EmploymentType.UNKNOWN;
    }

    if (types.size === 1) {
      return [...types][0];
    }

    const hasContract = types.has(EmploymentType.CONTRACT);

    const hasInternship = types.has(EmploymentType.INTERNSHIP);

    if (hasContract && hasInternship) {
      return EmploymentType.UNKNOWN;
    }

    if (hasInternship) {
      return EmploymentType.INTERNSHIP;
    }

    if (hasContract) {
      return EmploymentType.CONTRACT;
    }

    // Multiple workloads remain ambiguous without a specific contract type.
    return EmploymentType.UNKNOWN;
  }
}
