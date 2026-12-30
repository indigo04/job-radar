import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { OwnerAuthService } from '../auth/owner-auth.service.js';
import { ProfileController } from './profile.controller.js';
import { describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { archive } from './history.js';
import { MatchingService } from './matching.service.js';
import { scoreVacancy } from './score.js';
import { profileSchema, readProfile, type MatchingProfile } from './profile.js';

const sample = readProfile('matching-profile.example.json')!;
const job: Parameters<typeof scoreVacancy>[0] = {
  title: 'Developer',
  description: '',
  category: 'OTHER',
  location: null,
  seniority: 'UNKNOWN',
  workFormat: 'UNKNOWN',
  experienceYears: null,
  englishLevel: 'UNKNOWN',
  skills: [],
};

describe('matching profile and ranking', () => {
  it('validates configuration before accepting work and supports collection without a profile', () => {
    expect(readProfile(undefined)).toBeUndefined();
    expect(() => readProfile('missing-profile.json')).toThrow('ENOENT');
    expect(sample.tracks[0].role).toBe('FRONTEND');
    expect(() =>
      profileSchema.parse({
        ...sample,
        tracks: [...sample.tracks, ...sample.tracks],
      }),
    ).toThrow('Each role');
    expect(() =>
      profileSchema.parse({ ...sample, english: 'advanced' }),
    ).toThrow();
  });

  it('retains a wholly unknown vacancy with a neutral score and an explanation', () => {
    const result = scoreVacancy(job, {
      sharedSkills: [],
      tracks: [{ role: 'BACKEND', skills: ['C++'] }],
    });
    expect(result.matchScore).toBe(50);
    expect(result.matchDetails).toMatchObject({
      requiredYears: null,
      salaryReason: 'Pay period unavailable',
      experienceMonths: null,
      directions: [],
    });
    expect(
      Object.values(result.matchDetails.criteria).every(
        (criterion) => !criterion.assessed,
      ),
    ).toBe(true);
  });

  it('records AI development tools without treating them as an entire technology stack', () => {
    const profile = { ...sample, sharedSkills: ['OpenAI Codex', 'ChatGPT'] };
    const details = scoreVacancy(
      { ...job, description: 'We use Codex and ChatGPT.' },
      profile,
    ).matchDetails;
    expect(details.criteria.skills).toEqual({
      weight: 40,
      assessed: false,
      points: 20,
    });
    expect(
      details.skills.filter((tag) => tag.matched).map((tag) => tag.skill),
    ).toEqual(['chatgpt', 'codex']);
  });

  it('ranks each track with aliases, explicit skill priority, alternatives and CEFR', () => {
    const profile: MatchingProfile = {
      sharedSkills: ['ChatGPT', 'OpenAI Codex', 'JS'],
      english: 'B2',
      workFormats: ['REMOTE'],
      tracks: [
        { role: 'BLOCKCHAIN', skills: ['Solidity'] },
        {
          role: 'FRONTEND',
          experienceMonths: 12,
          skills: ['React.js', 'C++'],
          seniority: 'MIDDLE',
        },
      ],
    };
    const result = scoreVacancy(
      {
        ...job,
        title: 'Junior–Senior Front-end engineer at a Web3 company',
        category: 'BLOCKCHAIN',
        experienceYears: 1,
        description:
          'Requirements\nReact, C++\nPreferred:\nSolidity\nWe offer:\nChatGPT and Codex',
        skills: ['React', 'C++', 'JavaScript', 'Solidity'].map((name) => ({
          name,
        })),
        location: 'Hybrid or remote',
        workFormat: 'HYBRID',
        englishLevel: 'B2',
      },
      profile,
    );
    expect(result.matchDetails.role).toBe('FRONTEND');
    expect(result.matchDetails.formats).toEqual(['HYBRID', 'REMOTE']);
    expect(result.matchDetails.jobLevels).toEqual([
      'JUNIOR',
      'STRONG_JUNIOR',
      'MIDDLE',
      'SENIOR',
    ]);
    expect(result.matchDetails.tracks.map((track) => track.role)).toEqual([
      'FRONTEND',
      'BLOCKCHAIN',
    ]);
    expect(result.matchDetails.skills).toMatchObject([
      { skill: 'c++', priority: 'required', matched: true, weight: 3 },
      { skill: 'chatgpt', priority: 'listed', matched: true, weight: 2 },
      { skill: 'codex', priority: 'listed', matched: true, weight: 2 },
      { skill: 'javascript', priority: 'listed', matched: true, weight: 2 },
      { skill: 'react', priority: 'required', matched: true, weight: 3 },
      { skill: 'solidity', priority: 'preferred', matched: false, weight: 1 },
    ]);
    expect(result.matchScore).toBe(94);
    expect(result.matchDetails.criteria.experience.points).toBe(20);
    expect(result.matchDetails.criteria.english.points).toBe(10);
  });

  it('explains conflicting requirements, explicit mismatches, and absence of a language requirement', () => {
    const profile: MatchingProfile = {
      ...sample,
      english: 'B1',
      workFormats: ['REMOTE'],
      tracks: [{ ...sample.tracks[0], seniority: 'MIDDLE' }],
    };
    const vacancy = {
      ...job,
      category: 'BACKEND',
      seniority: 'SENIOR',
      workFormat: 'OFFICE',
      description: 'React required\nReact preferred\nCoderCodex',
      skills: [{ name: 'React' }],
      englishLevel: 'C1',
      experienceYears: 1,
    } as const;
    const details = scoreVacancy(
      { ...vacancy, skills: [...vacancy.skills] },
      profile,
    ).matchDetails;
    expect(details.skills).toMatchObject([
      { skill: 'react', priority: 'listed', matched: true, weight: 2 },
    ]);
    expect(details.criteria.experience.assessed).toBe(false);
    expect([
      details.criteria.role.points,
      details.criteria.english.points,
      details.criteria.work.points,
    ]).toEqual([0, 0, 0]);
    const strict = scoreVacancy(
      {
        ...job,
        title: 'Strong Junior / Mid Engineer',
        experienceYears: 2,
        englishLevel: 'NONE',
      },
      sample,
    );
    expect(strict.matchDetails.jobLevels).toEqual(['STRONG_JUNIOR', 'MIDDLE']);
    expect(strict.matchDetails.criteria.english.points).toBe(10);
    expect(strict.matchDetails.criteria.experience.points).toBe(0);
    expect(
      scoreVacancy({ ...job, seniority: 'MIDDLE' }, profile).matchDetails
        .criteria.experience.points,
    ).toBe(20);
  });
});

function setup(path?: string, initial = '') {
  const ownerProfile = {
    createMany: vi.fn(),
    findUniqueOrThrow: vi.fn(),
    updateMany: vi.fn(),
  };
  const tx = {
    ownerProfile,
    $queryRaw: vi.fn(),
    job: { findMany: vi.fn(), update: vi.fn() },
  };
  const db = {
    ownerProfile,
    source: { findMany: vi.fn().mockResolvedValue([{ id: 'source' }]) },
    $transaction: vi.fn((run: (client: typeof tx) => Promise<unknown>) =>
      run(tx),
    ),
  };
  const service = new MatchingService(
    new ConfigService<Record<string | symbol, unknown>>({
      MATCHING_PROFILE_PATH: path ?? '',
      MATCHING_PROFILE_JSON: initial,
    }),
    db as unknown as PrismaService,
  );
  return { tx, service, client: tx as unknown as Prisma.TransactionClient };
}

describe('matching persistence', () => {
  it('initializes once, rejects stale edits and scores against the durable profile', async () => {
    const { service, tx } = setup('missing.local.json', JSON.stringify(sample));
    await service.onModuleInit();
    const version = 'c'.repeat(64);
    expect(tx.ownerProfile.createMany).toHaveBeenCalledWith({
      data: [
        {
          id: 'owner',
          profile: sample,
          version: expect.stringMatching(/^[a-f0-9]{64}$/u),
        },
      ],
      skipDuplicates: true,
    });
    tx.ownerProfile.findUniqueOrThrow.mockResolvedValue({
      version,
      profile: sample,
    });
    await expect(service.currentProfile()).resolves.toEqual({
      version,
      profile: sample,
    });
    const profile = { ...sample, sharedSkills: ['Elixir'] };
    const vacancy = { ...job, id: 'one', skills: [{ name: 'Elixir' }] };
    tx.job.findMany.mockResolvedValue([vacancy]);
    tx.ownerProfile.findUniqueOrThrow
      .mockResolvedValueOnce({ version, profile: sample, history: [] })
      .mockResolvedValue({ version, profile, history: [] });
    tx.ownerProfile.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    const saved = await service.saveProfile(version, profile);
    expect(saved.version).not.toBe(version);
    expect(saved.rescored).toBe(true);
    expect(tx.ownerProfile.updateMany).toHaveBeenCalledWith({
      where: { id: 'owner', version },
      data: {
        version: saved.version,
        profile,
        history: [{ profile: sample, replacedAt: expect.any(String) }],
      },
    });
    const previous = tx.ownerProfile.updateMany.mock.calls[0][0].data.history;
    tx.ownerProfile.findUniqueOrThrow.mockResolvedValueOnce({
      history: previous,
    });
    expect(await service.history()).toEqual(previous);
    const data = scoreVacancy(vacancy, profile);
    expect(data).not.toEqual(scoreVacancy(vacancy, sample));
    expect(tx.job.update).toHaveBeenCalledWith({ where: { id: 'one' }, data });
    await expect(service.saveProfile(version, sample)).rejects.toThrow(
      'Reload',
    );
    expect(tx.job.update).toHaveBeenCalledTimes(1);
  });

  it('skips disabled or empty observations and requires configuration for manual rescoring', async () => {
    const disabled = setup();
    await disabled.service.onModuleInit();
    await disabled.service.scoreObserved(disabled.client, 's', ['job']);
    expect(disabled.tx.job.findMany).not.toHaveBeenCalled();
    await expect(disabled.service.rescore()).rejects.toThrow(
      'MATCHING_PROFILE_PATH',
    );
    const enabled = setup('matching-profile.example.json');
    await enabled.service.scoreObserved(enabled.client, 's', []);
    expect(enabled.tx.job.findMany).not.toHaveBeenCalled();
  });

  it('repairs stale explanations even when the numeric score matches and propagates write failures', async () => {
    const { service, tx, client } = setup('matching-profile.example.json');
    const data = scoreVacancy(job, sample);
    tx.job.findMany.mockResolvedValue([
      { ...job, id: '1', ...data },
      { ...job, id: '2', matchScore: data.matchScore, matchDetails: {} },
    ]);
    await service.scoreObserved(client, 's', ['a', 'b']);
    expect(tx.job.findMany.mock.calls[0][0].where).toEqual({
      sourceId: 's',
      externalId: { in: ['a', 'b'] },
    });
    expect(tx.job.update.mock.calls).toEqual([[{ where: { id: '2' }, data }]]);
    tx.job.update.mockRejectedValue(new Error('write failed'));
    await expect(
      service.scoreObserved(client, 's', ['a', 'b']),
    ).rejects.toThrow('write failed');
  });

  it('locks each source page and resumes strictly after the last visited ID', async () => {
    const { service, tx } = setup('matching-profile.example.json');
    const data = scoreVacancy(job, sample);
    tx.job.findMany
      .mockResolvedValueOnce(
        Array.from({ length: 100 }, (_, i) => ({
          ...job,
          ...data,
          id: String(i).padStart(3, '0'),
        })),
      )
      .mockResolvedValueOnce([{ ...job, id: '100', matchScore: null }]);
    expect(await service.rescore()).toEqual({ examined: 101, updated: 1 });
    expect(tx.$queryRaw).toHaveBeenCalledTimes(2);
    expect(tx.job.findMany.mock.calls[1][0].where).toEqual({
      sourceId: 'source',
      id: { gt: '099' },
    });
    expect(tx.job.update).toHaveBeenCalledWith({ where: { id: '100' }, data });
  });
});

describe('owner profile editing', () => {
  it('reports unavailable profiles and protects the example', async () => {
    await expect(setup().service.currentProfile()).rejects.toThrow(
      'No matching profile',
    );
    const { service } = setup('matching-profile.example.json');
    await expect(
      service.saveProfile((await service.currentProfile()).version, sample),
    ).rejects.toThrow('local profile');
  });

  it('validates the owner, origin and version, then saves atomically and supports retrying a failed rescore', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'jobradar-profile-'));
    const path = join(folder, 'profile.local.json');
    try {
      writeFileSync(path, JSON.stringify(sample));
      const { service, tx } = setup(path);
      const auth = { owner: vi.fn(), checkOrigin: vi.fn() };
      const api = new ProfileController(
        auth as unknown as OwnerAuthService,
        service,
      );
      const origin = 'https://owner.example';
      expect(await api.history('session')).toEqual([]);
      const initial = await api.get('session');
      expect(auth.owner).toHaveBeenCalledWith('session');
      expect(initial.profile).toEqual(sample);
      await expect(
        api.save('session', origin, { ...initial, profile: {} }),
      ).rejects.toThrow('Invalid matching profile');
      expect(auth.checkOrigin).toHaveBeenCalledWith(origin);
      expect(readProfile(path)).toEqual(sample);
      const profile = {
        ...sample,
        sharedSkills: [{ name: 'Testing', level: 'advanced' as const }],
      };
      tx.job.findMany.mockRejectedValueOnce(new Error('database unavailable'));
      const pending = service.saveProfile(initial.version, profile);
      await expect(
        service.saveProfile(initial.version, sample),
      ).rejects.toThrow('Reload');
      await expect(pending).resolves.toMatchObject({
        profile,
        rescored: false,
      });
      expect(readProfile(path)).toEqual(profile);
      await expect(api.save('session', origin, initial)).rejects.toThrow(
        'Reload',
      );
      const current = await api.get('session');
      expect(current.version).not.toBe(initial.version);
      tx.job.findMany.mockResolvedValue([]);
      await expect(api.save('session', origin, current)).resolves.toEqual({
        ...current,
        rescored: true,
      });
      expect(tx.job.findMany).toHaveBeenCalledTimes(2);
      const history = await api.history('session');
      expect(history).toEqual([
        { profile: sample, replacedAt: expect.any(String) },
      ]);
      const restored = await api.save('session', origin, {
        version: current.version,
        profile: history[0].profile,
      });
      expect(restored.profile).toEqual(sample);
      expect((await api.history('session'))[0].profile).toEqual(profile);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});

it('retains the latest twenty changes and rejects invalid historical profiles', () => {
  const old = Array.from({ length: 20 }, (_, i) => ({
    profile: sample,
    replacedAt: new Date(i).toISOString(),
  }));
  const recent = archive(old, sample, { ...sample, sharedSkills: ['Redis'] });
  expect(recent).toHaveLength(20);
  expect(recent.slice(1)).toEqual(old.slice(0, 19));
  expect(() => archive([{}], sample, sample)).toThrow();
});
