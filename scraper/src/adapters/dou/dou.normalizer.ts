import { Injectable } from '@nestjs/common';
import { ExperienceExtractor } from '../../common/extractors/experience/experience-extractor.service.js';
import {
  JobSource,
  JobCategory,
  WorkFormat,
  EmploymentType,
} from '../../common/enums/job.enums.js';
import { normalizeCategoryFromTitle } from '../../common/normalizers/category.normalizer.js';
import {
  normalizedJobSchema,
  type NormalizedJob,
} from '../../common/schemas/normalized-job.schema.js';
import { EmploymentTypeExtractor } from '../../common/extractors/employment/employment-type-extractor.service.js';
import { SkillExtractor } from '../../common/skills/skill-extractor.service.js';
import { WorkFormatExtractor } from '../../common/extractors/work-format/work-format-extractor.service.js';
import { normalizeText } from '../../common/utils/normalize-text.js';
import { SeniorityExtractor } from '../../common/extractors/seniority/seniority-extractor.service.js';
import { resolveWorkFormat } from '../../common/resolvers/metadata/work-format.resolver.js';
import { normalizeSalary } from '../../common/normalizers/salary.normalizer.js';
import { EnglishExtractor } from '../../common/extractors/english/english-extractor.service.js';
import { DOU_CATEGORY_MAP } from './dou-category.map.js';
import type { DouRawJob } from './dou.schema.js';
import { resolveEmploymentType } from '../../common/resolvers/metadata/employment.resolver.js';
import { normalizeCategoryFromDescription } from '../../common/normalizers/category-description.normalizer.js';
import { resolveCategory } from '../../common/resolvers/metadata/category.resolver.js';

/** Turn a joined DOU record into a vacancy with consistent salary and role metadata. */
@Injectable()
export class DouNormalizer {
  constructor(
    private readonly skillExtractor: SkillExtractor,
    private readonly experienceExtractor: ExperienceExtractor,
    private readonly seniorityExtractor: SeniorityExtractor,
    private readonly englishExtractor: EnglishExtractor,
    private readonly employmentTypeExtractor: EmploymentTypeExtractor,
    private readonly workFormatExtractor: WorkFormatExtractor,
  ) {}

  /** Use the full feed description and merged search metadata to validate the vacancy. */
  normalize(job: DouRawJob): NormalizedJob {
    return normalizedJobSchema.parse({
      source: JobSource.DOU,

      externalId: job.externalId,
      title: job.title,
      company: job.company,
      companyLogo: job.companyLogo,
      description: job.description,
      url: job.url,

      category: this.normalizeCategory(job),

      seniority: this.seniorityExtractor.extract(job.title, job.description),

      workFormat: this.normalizeWorkFormat(job),

      employmentType: this.normalizeEmploymentType(job),

      englishLevel: this.englishExtractor.extract(job.description),

      location: job.location,

      experienceYears: this.experienceExtractor.extract(job.description),

      ...normalizeSalary(job.salaryText),

      skills: this.skillExtractor.extract(job.title, job.description),

      publishedAt: job.publishedAt,
    });
  }

  /** Resolve the engagement type while preserving conflicts between workload signals. */
  private normalizeEmploymentType(job: DouRawJob): EmploymentType {
    const extracted = this.employmentTypeExtractor.extractDetailed(
      job.title,
      job.description,
    );

    const result = resolveEmploymentType(undefined, extracted.employmentType, {
      hasExtractionConflict: extracted.hasExtractionConflict,

      extractedWorkloads: extracted.extractedWorkloads,

      hasWorkloadAlternatives: extracted.hasWorkloadAlternatives,
    });

    return result.value ?? EmploymentType.UNKNOWN;
  }

  /** Collect recognized source labels as category candidates. */
  private extractCategoryMetadata(job: DouRawJob): JobCategory[] {
    return job.searchCategories
      .map((label) => label.toLowerCase().trim())
      .filter((label) => Object.hasOwn(DOU_CATEGORY_MAP, label))
      .map((label) => DOU_CATEGORY_MAP[label])
      .filter((category): category is JobCategory => category !== undefined);
  }

  /** Resolve the role from the title, description and available source labels. */
  private normalizeCategory(job: DouRawJob): JobCategory {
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
  private extractWorkFormatMetadata(job: DouRawJob): WorkFormat | undefined {
    const value = normalizeText(job.location ?? '').toLowerCase();

    if (/гібрид|hybrid/.test(value)) {
      return WorkFormat.HYBRID;
    }

    if (/віддалено|remote|дистанційно/.test(value)) {
      return WorkFormat.REMOTE;
    }

    if (/офіс|office/.test(value)) {
      return WorkFormat.OFFICE;
    }

    return undefined;
  }

  /**
   * Reconcile workplace metadata with attendance requirements and available
   * alternatives.
   */
  private normalizeWorkFormat(job: DouRawJob): WorkFormat {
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
}
