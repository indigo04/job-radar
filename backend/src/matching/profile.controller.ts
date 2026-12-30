import {
  readHistory,
  profile,
  readProfile,
  saveProfile,
} from '../openapi/owner.js';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Headers,
  Inject,
  Put,
} from '@nestjs/common';
import { OwnerAuthService } from '../auth/owner-auth.service.js';
import { MatchingService } from './matching.service.js';
import { profileUpdateSchema } from './profile.js';

/** Only a signed-in owner can view or change their private matching profile. */
@profile
@Controller('profile')
export class ProfileController {
  constructor(
    @Inject(OwnerAuthService) private readonly auth: OwnerAuthService,
    @Inject(MatchingService) private readonly matching: MatchingService,
  ) {}

  /** Return a validated snapshot and a version for optimistic editing. */
  @Get()
  @readProfile
  @Header('Cache-Control', 'private, no-store')
  async get(@Headers('cookie') cookie: string | undefined) {
    await this.auth.owner(cookie);
    return this.matching.currentProfile();
  }

  /** Read private backups on demand, never in the public vacancy API. */
  @Get('history')
  @readHistory
  @Header('Cache-Control', 'private, no-store')
  async history(@Headers('cookie') cookie: string | undefined) {
    await this.auth.owner(cookie);
    return this.matching.history();
  }

  /** Validate owner, browser origin and the complete profile before updating it. */
  @Put()
  @saveProfile
  @Header('Cache-Control', 'private, no-store')
  async save(
    @Headers('cookie') cookie: string | undefined,
    @Headers('origin') origin: string | undefined,
    @Body() body: unknown,
  ) {
    await this.auth.owner(cookie);
    this.auth.checkOrigin(origin);
    const input = profileUpdateSchema.safeParse(body);
    if (!input.success)
      throw new BadRequestException('Invalid matching profile');
    return this.matching.saveProfile(input.data.version, input.data.profile);
  }
}
