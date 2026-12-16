// Re-evaluate persisted vacancies using the same matcher as live ingestion.
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { MatchingService } from './matching.service.js';

const app = await NestFactory.createApplicationContext(AppModule, {
  abortOnError: false,
});
try {
  console.log(await app.get(MatchingService).rescore());
} finally {
  await app.close();
}
