import { OpenedController } from './jobs/opened.controller.js';
import { SourceHealthController } from './sources/source-health.controller.js';
import { TelegramController } from './notifications/telegram.controller.js';
import { ProfileController } from './matching/profile.controller.js';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { OwnerAuthController } from './auth/owner-auth.controller.js';
import { OwnerAuthService } from './auth/owner-auth.service.js';
import { JobsController, JobsReadGuard } from './jobs/jobs.controller.js';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';

import { PrismaModule } from './prisma/prisma.module.js';

import { InternalApiModule } from './internal-api/internal-api.module.js';

/** Wire global configuration, Prisma and the protected ingestion endpoints. */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),

    PrismaModule,
    InternalApiModule,
  ],

  controllers: [
    AppController,
    JobsController,
    OwnerAuthController,
    ProfileController,
    TelegramController,
    SourceHealthController,
    OpenedController,
  ],

  providers: [AppService, JobsReadGuard, OwnerAuthService],
})
export class AppModule {}
