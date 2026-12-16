import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { HttpModule } from './http/http.module.js';
import { AdaptersModule } from './adapters/adapters.module.js';
import { ScraperModule } from './scraper/scraper.module.js';

/** Configure the standalone Nest application and its scraper dependencies. */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    HttpModule,
    AdaptersModule,
    ScraperModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
