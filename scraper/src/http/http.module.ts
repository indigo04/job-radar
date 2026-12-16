import { Module } from '@nestjs/common';
import { HttpModule as AxiosModule } from '@nestjs/axios';

import { HttpService } from './http.service.js';
import { HTTP_CONFIG } from './http.config.js';

/** Configure the shared Axios client used to retrieve public job data. */
@Module({
  imports: [
    AxiosModule.register({
      timeout: HTTP_CONFIG.timeoutMs,
      maxRedirects: HTTP_CONFIG.maxRedirects,

      headers: {
        'User-Agent': 'JobRadar/1.0',
        Accept: 'text/html,application/json',
        'Accept-Language': 'uk,en;q=0.9',
      },
    }),
  ],

  providers: [HttpService],
  exports: [HttpService],
})
export class HttpModule {}
