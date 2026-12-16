import { Injectable } from '@nestjs/common';
import { DJINNI_CATEGORY_MAP } from './djinni-category.map.js';
import { SkillExtractor } from '../../common/skills/skill-extractor.service.js';
import { SeniorityExtractor } from '../../common/extractors/seniority/seniority-extractor.service.js';
import { normalizeCategoryFromTitle } from '../../common/normalizers/category.normalizer.js';
import {
  JobSource,
  JobCategory,
  WorkFormat,
  EmploymentType,
  EnglishLevel,
  Currency,
} from '../../common/enums/job.enums.js';
import { ExperienceExtractor } from '../../common/extractors/experience/experience-extractor.service.js';
import {
  normalizedJobSchema,
  type NormalizedJob,
} from '../../common/schemas/normalized-job.schema.js';
import { EnglishExtractor } from '../../common/extractors/english/english-extractor.service.js';
import { normalizeEnglishLevel } from '../../common/normalizers/english.normalizer.js';
import { normalizeText } from '../../common/utils/normalize-text.js';
import type { DjinniRawJob } from './djinni.schema.js';
import { EmploymentTypeExtractor } from '../../common/extractors/employment/employment-type-extractor.service.js';
import { WorkFormatExtractor } from '../../common/extractors/work-format/work-format-extractor.service.js';
import { resolveExperience } from '../../common/resolvers/metadata/experience.resolver.js';
import { resolveEnglishLevel } from '../../common/resolvers/metadata/english.resolver.js';
import { resolveWorkFormat } from '../../common/resolvers/metadata/work-format.resolver.js';
import { resolveEmploymentType } from '../../common/resolvers/metadata/employment.resolver.js';
import { normalizeCategoryFromDescription } from '../../common/normalizers/category-description.normalizer.js';
import { resolveCategory } from '../../common/resolvers/metadata/category.resolver.js';

/** Combine structured JobPosting fields with vacancy text and card metadata. */
@Injectable()
export class DjinniNormalizer {
  constructor(
    private readonly skillExtractor: SkillExtractor,
    private readonly experienceExtractor: ExperienceExtractor,
    private readonly seniorityExtractor: SeniorityExtractor,
    private readonly englishExtractor: EnglishExtractor,
    private readonly employmentTypeExtractor: EmploymentTypeExtractor,
    private readonly workFormatExtractor: WorkFormatExtractor,
  ) {}

  /**
   * Convert experience to years and retain salary bounds only for recognized monthly
   * currencies.
   */
  normalize(job: DjinniRawJob): NormalizedJob {
    const currency = this.normalizeCurrency(job.baseSalary?.currency);

    const hasMonthlySalary =
      currency !== undefined &&
      job.baseSalary?.value.unitText?.toUpperCase() === 'MONTH';

    return normalizedJobSchema.parse({
      source: JobSource.DJINNI,
      externalId: String(job.identifier),

      title: job.title,
      company: job.hiringOrganization.name,
      description: job.description,
      url: job.url,

      category: this.normalizeCategory(job),
      seniority: this.seniorityExtractor.extract(job.title, job.description),
      workFormat: this.normalizeWorkFormat(job),
      employmentType: this.normalizeEmploymentType(job),
      englishLevel: this.normalizeEnglishLevel(job),

      location: job.location,

      experienceYears: this.normalizeExperience(job),

      salaryMin: hasMonthlySalary ? job.baseSalary?.value.minValue : undefined,

      salaryMax: hasMonthlySalary ? job.baseSalary?.value.maxValue : undefined,

      currency: hasMonthlySalary ? currency : undefined,

      skills: this.skillExtractor.extract(job.title, job.description),
    });
  }

  /** Reconcile the available experience evidence in years, preserving an explicit zero. */
  private normalizeExperience(job: DjinniRawJob): number | undefined {
    const months = job.experienceRequirements?.monthsOfExperience;

    const metadata = months !== undefined ? months / 12 : undefined;

    const extracted = this.experienceExtractor.extract(job.description);

    const result = resolveExperience(metadata, extracted);

    return result.value;
  }

  /** Collect recognized source labels as category candidates. */
  private extractCategoryMetadata(job: DjinniRawJob): JobCategory[] {
    const label = job.category?.toLowerCase().trim().replace(/[\s-]/g, '');

    if (!label || !Object.hasOwn(DJINNI_CATEGORY_MAP, label)) {
      return [];
    }

    return [DJINNI_CATEGORY_MAP[label]];
  }

