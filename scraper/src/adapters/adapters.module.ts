import { Web3CareerAdapter, FindWeb3Adapter } from './web3/boards.adapter.js';
import { CareersAdapter } from './careers/careers.adapter.js';
import { AshbyWeb3Adapter, LeverWeb3Adapter } from './web3/web3.adapter.js';
import { RobotaAdapter } from './robota/robota.adapter.js';
import { ListingNormalizer } from './listing.normalizer.js';
import { Module } from '@nestjs/common';

import { AdapterRegistryService } from './adapter-registry.service.js';

import { HttpModule } from '../http/http.module.js';
import { SkillsModule } from '../common/skills/skills.module.js';
import { ExtractorsModule } from '../common/extractors/extractors.module.js';

import { DjinniAdapter } from './djinni/djinni.adapter.js';
import { DjinniParser } from './djinni/djinni.parser.js';
import { DjinniNormalizer } from './djinni/djinni.normalizer.js';

import { DouAdapter } from './dou/dou.adapter.js';
import { DouParser } from './dou/dou.parser.js';
import { DouMerger } from './dou/dou.merger.js';
import { DouNormalizer } from './dou/dou.normalizer.js';

import { JobicoAdapter } from './jobico/jobico.adapter.js';
import { JobicoParser } from './jobico/jobico.parser.js';
import { JobicoNormalizer } from './jobico/jobico.normalizer.js';

/**
 * Register the source adapters, their parsers and their shared normalization
 * dependencies.
 */
@Module({
  imports: [HttpModule, SkillsModule, ExtractorsModule],

  providers: [
    DjinniAdapter,
    DjinniParser,
    DjinniNormalizer,

    DouAdapter,
    DouParser,
    DouMerger,
    DouNormalizer,

    ListingNormalizer,
    RobotaAdapter,
    AshbyWeb3Adapter,
    LeverWeb3Adapter,
    CareersAdapter,
    Web3CareerAdapter,
    FindWeb3Adapter,
    JobicoAdapter,
    JobicoParser,
    JobicoNormalizer,

    AdapterRegistryService,
  ],

  exports: [
    DjinniAdapter,
    DouAdapter,
    JobicoAdapter,
    RobotaAdapter,
    AshbyWeb3Adapter,
    LeverWeb3Adapter,
    CareersAdapter,
    Web3CareerAdapter,
    FindWeb3Adapter,
    AdapterRegistryService,
  ],
})
export class AdaptersModule {}
