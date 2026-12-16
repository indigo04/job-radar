import { Module } from '@nestjs/common';

import { ExperienceExtractor } from './experience/experience-extractor.service.js';
import { SeniorityExtractor } from './seniority/seniority-extractor.service.js';
import { EnglishExtractor } from './english/english-extractor.service.js';
import { EmploymentTypeExtractor } from './employment/employment-type-extractor.service.js';
import { WorkFormatExtractor } from './work-format/work-format-extractor.service.js';

/** Export shared vacancy text extractors for use by each provider. */
@Module({
  providers: [
    ExperienceExtractor,
    SeniorityExtractor,
    EnglishExtractor,
    EmploymentTypeExtractor,
    WorkFormatExtractor,
  ],
  exports: [
    ExperienceExtractor,
    SeniorityExtractor,
    EnglishExtractor,
    EmploymentTypeExtractor,
    WorkFormatExtractor,
  ],
})
export class ExtractorsModule {}
