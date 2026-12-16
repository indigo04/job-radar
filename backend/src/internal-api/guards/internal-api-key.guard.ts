import { Injectable } from '@nestjs/common';
import { ConfiguredKeyGuard } from '../../common/configured-key.guard.js';

/** Authenticate scraper requests against the internal write credential. */
@Injectable()
export class InternalApiKeyGuard extends ConfiguredKeyGuard {
  protected readonly setting = 'INTERNAL_API_KEY';
  protected readonly errorMessage = 'Invalid internal API credentials';
}
