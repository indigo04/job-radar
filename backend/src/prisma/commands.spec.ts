import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  source: { upsert: vi.fn(), updateMany: vi.fn(), findMany: vi.fn() },
  $disconnect: vi.fn(),
}));
vi.mock('dotenv/config', () => ({}));
vi.mock('../generated/prisma/client.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../generated/prisma/client.js')>()),
  PrismaClient: class {
    source = db.source;
    $disconnect = db.$disconnect;
  },
}));
const previous = process.exitCode;
beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://localhost/test');
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'table').mockImplementation(() => {});
});
afterEach(() => {
  process.exitCode = previous;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
describe('Source administration', () => {
  it('only updates URLs for existing sources while seeding ten defaults', async () => {
    await import('./seed.js');
    await vi.waitFor(() => expect(db.$disconnect).toHaveBeenCalledOnce());
    expect(db.source.upsert).toHaveBeenCalledTimes(10);
    for (const [name, isEnabled] of Object.entries({
      DOU: true,
      DJINNI: true,
      JOBICO: false,
      WORK_UA: false,
      ROBOTA_UA: false,
      ASHBY_WEB3: false,
      LEVER_WEB3: false,
      CAREERS: false,
      WEB3_CAREER: false,
      FIND_WEB3: false,
    })) {
      expect(db.source.upsert).toHaveBeenCalledWith({
        where: { name },
        create: { name, isEnabled, baseUrl: expect.stringMatching(/^https:/) },
        update: { baseUrl: expect.any(String) },
      });
    }
  });
  it('requires a database before disabling sources', async () => {
    vi.stubEnv('DATABASE_URL', undefined);
    await expect(import('./disable-deferred-sources.js')).rejects.toThrow(
      'DATABASE_URL',
    );
    expect(db.source.updateMany).not.toHaveBeenCalled();
  });
  it('only disables enabled deferred sources and prints their state', async () => {
    db.source.updateMany.mockResolvedValue({ count: 2 });
    db.source.findMany.mockResolvedValue([{ name: 'DOU' }]);
    await import('./disable-deferred-sources.js');
    await vi.waitFor(() => expect(db.$disconnect).toHaveBeenCalledOnce());
    expect(db.source.updateMany).toHaveBeenCalledWith({
      where: {
        name: { in: ['WORK_UA', 'ROBOTA_UA', 'JOBICO'] },
        isEnabled: true,
      },
      data: { isEnabled: false },
    });
    expect(console.table).toHaveBeenCalledWith([{ name: 'DOU' }]);
  });
  it.each(['seed', 'disable'])(
    'disconnects and reports failed %s',
    async (command) => {
      const error = new Error('database unavailable');
      if (command === 'seed') {
        db.source.upsert.mockRejectedValueOnce(error);
        await import('./seed.js');
      } else {
        db.source.updateMany.mockRejectedValueOnce(error);
        await import('./disable-deferred-sources.js');
      }
      await vi.waitFor(() => expect(db.$disconnect).toHaveBeenCalledOnce());
      expect(process.exitCode).toBe(1);
      expect(console.error).toHaveBeenCalledWith(error);
    },
  );
});
