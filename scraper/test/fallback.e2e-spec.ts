import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';

/** The compiled fallback should exit cleanly without touching either public site. */
it('shares one registry read and skips fresh and disabled providers', async () => {
  const calls: string[] = [];
  const server = createServer((req, res) => {
    calls.push(req.method + ' ' + req.url);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({
        sources: ['DJINNI', 'DOU'].map((name) => ({
          name,
          baseUrl: 'https://example.com',
          isEnabled: name === 'DJINNI',
          lastSuccessAt: name === 'DJINNI' ? new Date().toISOString() : null,
          lastAttemptAt: null,
        })),
      }),
    );
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address() as import('node:net').AddressInfo;
    const { stdout } = await promisify(execFile)(
      process.execPath,
      ['dist/main.js', 'fallback'],
      {
        env: {
          ...process.env,
          API_URL: 'http://127.0.0.1:' + address.port + '/api/v1',
          INTERNAL_API_KEY: 'b'.repeat(64),
          SCRAPER_ENABLED_SOURCES: 'DJINNI,DOU',
          SCRAPER_SCHEDULER_ENABLED: 'false',
          NO_COLOR: '1',
        },
      },
    );
    expect(calls).toEqual(['GET /api/v1/internal/sources']);
    expect(stdout).toContain('FRESH');
    expect(stdout).toContain('DISABLED');
    expect(stdout).not.toContain('b'.repeat(64));
  } finally {
    server.close();
  }
});
