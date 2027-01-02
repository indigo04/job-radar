import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { PrismaModule } from '../prisma/prisma.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { MatchingService } from './matching.service.js';
import { scoringVersion } from './score.js';

/** Keep release rescoring independent of notification workers, HTTP and monitoring. */
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), PrismaModule],
  providers: [MatchingService],
})
class RescoreModule {}

const app = await NestFactory.createApplicationContext(RescoreModule, {
  abortOnError: false,
});
try {
  // Manual runs remain unconditional. Hosted deployments retry interrupted policy upgrades.
  if (
    !process.argv.includes('--if-stale') ||
    (
      await app.get(PrismaService).$queryRaw<{ stale: boolean }[]>`
    SELECT EXISTS(SELECT 1 FROM jobs WHERE "matchDetails"->>'version'
      IS DISTINCT FROM ${String(scoringVersion)}) AS stale
  `
    )[0].stale
  )
    console.log(await app.get(MatchingService).rescore());
} finally {
  await app.close();
}
