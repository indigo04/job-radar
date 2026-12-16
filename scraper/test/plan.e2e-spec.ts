import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

describe('Built scraper CLI', () => {
  it('reports a local plan without credentials or network requests', () => {
    const output = execFileSync(process.execPath, ['dist/main.js', 'plan'], {
      encoding: 'utf8',
      env: {
        ...process.env,
        SCRAPER_SCHEDULER_ENABLED: 'false',
        SCRAPER_ENABLED_SOURCES: 'DOU',
        INTERNAL_API_KEY: '',
        NO_COLOR: '1',
      },
    });
    expect(output).toContain('SCRAPER PLAN');
    expect(output).toContain("enabledSources: [ 'DOU' ]");
    expect(output).toContain('networkRequests: false');
    expect(output).toContain('schedulerEnabled: false');
  });
});
