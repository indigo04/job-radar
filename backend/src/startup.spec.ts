import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from './prisma/prisma.service.js';
import { INGESTION_LIMITS } from './internal-api/schemas/ingestion.limits.js';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('HTTP bootstrap', () => {
  it.each([
    [undefined, undefined],
    ['4200', 'https://example.org'],
  ])(
    'sets the body limit and CORS before listening on %s',
    async (port, origin) => {
      await import('./app.module.js');
      vi.stubEnv('PORT', port);
      vi.stubEnv('FRONTEND_URL', origin);
      const start = vi.fn();
      const app = {
        get: vi.fn().mockReturnValue({ start }),
        useBodyParser: vi.fn(),
        enableShutdownHooks: vi.fn(),
        setGlobalPrefix: vi.fn(),
        enableCors: vi.fn(),
        listen: vi.fn(),
      };
      vi.spyOn(NestFactory, 'create').mockResolvedValue(
        app as unknown as Awaited<ReturnType<typeof NestFactory.create>>,
      );
      await import('./main.js');
      expect(app.useBodyParser).toHaveBeenCalledWith('json', {
        limit: INGESTION_LIMITS.bodyBytes,
      });
      expect(app.enableShutdownHooks).toHaveBeenCalledOnce();
      expect(app.setGlobalPrefix).toHaveBeenCalledWith('api/v1');
      expect(app.enableCors).toHaveBeenCalledWith({
        origin: origin ?? 'http://localhost:3000',
        credentials: true,
      });
      expect(start).toHaveBeenCalledAfter(app.listen);
      expect(start).toHaveBeenCalledTimes(2);
      expect(app.get.mock.calls.map(([token]) => token.name)).toEqual([
        'NotificationWorker',
        'ScraperWatchdog',
      ]);
      expect(app.listen).toHaveBeenCalledWith(port ?? 4000, '0.0.0.0');
    },
  );
  it('owns the Prisma connection for the module lifetime', async () => {
    const client = new PrismaService(
      new ConfigService<Record<string | symbol, unknown>>({
        DATABASE_URL: 'postgres://localhost/test',
      }),
    );
    const connect = vi.spyOn(client, '$connect').mockResolvedValue();
    const disconnect = vi.spyOn(client, '$disconnect').mockResolvedValue();
    await client.onModuleInit();
    await client.onModuleDestroy();
    expect(connect).toHaveBeenCalledOnce();
    expect(disconnect).toHaveBeenCalledAfter(connect);
  });
});
