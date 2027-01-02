import { ApiTags } from '@nestjs/swagger';
import { signIn, callback, identity, logout } from '../openapi/owner.js';
import {
  Controller,
  Get,
  Header,
  Headers,
  Inject,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  OwnerAuthService,
  FLOW_TTL,
  SESSION_TTL,
} from './owner-auth.service.js';

/** Expose Google browser redirects and owner-session lifecycle endpoints. */
@ApiTags('Authentication')
@Controller('auth')
export class OwnerAuthController {
  constructor(
    @Inject(OwnerAuthService) private readonly auth: OwnerAuthService,
  ) {}

  /** Use host-only, HTTP-only cookies for both the OAuth round trip and the session. */
  private cookieOptions() {
    return {
      httpOnly: true,
      secure: this.auth.settings().secure,
      sameSite: 'lax',
      path: '/',
    } as const;
  }

  /** Redirect to Google's account selector after setting the transient verifier cookie. */
  @Get('google')
  @signIn
  @Header('Cache-Control', 'no-store')
  async start(
    @Res() res: Response,
    @Query('jobId') jobId?: unknown,
    @Query('view') view?: unknown,
  ) {
    const { verifier, url } = await this.auth.begin(jobId, view);
    res.cookie(this.auth.settings().flowCookie, verifier, {
      ...this.cookieOptions(),
      maxAge: FLOW_TTL,
    });
    res.redirect(url);
  }

  /** Rotate the transient credential into an owner session and open the requested vacancy or dashboard. */
  @Get('google/callback')
  @callback
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  async callback(
    @Headers('cookie') header: string | undefined,
    @Query('state') state: unknown,
    @Query('code') code: unknown,
    @Res() res: Response,
  ) {
    const settings = this.auth.settings();
    res.clearCookie(settings.flowCookie, this.cookieOptions());
    const { token, path } = await this.auth.finish(header, state, code);
    res.cookie(settings.sessionCookie, token, {
      ...this.cookieOptions(),
      maxAge: SESSION_TTL,
    });
    res.redirect(new URL(path, settings.frontend).href);
  }

  /** Return the signed-in owner's display identity for the dashboard. */
  @Get('me')
  @identity
  @Header('Cache-Control', 'private, no-store')
  async me(@Headers('cookie') header: string | undefined) {
    const { email, name } = await this.auth.owner(header);
    return { email, name };
  }

  /** Revoke the session before returning the browser to the configured frontend. */
  @Post('logout')
  @logout
  @Header('Cache-Control', 'no-store')
  async logout(
    @Headers('cookie') header: string | undefined,
    @Headers('origin') origin: string | undefined,
    @Res() res: Response,
  ) {
    await this.auth.logout(header, origin);
    const settings = this.auth.settings();
    res.clearCookie(settings.sessionCookie, this.cookieOptions());
    res.redirect(303, settings.frontend);
  }
}
