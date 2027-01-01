import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import {
  LoginTicket,
  OAuth2Client,
  type TokenPayload,
} from 'google-auth-library';
import { createHash } from 'node:crypto';
import type { Response } from 'express';
import type { ExecutionContext } from '@nestjs/common';
import {
  OwnerAuthService,
  cookieToken,
  FLOW_TTL,
  SESSION_TTL,
} from './owner-auth.service.js';
import { OwnerAuthController } from './owner-auth.controller.js';
import { JobsReadGuard } from '../jobs/jobs.controller.js';
import type { PrismaService } from '../prisma/prisma.service.js';

// Restrict spies to the promise overloads used by the application.
const google: {
  getToken(options: {
    code: string;
    codeVerifier: string;
  }): Promise<{ tokens: { id_token?: string | null } }>;
  verifyIdToken(options: {
    idToken: string;
    audience: string;
  }): Promise<LoginTicket>;
} = OAuth2Client.prototype;

const base = {
  GOOGLE_CLIENT_ID: 'client',
  GOOGLE_CLIENT_SECRET: 'secret',
  GOOGLE_OWNER_SUB: '123',
  GOOGLE_REDIRECT_URI: 'http://localhost:4000/api/v1/auth/google/callback',
};
const hash = (value: string) =>
  createHash('sha256').update(value).digest('base64url');
