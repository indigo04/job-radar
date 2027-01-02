import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { z } from 'zod';
import { ConfigService } from '@nestjs/config';
import { CodeChallengeMethod, OAuth2Client } from 'google-auth-library';
import { PrismaService } from '../prisma/prisma.service.js';

export const FLOW_TTL = 10 * 60_000;
export const SESSION_TTL = 12 * 60 * 60_000;
const randomToken = () => randomBytes(32).toString('base64url');
const digest = (value: string) =>
  createHash('sha256').update(value).digest('base64url');

/** Look up an opaque cookie without decoding or accepting malformed bearer tokens. */
export function cookieToken(
  header: string | undefined,
  name: string,
  flow = false,
) {
  const pair = header
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(name + '='));
  const token = pair?.slice(name.length + 1);
  if (!token) return undefined;
  const [secret, destination, ...extra] = token.split('.');
  if (!/^[A-Za-z0-9_-]{43}$/u.test(secret)) return undefined;
  if (destination === undefined) return secret;
  return flow &&
    !extra.length &&
    (destination === 'archive' || z.uuid().safeParse(destination).success)
    ? token
    : undefined;
}

/** Bind the browser's sign-in attempt to Google and issue revocable database-backed sessions. */
@Injectable()
export class OwnerAuthService {
  constructor(
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(PrismaService) private readonly db: PrismaService,
  ) {}

  /** Fail closed until a web client, its exact callback and the owner's stable Google subject are configured. */
  settings() {
    const clientId = this.config.get<string>('GOOGLE_CLIENT_ID');
    const clientSecret = this.config.get<string>('GOOGLE_CLIENT_SECRET');
    const redirectUri = this.config.get<string>('GOOGLE_REDIRECT_URI');
    const owner = this.config.get<string>('GOOGLE_OWNER_SUB');
    if (
      !clientId ||
      !clientSecret ||
      !owner ||
      !redirectUri ||
      !URL.canParse(redirectUri)
    )
      throw new ServiceUnavailableException('Google sign-in is not configured');
    const url = new URL(redirectUri);
    const secure = url.protocol === 'https:';
    if (
      (!secure &&
        !(
          url.protocol === 'http:' &&
          ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
        )) ||
      url.pathname !== '/api/v1/auth/google/callback' ||
      url.search ||
      url.hash ||
      url.username ||
      url.password
    )
      throw new ServiceUnavailableException('Invalid Google callback URL');
    const prefix = secure ? '__Host-' : '';
    return {
      clientId,
      clientSecret,
      redirectUri,
      owner,
      secure,
      flowCookie: prefix + 'jr_flow',
      sessionCookie: prefix + 'jr_session',
      frontend:
        this.config.get<string>('FRONTEND_URL') ?? 'http://localhost:3000',
    };
  }

  /** Store a ten-minute, single-use attempt. The browser alone holds the PKCE verifier. */
  async begin(jobId?: unknown, view?: unknown) {
    const target = z
      .object({
        jobId: z.uuid().optional(),
        view: z.literal('archive').optional(),
      })
      .safeParse({ jobId, view });
    if (!target.success || (target.data.jobId && target.data.view))
      throw new BadRequestException('Invalid sign-in destination');
    const settings = this.settings();
    // Bind one fixed view or a vacancy UUID to the original attempt.
    // Search terms and arbitrary redirect URLs never enter the flow cookie.
    const destination = target.data.jobId ?? target.data.view;
    const verifier = destination
      ? randomToken() + '.' + destination
      : randomToken();
    const state = randomToken();
    const client = new OAuth2Client(settings);
    const url = client.generateAuthUrl({
      scope: ['openid', 'email', 'profile'],
      state,
      nonce: digest('nonce:' + verifier),
      code_challenge_method: CodeChallengeMethod.S256,
      code_challenge: digest(verifier),
    });
    const now = Date.now();
    await this.db.ownerSession.deleteMany({
      where: { expiresAt: { lte: new Date(now) } },
    });
    await this.db.ownerSession.create({
      data: {
        tokenHash: digest(verifier),
        state,
        expiresAt: new Date(now + FLOW_TTL),
      },
    });
    return { verifier, url };
  }

  /** Verify the single-use code, ID-token signature, audience, nonce and stable owner identity. */
  async finish(header: string | undefined, state: unknown, code: unknown) {
    const settings = this.settings();
    const verifier = cookieToken(header, settings.flowCookie, true);
    if (
      !verifier ||
      typeof state !== 'string' ||
      typeof code !== 'string' ||
      !code
    )
      throw new UnauthorizedException('Invalid sign-in callback');
    const consumed = await this.db.ownerSession.deleteMany({
      where: {
        tokenHash: digest(verifier),
        state,
        userId: null,
        expiresAt: { gt: new Date() },
      },
    });
    if (!consumed.count)
      throw new UnauthorizedException('Expired or invalid sign-in attempt');
    const client = new OAuth2Client(settings);
    let identity;
    try {
      const { tokens } = await client.getToken({
        code,
        codeVerifier: verifier,
      });
      if (!tokens.id_token) throw new Error('Missing ID token');
      const ticket = await client.verifyIdToken({
        idToken: tokens.id_token,
        audience: settings.clientId,
      });
      identity = ticket.getPayload();
    } catch {
      throw new UnauthorizedException('Google sign-in failed');
    }
    if (
      !identity ||
      identity.nonce !== digest('nonce:' + verifier) ||
      identity.sub !== settings.owner ||
      !identity.email_verified ||
      !identity.email
    )
      throw new ForbiddenException('Owner account required');
    const token = randomToken();
    const data = {
      email: identity.email,
      name: identity.name,
      avatarUrl: identity.picture,
    };
    await this.db.$transaction(async (tx) => {
      const user = await tx.user.upsert({
        where: { googleId: settings.owner },
        create: { googleId: settings.owner, ...data },
        update: data,
      });
      await tx.ownerSession.create({
        data: {
          tokenHash: digest(token),
          userId: user.id,
          expiresAt: new Date(Date.now() + SESSION_TTL),
        },
      });
    });
    const destination = verifier.split('.')[1];
    if (destination === 'archive')
      return { token, path: '/account?view=archive' };
    return { token, path: destination ? '/jobs/' + destination : '/account' };
  }

  /** Recheck the configured subject and expiry on every browser read. */
  async owner(header: string | undefined) {
    if (!header) throw new UnauthorizedException('Owner session required');
    const settings = this.settings();
    const token = cookieToken(header, settings.sessionCookie);
    if (!token) throw new UnauthorizedException('Owner session required');
    const session = await this.db.ownerSession.findFirst({
      where: {
        tokenHash: digest(token),
        expiresAt: { gt: new Date() },
        user: { googleId: settings.owner },
      },
      select: { user: { select: { id: true, email: true, name: true } } },
    });
    if (!session?.user)
      throw new UnauthorizedException('Expired or invalid owner session');
    return session.user;
  }

  /** Limit owner mutations to the two configured browser origins. */
  checkOrigin(origin: string | undefined) {
    const settings = this.settings();
    if (
      origin !== new URL(settings.frontend).origin &&
      origin !== new URL(settings.redirectUri).origin
    )
      throw new ForbiddenException('Invalid request origin');
  }

  /** Revoke only the session presented by the browser. */
  async logout(header: string | undefined, origin: string | undefined) {
    this.checkOrigin(origin);
    const settings = this.settings();
    const token = cookieToken(header, settings.sessionCookie);
    if (token)
      await this.db.ownerSession.deleteMany({
        where: { tokenHash: digest(token), state: null },
      });
  }
}
