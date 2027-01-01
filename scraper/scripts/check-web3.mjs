import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AdaptersModule } from '../dist/adapters/adapters.module.js';
import { Web3CareerAdapter } from '../dist/adapters/web3/boards.adapter.js';
import { executeSourceAdapter } from '../dist/scraper/scraper.service.js';
import { summarizeWeb3Check } from '../dist/diagnostics/web3-check.js';

// Boot only public adapters. The check never acquires a lease or persists jobs.
try {
  const app = await NestFactory.createApplicationContext(AdaptersModule, {
    logger: false,
    abortOnError: false,
  });
  try {
    const result = await executeSourceAdapter(app.get(Web3CareerAdapter));
    const { ok, summary } = summarizeWeb3Check(result);
    console.log('WEB3_CAREER_CHECK', JSON.stringify(summary));
    if (!ok) process.exitCode = 1;
  } finally {
    await app.close();
  }
} catch {
  console.error('WEB3_CAREER_CHECK could not complete.');
  process.exitCode = 1;
}