  /** Resolve the role from the title, description and available source labels. */
  private normalizeCategory(job: DjinniRawJob): JobCategory {
    const metadataCandidates = this.extractCategoryMetadata(job);

    const titleCategory = normalizeCategoryFromTitle(job.title);

    const descriptionCategory =
      titleCategory === undefined
        ? normalizeCategoryFromDescription(job.description)
        : undefined;

    const result = resolveCategory(
      metadataCandidates,
      titleCategory,
      descriptionCategory,
    );

    return result.value ?? JobCategory.OTHER;
  }

  /** Interpret explicit source hints about the workplace arrangement. */
  private extractWorkFormatMetadata(job: DjinniRawJob): WorkFormat | undefined {
    const value = normalizeText(job.workFormatText ?? '').toLowerCase();

    if (/гібрид|hybrid/.test(value)) {
      return WorkFormat.HYBRID;
    }

    const remote = /віддалено|remote/.test(value);
    const office = /офіс|office/.test(value);

    if (remote && office) {
      return WorkFormat.HYBRID;
    }

    if (office) {
      return WorkFormat.OFFICE;
    }

    if (remote) {
      return WorkFormat.REMOTE;
    }

    if (job.jobLocationType === 'TELECOMMUTE') {
      return WorkFormat.REMOTE;
    }

    return undefined;
  }

  /**
   * Reconcile workplace metadata with attendance requirements and available
   * alternatives.
   */
  private normalizeWorkFormat(job: DjinniRawJob): WorkFormat {
    const metadata = this.extractWorkFormatMetadata(job);

    const extracted = this.workFormatExtractor.extractDetailed(
      job.title,
      job.description,
    );

    const result = resolveWorkFormat(metadata, extracted.format, {
      hasExtractionConflict: extracted.hasExtractionConflict,

      hasMandatoryOfficeAttendance: extracted.hasMandatoryOfficeAttendance,

      hasLimitedRemoteSchedule: extracted.hasLimitedRemoteSchedule,

      availableFormats: extracted.availableFormats,
    });

    return result.value ?? WorkFormat.UNKNOWN;
  }

  /** Combine card language requirements with levels extracted from the description. */
  private normalizeEnglishLevel(job: DjinniRawJob): EnglishLevel {
    const value = normalizeText(job.englishText ?? '').toLowerCase();

    let metadata: EnglishLevel | undefined;

    if (value) {
      metadata = /немає|без англійської|не потрібна|\bno english\b/iu.test(
        value,
      )
        ? EnglishLevel.NONE
        : normalizeEnglishLevel(value);
    }

    const extracted = this.englishExtractor.extract(job.description);

    const result = resolveEnglishLevel(metadata, extracted);

    return result.value ?? EnglishLevel.UNKNOWN;
  }

  /** Translate recognized source employment labels into the shared enumeration. */
  private extractEmploymentTypeMetadata(
    job: DjinniRawJob,
  ): EmploymentType | undefined {
    const value = job.employmentType?.trim().toUpperCase();

    switch (value) {
      case 'FULL_TIME':
        return EmploymentType.FULL_TIME;

      case 'PART_TIME':
        return EmploymentType.PART_TIME;

      case 'CONTRACT':
      case 'CONTRACTOR':
        return EmploymentType.CONTRACT;

      case 'INTERN':
      case 'INTERNSHIP':
        return EmploymentType.INTERNSHIP;

      default:
        return undefined;
    }
  }

  /** Resolve the engagement type while preserving conflicts between workload signals. */
  private normalizeEmploymentType(job: DjinniRawJob): EmploymentType {
    const metadata = this.extractEmploymentTypeMetadata(job);

    const extracted = this.employmentTypeExtractor.extractDetailed(
      job.title,
      job.description,
    );

    const result = resolveEmploymentType(metadata, extracted.employmentType, {
      hasExtractionConflict: extracted.hasExtractionConflict,

      extractedWorkloads: extracted.extractedWorkloads,

      hasWorkloadAlternatives: extracted.hasWorkloadAlternatives,
    });

    return result.value ?? EmploymentType.UNKNOWN;
  }

  /** Accept USD, EUR and UAH codes without guessing an unsupported currency. */
  private normalizeCurrency(currency?: string): Currency | undefined {
    switch (currency?.toUpperCase()) {
      case 'USD':
        return Currency.USD;
      case 'EUR':
        return Currency.EUR;
      case 'UAH':
        return Currency.UAH;
      default:
        return undefined;
    }
  }
}
