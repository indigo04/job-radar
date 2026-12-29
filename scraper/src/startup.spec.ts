import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const originalArgv = process.argv;
const originalExit = process.exitCode;
const execute = vi.fn();
const close = vi.fn();
const start = vi.fn();
const stop = vi.fn();
const withAdapter = vi.fn();
const settings = {
  enabledSources: ['DOU'],
  schedulerEnabled: false,
  intervalMinutes: 15,
};
const services = {
  execute,
  start,
  stop,
  withAdapter,
  getConfig: () => settings,
  getSources: () => ['DOU', 'DJINNI'],
};
const diagnostics = vi.hoisted(() => vi.fn());
vi.mock('./diagnostics/adapter-diagnostics.service.js', () => ({
  AdapterDiagnosticsService: class {
    run = diagnostics;
  },
}));
vi.mock('./diagnostics/offline-diagnostics.service.js', () => ({
  OfflineDiagnosticsService: class {
    run = diagnostics;
  },
}));

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  process.exitCode = undefined;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'dir').mockImplementation(() => {});
  vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
  vi.spyOn(NestFactory, 'createApplicationContext').mockResolvedValue({
    get: () => services,
    close,
  } as unknown as Awaited<
    ReturnType<typeof NestFactory.createApplicationContext>
  >);
  withAdapter.mockImplementation(
    (source: string, visit: (adapter: { source: string }) => unknown) =>
      visit({ source }),
  );
});
afterEach(() => {
  process.argv = originalArgv;
  process.exitCode = originalExit;
  vi.restoreAllMocks();
});
function args(...tokens: string[]) {
  process.argv = ['node', 'main', ...tokens];
}
describe('Scraper process lifecycle', () => {
  it('prints a plan without fetching or retaining signal listeners', async () => {
    args();
    const listeners = process.listenerCount('SIGTERM');
    await import('./main.js');
    await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
    expect(console.dir).toHaveBeenCalledWith({
      ...settings,
      mode: 'PLAN',
      networkRequests: false,
      registeredSources: ['DOU', 'DJINNI'],
    });
    expect(execute).not.toHaveBeenCalled();
    expect(process.listenerCount('SIGTERM')).toBe(listeners);
  });
  it.each([
    ['SUCCESS', 0],
    ['PARTIAL', 1],
    ['FAILED', 1],
  ] as const)('reports a manual %s', async (status, code) => {
    const sources = status === 'SUCCESS' ? ['DJINNI'] : [];
    args('once', ...sources);
    execute.mockResolvedValue({ status });
    await import('./main.js');
    await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
    expect(execute).toHaveBeenCalledWith({
      sources: sources.length ? sources : settings.enabledSources,
      trigger: 'MANUAL',
    });
    expect(process.exitCode).toBe(code);
  });
  it.each([
    ['SIGTERM', 143],
    ['SIGINT', 130],
  ] as const)('drains the scheduler on %s', async (signal, expected) => {
    args('schedule');
    start.mockReturnValue(true);
    const old = process.listeners(signal);
    await import('./main.js');
    await vi.waitFor(() => expect(start).toHaveBeenCalledOnce());
    const listener = process.listeners(signal).find((fn) => !old.includes(fn));
    expect(listener).toBeDefined();
    listener?.(signal);
    await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
    expect(stop).toHaveBeenCalledBefore(close);
    expect(process.exitCode).toBe(expected);
    expect(process.listeners(signal)).toEqual(old);
  });
  it.each([
    [0, undefined, 0],
    [1, undefined, 1],
    [1, 130, 130],
  ] as const)(
    'reports %i failed scheduled sources with previous exit %s',
    async (failed, previous, code) => {
      args('fallback');
      process.exitCode = previous;
      execute.mockResolvedValue({
        sourceResults: [],
        counts: { sources: { failed, partial: 0 } },
      });
      await import('./main.js');
      await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
      expect(execute).toHaveBeenCalledWith({
        sources: ['DOU'],
        trigger: 'GITHUB_ACTIONS',
        minimumAgeMinutes: 15,
      });
      expect(process.exitCode ?? 0).toBe(code);
    },
  );
  it('refuses a local watch tick with no providers before contacting the network', async () => {
    args('watch');
    vi.spyOn(services, 'getConfig').mockReturnValueOnce({
      ...settings,
      enabledSources: [],
    });
    await import('./main.js');
    await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
    expect(console.error).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining(
          'DJINNI, DOU, ROBOTA_UA, ASHBY_WEB3, LEVER_WEB3, JOBICO, CAREERS, WEB3_CAREER or FIND_WEB3',
        ),
      }),
    );
    expect(execute).not.toHaveBeenCalled();
    expect(process.exitCode).toBe(1);
  });
  it('fails if scheduling is disabled', async () => {
    args('schedule');
    start.mockReturnValue(false);
    await import('./main.js');
    await vi.waitFor(() =>
      expect(console.error).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.stringContaining('Cannot start scheduler'),
        }),
      ),
    );
    expect(process.exitCode).toBe(1);
    expect(close).toHaveBeenCalledOnce();
  });
  it.each([false, true])(
    'preserves an earlier failure when a manual run rejects (%s)',
    async (fails) => {
      args('once');
      process.exitCode = 130;
      if (fails) execute.mockRejectedValue(new Error('failure'));
      else execute.mockResolvedValue({ status: 'SUCCESS' });
      await import('./main.js');
      await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
      expect(process.exitCode).toBe(130);
      expect(console.error).toHaveBeenCalledTimes(fails ? 1 : 0);
    },
  );
});
describe.each(['offline', 'live'])('%s diagnostic command', (mode) => {
  const launch = () =>
    mode === 'live'
      ? import('./diagnostics/live-diagnostics.js')
      : import('./diagnostics/offline-diagnostics.js');
  it.each([true, false])(
    'attempts all requested sources and closes on success=%s',
    async (success) => {
      args(...(mode === 'live' ? [] : ['input']), 'dou', 'jobico');
      if (!success)
        diagnostics.mockRejectedValueOnce(
          mode === 'live' ? 'failure' : new Error('failure'),
        );
      await launch();
      await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
      expect(diagnostics.mock.calls).toEqual([
        [{ source: 'DOU' }],
        [{ source: 'JOBICO' }],
      ]);
      expect(process.exitCode).toBe(success ? undefined : 1);
    },
  );
  it('fails before creating a context on invalid arguments', async () => {
    args(...(mode === 'live' ? ['unsupported'] : []));
    await launch();
    await vi.waitFor(() => expect(console.error).toHaveBeenCalledOnce());
    expect(process.exitCode).toBe(1);
    expect(close).not.toHaveBeenCalled();
  });
});