function setup(overrides: Record<string, string | undefined> = {}) {
  const rows = {
    create: vi.fn(),
    deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
    findFirst: vi.fn(),
  };
  const tx = {
    user: { upsert: vi.fn().mockResolvedValue({ id: 'user' }) },
    ownerSession: rows,
  };
  const db = {
    ...tx,
    $transaction: vi.fn((fn: (client: typeof tx) => Promise<unknown>) =>
      fn(tx),
    ),
  };
  const config = new ConfigService<Record<string | symbol, unknown>>({
    ...base,
    ...overrides,
  });
  for (const key of [...Object.keys(base), 'FRONTEND_URL'])
    vi.stubEnv(key, undefined);
  const service = new OwnerAuthService(config, db as unknown as PrismaService);
  const res = { cookie: vi.fn(), clearCookie: vi.fn(), redirect: vi.fn() };
  return {
    service,
    config,
    controller: new OwnerAuthController(service),
    rows,
    tx,
    res,
    response: res as unknown as Response,
  };
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('Google owner sign-in', () => {
  it.each([
    'GOOGLE_CLIENT_ID',
    'GOOGLE_CLIENT_SECRET',
    'GOOGLE_OWNER_SUB',
    'GOOGLE_REDIRECT_URI',
  ])('requires %s', (field) => {
    expect(() => setup({ [field]: undefined }).service.settings()).toThrow(
      'not configured',
    );
  });
  it.each([
    'not-a-url',
    'http://external.example/api/v1/auth/google/callback',
    'ftp://localhost/api/v1/auth/google/callback',
    'https://api.example/other',
    'https://api.example/api/v1/auth/google/callback?a=1',
    'https://api.example/api/v1/auth/google/callback#a',
    'https://u@api.example/api/v1/auth/google/callback',
    'https://:pw@api.example/api/v1/auth/google/callback',
  ])('rejects invalid callback %s', (uri) => {
    expect(() =>
      setup({ GOOGLE_REDIRECT_URI: uri }).service.settings(),
    ).toThrow();
  });
  it('binds the state, nonce, PKCE challenge and host-only cookie to the same attempt', async () => {
    const { rows, controller, res, response } = setup({
      GOOGLE_REDIRECT_URI: 'https://api.example/api/v1/auth/google/callback',
    });
    await controller.start(response);
    const [name, verifier, options] = res.cookie.mock.calls[0];
    expect(name).toBe('__Host-jr_flow');
    expect(options).toMatchObject({
      secure: true,
      httpOnly: true,
      sameSite: 'lax',
      maxAge: FLOW_TTL,
      path: '/',
    });
    const url = new URL(res.redirect.mock.calls[0][0]);
    expect(url.origin).toBe('https://accounts.google.com');
    expect(url.searchParams.get('redirect_uri')).toBe(
      'https://api.example/api/v1/auth/google/callback',
    );
    expect(url.searchParams.get('code_challenge')).toBe(hash(verifier));
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('nonce')).toBe(hash('nonce:' + verifier));
    expect(rows.create.mock.calls[0][0].data).toMatchObject({
      tokenHash: hash(verifier),
      state: url.searchParams.get('state'),
    });
    expect(rows.deleteMany.mock.calls[0][0].where.expiresAt.lte).toBeInstanceOf(
      Date,
    );
  });
  const verifier = 'A'.repeat(43);
  const cookie = 'other=x; jr_flow=' + verifier;
  const identity = {
    sub: '123',
    email: 'owner@example.test',
    email_verified: true,
    nonce: hash('nonce:' + verifier),
  } as TokenPayload;
  it('accepts only a single UUID bound to the sign-in verifier and returns to that vacancy', async () => {
    const { controller, res, response } = setup();
    const id = '9eec2850-26b8-4c45-ae2e-fd12b402360e';
    await expect(
      controller.start(response, '//other.example'),
    ).rejects.toMatchObject({ status: 400 });
    await controller.start(response, id);
    const value = res.cookie.mock.calls[0][1] as string;
    expect(value).toMatch(/^[a-zA-Z0-9_-]{43}\./u);
    expect(value.split('.')[1]).toBe(id);
    expect(cookieToken('jr_session=' + value, 'jr_session')).toBeUndefined();
    expect(
      cookieToken('jr_flow=' + value + '.more', 'jr_flow', true),
    ).toBeUndefined();
    expect(
      cookieToken('jr_flow=' + verifier + '.bad', 'jr_flow', true),
    ).toBeUndefined();
    expect(cookieToken('jr_flow=short', 'jr_flow', true)).toBeUndefined();
    vi.spyOn(google, 'getToken').mockResolvedValue({
      tokens: { id_token: 'id' },
    });
    vi.spyOn(google, 'verifyIdToken').mockResolvedValue(
      new LoginTicket('id', { ...identity, nonce: hash('nonce:' + value) }),
    );
    await controller.callback('jr_flow=' + value, 'state', 'code', response);
    expect(res.redirect).toHaveBeenLastCalledWith(
      'http://localhost:3000/jobs/' + id,
    );
  });
  it('binds the archive view to a single sign-in and rejects conflicting destinations', async () => {
    const { controller, response, res } = setup();
    const id = '9eec2850-26b8-4c45-ae2e-fd12b402360e';
    for (const view of [
      '//other.example',
      ['archive', 'archive'],
      'archive.more',
    ]) {
      await expect(
        controller.start(response, undefined, view),
      ).rejects.toMatchObject({ status: 400 });
    }
    await expect(
      controller.start(response, id, 'archive'),
    ).rejects.toMatchObject({ status: 400 });
    await expect(controller.start(response, 'archive')).rejects.toMatchObject({
      status: 400,
    });
    expect(res.cookie).not.toHaveBeenCalled();
    await controller.start(response, undefined, 'archive');
    const value = res.cookie.mock.calls[0][1] as string;
    expect(value).toMatch(/^[a-zA-Z0-9_-]{43}\.archive$/u);
    expect(cookieToken('jr_session=' + value, 'jr_session')).toBeUndefined();
    vi.spyOn(google, 'getToken').mockResolvedValue({
      tokens: { id_token: 'id' },
    });
    vi.spyOn(google, 'verifyIdToken').mockResolvedValue(
      new LoginTicket('id', { ...identity, nonce: hash('nonce:' + value) }),
    );
    await controller.callback('jr_flow=' + value, 'state', 'code', response);
    expect(res.redirect).toHaveBeenLastCalledWith(
      'http://localhost:3000/account?view=archive',
    );
  });
  it('checks ID-token audience and rotates the verifier into a persisted session', async () => {
    const { controller, rows, tx, response, res } = setup({
      FRONTEND_URL: 'https://ui.example',
    });
    const exchange = vi
      .spyOn(google, 'getToken')
      .mockResolvedValue({ tokens: { id_token: 'id' } });
    const check = vi
      .spyOn(google, 'verifyIdToken')
      .mockResolvedValue(new LoginTicket('id', identity));
    await controller.callback(cookie, 'state', 'code', response);
    expect(exchange).toHaveBeenCalledWith({
      code: 'code',
      codeVerifier: verifier,
    });
    expect(check).toHaveBeenCalledWith({ idToken: 'id', audience: 'client' });
    expect(rows.deleteMany.mock.calls[0][0].where).toMatchObject({
      state: 'state',
      userId: null,
      tokenHash: hash(verifier),
      expiresAt: { gt: expect.any(Date) },
    });
    expect(tx.user.upsert.mock.calls[0][0].where).toEqual({ googleId: '123' });
    const [name, token, options] = res.cookie.mock.calls[0];
    expect(name).toBe('jr_session');
    expect(token).not.toBe(verifier);
    expect(options).toMatchObject({
      httpOnly: true,
      secure: false,
      maxAge: SESSION_TTL,
    });
    expect(rows.create.mock.calls[0][0].data).toMatchObject({
      userId: 'user',
      tokenHash: hash(token),
    });
    expect(res.clearCookie.mock.calls[0][0]).toBe('jr_flow');
    expect(res.redirect).toHaveBeenCalledWith('https://ui.example/account');
  });
  it('rejects malformed, expired or consumed attempts before the code exchange', async () => {
    const { service, rows } = setup();
    const exchange = vi.spyOn(google, 'getToken');
    for (const [header, state, code] of [
      [undefined, 's', 'c'],
      ['jr_flow=bad', 's', 'c'],
      [cookie, [], 'c'],
      [cookie, 's', []],
      [cookie, 's', ''],
    ] as const)
      await expect(service.finish(header, state, code)).rejects.toMatchObject({
        status: 401,
      });
    rows.deleteMany.mockResolvedValue({ count: 0 });
    await expect(service.finish(cookie, 's', 'c')).rejects.toThrow('Expired');
    expect(exchange).not.toHaveBeenCalled();
  });
  it('hides provider errors and rejects missing tokens', async () => {
    const { service } = setup();
    vi.spyOn(google, 'getToken')
      .mockRejectedValueOnce(new Error('sensitive details'))
      .mockResolvedValueOnce({ tokens: {} });
    for (let i = 0; i < 2; i++)
      await expect(service.finish(cookie, 's', 'c')).rejects.toThrow(
        'Google sign-in failed',
      );
  });
  it.each([
    undefined,
    { ...identity, nonce: 'other' },
    { ...identity, sub: 'other' },
    { ...identity, email_verified: false },
    { ...identity, email: '' },
  ])('denies unverified or non-owner identity %#', async (payload) => {
    const { service, tx } = setup();
    vi.spyOn(google, 'getToken').mockResolvedValue({
      tokens: { id_token: 'id' },
    });
    vi.spyOn(google, 'verifyIdToken').mockResolvedValue(
      new LoginTicket('id', payload),
    );
    await expect(service.finish(cookie, 's', 'c')).rejects.toMatchObject({
      status: 403,
    });
    expect(tx.user.upsert).not.toHaveBeenCalled();
  });
  it('protects identity and vacancy reads with a live session for the configured subject', async () => {
    const { service, controller, config, rows } = setup();
    expect(cookieToken(undefined, 'jr_session')).toBeUndefined();
    await expect(controller.me(undefined)).rejects.toThrow('required');
    await expect(controller.me('other=credential')).rejects.toThrow('required');
    const header = 'jr_session=' + verifier;
    await expect(controller.me(header)).rejects.toThrow('Expired');
    rows.findFirst.mockResolvedValue({
      user: { email: identity.email, name: 'Owner' },
    });
    expect(await controller.me(header)).toEqual({
      email: identity.email,
      name: 'Owner',
    });
    const request = { headers: { cookie: header } };
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    expect(await new JobsReadGuard(config, service).canActivate(context)).toBe(
      true,
    );
    expect(rows.findFirst.mock.calls[0][0].where).toMatchObject({
      tokenHash: hash(verifier),
      user: { googleId: '123' },
      expiresAt: { gt: expect.any(Date) },
    });
  });
  it('requires a trusted origin and revokes only authenticated sessions on logout', async () => {
    const { controller, service, rows, response, res } = setup();
    await expect(
      service.logout(cookie, 'https://foreign.example'),
    ).rejects.toMatchObject({ status: 403 });
    await service.logout(undefined, 'http://localhost:4000');
    expect(rows.deleteMany).not.toHaveBeenCalled();
    await controller.logout(
      'jr_session=' + verifier,
      'http://localhost:3000',
      response,
    );
    expect(rows.deleteMany).toHaveBeenCalledWith({
      where: { tokenHash: hash(verifier), state: null },
    });
    expect(res.clearCookie.mock.calls[0][0]).toBe('jr_session');
    expect(res.redirect).toHaveBeenCalledWith(303, 'http://localhost:3000');
  });
});
