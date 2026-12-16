import { Module } from '@nestjs/common';

import { SkillExtractor } from './skill-extractor.service.js';

/** Share the same skill extraction rules across provider normalizers. */
@Module({
  providers: [SkillExtractor],
  exports: [SkillExtractor],
})
export class SkillsModule {}