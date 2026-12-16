import {
  Inject,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';

import { timingSafeEqual } from 'node:crypto';

import type { Request } from 'express';

const API_KEY_PATTERN = /^[a-f0-9]{64}$/u;

/** Check a scoped bearer credential against a server-side configuration setting. */
@Injectable()
export abstract class ConfiguredKeyGuard implements CanActivate {
  protected abstract readonly setting: string;
  protected abstract readonly errorMessage: string;

  constructor(
    @Inject(ConfigService) private readonly config: Pick<ConfigService, 'get'>,
  ) {}

  /**
   * Reject malformed credentials before comparing equal-length buffers in constant
   * time.
   */
  canActivate(context: ExecutionContext): boolean | Promise<boolean> {
    const configuredKey = this.config.get<string>(this.setting);

    if (
      typeof configuredKey !== 'string' ||
      !API_KEY_PATTERN.test(configuredKey)
    ) {
      return this.reject();
    }

    const request = context.switchToHttp().getRequest<Request>();

    const authorization = request.headers.authorization;

    if (typeof authorization !== 'string') {
      return this.reject();
    }

    const match = /^Bearer ([a-f0-9]{64})$/iu.exec(authorization);

    if (!match) {
      return this.reject();
    }

    const providedKey = Buffer.from(match[1], 'utf8');

    const expectedKey = Buffer.from(configuredKey, 'utf8');

    if (
      providedKey.length !== expectedKey.length ||
      !timingSafeEqual(providedKey, expectedKey)
    ) {
      return this.reject();
    }

    return true;
  }

  /** Use the same unauthorized response for configuration and credential failures. */
  private reject(): never {
    throw new UnauthorizedException(this.errorMessage);
  }
}
