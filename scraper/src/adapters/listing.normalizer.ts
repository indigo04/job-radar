import { Injectable } from '@nestjs/common';

import {
  JobSource,
  JobCategory,
  WorkFormat,
  EmploymentType,
  EnglishLevel,
} from '../common/enums/job.enums.js';

import {
  normalizedJobSchema,
  type NormalizedJob,
} from '../common/schemas/normalized-job.schema.js';

import { SkillExtractor } from '../common/skills/skill-extractor.service.js';

import { ExperienceExtractor } from '../common/extractors/experience/experience-extractor.service.js';

import { SeniorityExtractor } from '../common/extractors/seniority/seniority-extractor.service.js';

import { EnglishExtractor } from '../common/extractors/english/english-extractor.service.js';

import { EmploymentTypeExtractor } from '../common/extractors/employment/employment-type-extractor.service.js';

import { WorkFormatExtractor } from '../common/extractors/work-format/work-format-extractor.service.js';

import { normalizeCategoryFromTitle } from '../common/normalizers/category.normalizer.js';

import { normalizeCategoryFromDescription } from '../common/normalizers/category-description.normalizer.js';

import { normalizeSalary } from '../common/normalizers/salary.normalizer.js';

import { resolveCategory } from '../common/resolvers/metadata/category.resolver.js';

import { resolveExperience } from '../common/resolvers/metadata/experience.resolver.js';

import { resolveEnglishLevel } from '../common/resolvers/metadata/english.resolver.js';

import { resolveWorkFormat } from '../common/resolvers/metadata/work-format.resolver.js';

import { resolveEmploymentType } from '../common/resolvers/metadata/employment.resolver.js';

import { normalizeText } from '../common/utils/normalize-text.js';

/** Shared evidence available from XML feeds and public vacancy details. */
export interface TextListing {
  externalId: string;
  title: string;
  company: string;
  url: string;
  description: string;
  publishedAt?: string;
  employmentTypeText?: string;
  locationTypeText?: string;
  country?: string;
  city?: string;
  salaryText?: string;
}

/** Translate listing fields and textual evidence into a shared vacancy. */
@Injectable()
export class ListingNormalizer {
  constructor(
    private readonly skillExtractor: SkillExtractor,
    private readonly experienceExtractor: ExperienceExtractor,
    private readonly seniorityExtractor: SeniorityExtractor,
    private readonly englishExtractor: EnglishExtractor,
    private readonly employmentTypeExtractor: EmploymentTypeExtractor,
    private readonly workFormatExtractor: WorkFormatExtractor,
  ) {}

  /** Normalize a feed record and validate the result before returning it. */
  normalizeListing(source: JobSource, job: TextListing): NormalizedJob {
    return normalizedJobSchema.parse({
      source,

      externalId: job.externalId,

      title: job.title,
      company: job.company,
      description: job.description,
      url: job.url,

      category: this.normalizeCategory(job),

      seniority: this.seniorityExtractor.extract(job.title, job.description),

      workFormat: this.normalizeWorkFormat(job),

      employmentType: this.normalizeEmploymentType(job),

      englishLevel: this.normalizeEnglishLevel(job),

      location: this.normalizeLocation(job),

      experienceYears: this.normalizeExperience(job),

      ...normalizeSalary(job.salaryText),

      skills: this.skillExtractor.extract(job.title, job.description),

      publishedAt: job.publishedAt,
    });
  }

  /** Resolve the role from the title, description and available source labels. */
  private normalizeCategory(job: TextListing): JobCategory {
    const titleCategory = normalizeCategoryFromTitle(job.title);

    const descriptionCategory =
      titleCategory === undefined
        ? normalizeCategoryFromDescription(job.description)
        : undefined;

    const result = resolveCategory([], titleCategory, descriptionCategory);

    return result.value ?? JobCategory.OTHER;
  }

  /** Reconcile the available experience evidence in years, preserving an explicit zero. */
  private normalizeExperience(job: TextListing): number | undefined {
    const extracted = this.experienceExtractor.extract(job.description);

    const result = resolveExperience(undefined, extracted);

    return result.value;
  }

  /** Extract a language requirement from the vacancy description. */
  private normalizeEnglishLevel(job: TextListing): EnglishLevel {
    const extracted = this.englishExtractor.extract(job.description);

    const result = resolveEnglishLevel(undefined, extracted);

    return result.value ?? EnglishLevel.UNKNOWN;
  }

  /** Interpret explicit source hints about the workplace arrangement. */
  private extractWorkFormatMetadata(job: TextListing): WorkFormat | undefined {
    const value = normalizeText(job.locationTypeText ?? '').toLowerCase();

    switch (value) {
      case 'remote':
        return WorkFormat.REMOTE;

      case 'hybrid':
        return WorkFormat.HYBRID;

      case 'office':
        return WorkFormat.OFFICE;

      default:
        return undefined;
    }
  }

  /**
   * Reconcile workplace metadata with attendance requirements and available
   * alternatives.
   */
  private normalizeWorkFormat(job: TextListing): WorkFormat {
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

  /** Translate recognized source employment labels into the shared enumeration. */
  private extractEmploymentTypeMetadata(
    job: TextListing,
  ): EmploymentType | undefined {
    const value = normalizeText(job.employmentTypeText ?? '').toLowerCase();

    switch (value) {
      case 'full-time':
        return EmploymentType.FULL_TIME;

      case 'part-time':
        return EmploymentType.PART_TIME;

      case 'contract':
        return EmploymentType.CONTRACT;

      case 'internship':
        return EmploymentType.INTERNSHIP;

      default:
        return undefined;
    }
  }

  /** Resolve the engagement type while preserving conflicts between workload signals. */
  private normalizeEmploymentType(job: TextListing): EmploymentType {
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

  /** Combine city and country without repeating identical names. */
  private normalizeLocation(job: TextListing): string | undefined {
    const city = normalizeText(job.city ?? '');

    const country = normalizeText(job.country ?? '');

    if (!city && !country) {
      return undefined;
    }

    if (!city) {
      return country;
    }

    if (!country) {
      return city;
    }

    if (city.toLowerCase() === country.toLowerCase()) {
      return city;
    }

    return `${city}, ${country}`;
  }
}
