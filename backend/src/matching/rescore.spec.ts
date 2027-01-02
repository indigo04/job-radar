import { beforeEach, afterEach, expect, it, vi } from 'vitest';

const { create, rescore, close } = vi.hoisted(() => ({
  create: vi.fn(),
  rescore: vi.fn(),
  close: vi.fn(),
}));
vi.mock('@nestjs/core', async (original) => ({
  ...(await original<typeof import('@nestjs/core')>()),
  NestFactory: { createApplicationContext: create },
}));

beforeEach(() => {
  vi.resetModules();
  create.mockResolvedValue({ get: () => ({ rescore }), close });
});

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

it('reports the database totals and closes the application context', async () => {
  rescore.mockResolvedValue({ examined: 12, updated: 3 });
  const printed = vi.spyOn(console, 'log').mockImplementation(() => {});
  await import('./rescore.js');
  expect(printed).toHaveBeenCalledWith({ examined: 12, updated: 3 });
  expect(close).toHaveBeenCalledOnce();
});

it('closes the application context and propagates a failed rescore', async () => {
  rescore.mockRejectedValue(new Error('connection lost'));
  await expect(import('./rescore.js')).rejects.toThrow('connection lost');
  expect(close).toHaveBeenCalledOnce();
});

it.each([true, false])(
  'only rescans persisted rows when stale=%s during deploy',
  async (stale) => {
    const query = vi.fn().mockResolvedValue([{ stale }]);
    create.mockResolvedValue({
      get: () => ({ $queryRaw: query, rescore }),
      close,
    });
    vi.spyOn(console, 'log').mockImplementation(() => {});
    rescore.mockResolvedValue({ examined: 2, updated: 1 });
    process.argv.push('--if-stale');
    try {
      await import('./rescore.js');
      expect(query).toHaveBeenCalledOnce();
      expect(rescore).toHaveBeenCalledTimes(Number(stale));
      expect(close).toHaveBeenCalledOnce();
    } finally {
      process.argv.pop();
    }
  },
);
