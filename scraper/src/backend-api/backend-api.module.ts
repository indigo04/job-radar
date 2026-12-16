import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { BackendApiClientService } from './backend-api-client.service.js';
import { BackendApiConfigService } from './backend-api-config.service.js';
import { BackendApiTransportService } from './backend-api-transport.service.js';

/** Isolate internal credentials and transport from the public provider HTTP module. */
@Module({
  imports: [ConfigModule],
  providers: [
    BackendApiConfigService,
    BackendApiTransportService,
    BackendApiClientService,
  ],
  exports: [
    BackendApiConfigService,
    BackendApiTransportService,
    BackendApiClientService,
  ],
})
export class BackendApiModule {}
