import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, readdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { JobSource, Currency } from '../common/enums/job.enums.js';
import { normalizedJobSchema } from '../common/schemas/normalized-job.schema.js';
import { AdapterDiagnosticsService } from './adapter-diagnostics.service.js';
import { OfflineDiagnosticsService } from './offline-diagnostics.service.js';

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'jobradar-reports-'));
  vi.spyOn(process, 'cwd').mockReturnValue(directory);
  vi.spyOn(console, 'table').mockImplementation(() => {});
  vi.spyOn(console, 'dir').mockImplementation(() => {});
});
afterEach(async () => {
  vi.restoreAllMocks();
  await rm(directory, { recursive: true, force: true });
});
const job = normalizedJobSchema.parse({
  source: JobSource.DOU,
  externalId: '1',
  title: 'Dev',
  description: 'Build',
  company: 'Co',
  url: 'https://example.org',
  skills: ['TS', 'JS', 'CSS'],
});
const adapter = {
  source: JobSource.DOU,
  fetchJobs: vi.fn(async () => [] as string[]),
  normalizeJob(id: string) {
    if (id === 'invalid') throw new Error('invalid');
    if (id === 'unknown') throw 'unknown';
    return id === '1'
      ? {
          ...job,
          experienceYears: 0,
          salaryMin: 0,
          salaryMax: 200,
          currency: Currency.USD,
        }
      : { ...job, externalId: id, skills: ['TS'] };
  },
};
async function report(name: string) {
  const root = join(directory, 'diagnostics');
  const [run] = await readdir(root);
  return JSON.parse(
    await readFile(join(root, run, 'dou-' + name + '.json'), 'utf8'),
  ) as unknown;
}
async function replay(raw: unknown, previous: unknown) {
  await writeFile(join(directory, 'dou-raw.json'), JSON.stringify(raw));
  await writeFile(
    join(directory, 'dou-normalized.json'),
    JSON.stringify(previous),
  );
  return new OfflineDiagnosticsService(directory).run(adapter);
}
describe('Diagnostics reports', () => {
  it('writes counts, distributions and both failures before rejecting', async () => {
    adapter.fetchJobs.mockResolvedValueOnce([
      '1',
      '2',
      '2',
      'invalid',
      'unknown',
    ]);
    await expect(new AdapterDiagnosticsService().run(adapter)).rejects.toThrow(
      '2 normalization failures',
    );
    expect(await report('summary')).toMatchObject({
      counts: { raw: 5, normalized: 3, failed: 2, duplicateExternalIds: 1 },
      distribution: { currency: { USD: 1, MISSING: 2 } },
      fieldCoverage: { salary: { present: 1, missing: 2, percentage: 33.33 } },
      topSkills: [
        { skill: 'TS', count: 3 },
        { skill: 'CSS', count: 1 },
        { skill: 'JS', count: 1 },
      ],
    });
    expect(await report('failures')).toEqual([
      { index: 3, error: 'invalid', rawJob: 'invalid' },
      { index: 4, error: 'unknown', rawJob: 'unknown' },
    ]);
    expect(await report('raw')).toEqual(['1', '2', '2', 'invalid', 'unknown']);
  });
  it('handles empty live results', async () => {
    await new AdapterDiagnosticsService().run(adapter);
    expect(await report('summary')).toMatchObject({
      fieldCoverage: { salary: { percentage: null } },
      topSkills: [],
    });
  });
  it('replays an empty snapshot without dividing by zero', async () => {
    await replay([], []);
    expect(await report('summary')).toMatchObject({
      experience: { before: { percentage: null }, after: { percentage: null } },
    });
  });
  it('reports fields added or removed and preserves zero experience', async () => {
    await replay(
      ['1', '2', '3'],
      [
        { ...job, title: 'Old', location: 'Kyiv' },
        { ...job, title: 'Old', externalId: '2' },
        adapter.normalizeJob('3'),
      ],
    );
    expect(await report('summary')).toMatchObject({
      counts: { changed: 2, unchanged: 1 },
      fieldChanges: { title: 2, location: 1 },
      experience: { changed: 1 },
    });
    expect(await report('experience-changes')).toMatchObject([
      { externalId: '1', before: null, after: 0 },
    ]);
    expect(await report('changes')).toMatchObject([
      {
        changes: expect.arrayContaining([
          { field: 'location', before: 'Kyiv', after: null },
        ]),
      },
      { externalId: '2' },
    ]);
  });
  it('retains evidence of lost, new and rejected jobs on failure', async () => {
    await expect(replay(['2', 'invalid', 'unknown'], [job])).rejects.toThrow(
      'Unexpected normalization',
    );
    expect(await report('added')).toMatchObject([{ externalId: '2' }]);
    expect(await report('missing')).toEqual([job]);
    expect(await report('failures')).toMatchObject([
      { error: 'invalid' },
      { error: 'unknown' },
    ]);
  });
  it('rejects duplicate IDs and malformed files', async () => {
    await expect(replay(['1', '1'], [])).rejects.toThrow(
      'Duplicate externalId',
    );
    await expect(replay({}, [])).rejects.toThrow('Invalid diagnostics');
    await expect(replay([], {})).rejects.toThrow('Invalid diagnostics');
  });
});
