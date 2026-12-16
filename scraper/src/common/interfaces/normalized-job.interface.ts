import type {
  JobSource,
  JobCategory,
  Seniority,
  WorkFormat,
  EmploymentType,
  EnglishLevel,
  Currency,
} from '../enums/job.enums.js';

/**
 * Common vacancy fields after normalization, with unavailable optional values
 * omitted.
 */
export interface NormalizedJob {
  source: JobSource;
  externalId: string;

  title: string;
  company: string;
  companyLogo?: string;
  description: string;
  url: string;

  category: JobCategory;
  seniority: Seniority;
  workFormat: WorkFormat;
  employmentType: EmploymentType;
  englishLevel: EnglishLevel;

  location?: string;
  experienceYears?: number;

  salaryMin?: number;
  salaryMax?: number;
  currency?: Currency;

  skills: string[];

  publishedAt?: string;
}
