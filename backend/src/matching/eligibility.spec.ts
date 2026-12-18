import { expect, it } from 'vitest';
import { exclusionReason } from './eligibility.js';
import type { MatchingProfile } from './profile.js';
import { scoreVacancy } from './score.js';

const profile: MatchingProfile = {
  sharedSkills: ['JavaScript', 'TypeScript', 'Git', 'REST API'],
  tracks: [
    { role: 'FULLSTACK', experienceMonths: 8, skills: ['Node.js', 'React'] },
    { role: 'FRONTEND', experienceMonths: 11, skills: ['CSS'] },
  ],
};

it('does not treat tooling, APIs or a Web3 domain as a backend stack match', () => {
  const job = {
    title: 'Middle / Senior Backend Developer (Python / Ruby / PHP)',
    description:
      'Strong knowledge of Python, Ruby or PHP. Nice to have: Web3 and Git.',
    experienceYears: 3,
    seniority: 'SENIOR',
    category: 'BACKEND',
    location: null,
    workFormat: 'REMOTE',
    englishLevel: 'B2',
    skills: ['Git', 'REST API', 'Ruby', 'Python', 'PHP', 'WebSockets'].map(
      (name) => ({ name }),
    ),
  } as const;
  expect(scoreVacancy(job, profile).matchDetails.exclusionReason).toBe(
    'experience',
  );
  expect(
    scoreVacancy({ ...job, experienceYears: null }, profile).matchDetails
      .exclusionReason,
  ).toBe('stack');
  expect(
    scoreVacancy(
      { ...job, title: 'Frontend developer', experienceYears: null },
      profile,
    ).matchDetails.exclusionReason,
  ).toBe('seniority');
  expect(
    scoreVacancy({ ...job, title: 'QA Automation Engineer (JS)' }, profile)
      .matchDetails.exclusionReason,
  ).toBe('occupation');
});

it.each([
  ['Full-Stack Developer (Python or TypeScript)', null],
  ['Junior React Developer (Python API)', null],
  ['Java Developer', 'stack'],
  ['Golang Developer', 'stack'],
  ['Python Developer for the next generation of tools', 'stack'],
  ['Next.js Developer', null],
  ['NestJS Developer', null],
  ['Angular Developer', null],
  ['Vue.js Developer', null],
  ['Junior Backend Developer', null],
  ['Developer (C# / .NET)', 'stack'],
  ['Developer (Ruby on Rails)', 'stack'],
  ['Developer (C++)', 'stack'],
])(
  'checks explicit stack families and alternatives for %s',
  (title, reason) => {
    expect(
      exclusionReason({ title, experienceYears: null }, profile, [], []),
    ).toBe(reason);
  },
);

it('distinguishes required primary technologies from optional skills and supporting tools', () => {
  const job = { title: 'Backend Engineer', experienceYears: null };
  const tags = [
    { skill: 'php', priority: 'required' },
    { skill: 'git', priority: 'required' },
  ];
  expect(exclusionReason(job, profile, tags, [])).toBe('stack');
  expect(
    exclusionReason(
      { ...job, title: 'Python Developer' },
      profile,
      [{ skill: 'javascript', priority: 'required' }],
      [],
    ),
  ).toBe('stack');
  expect(
    exclusionReason(
      job,
      profile,
      [...tags, { skill: 'node.js', priority: 'required' }],
      [],
    ),
  ).toBeNull();
  expect(
    exclusionReason(
      job,
      profile,
      [{ skill: 'php', priority: 'preferred' }],
      [],
    ),
  ).toBeNull();
  expect(
    exclusionReason(
      job,
      { sharedSkills: [], tracks: [{ role: 'BACKEND', skills: ['Git'] }] },
      tags,
      [],
    ),
  ).toBeNull();
});

it('allows a one-year stretch, missing experience and mixed seniority ranges', () => {
  const job = { title: 'Developer', experienceYears: 2 };
  const boundary: MatchingProfile = {
    sharedSkills: [],
    tracks: [{ role: 'FRONTEND', skills: ['React'], experienceMonths: 12 }],
  };
  expect(exclusionReason(job, boundary, [], ['JUNIOR', 'MIDDLE'])).toBeNull();
  expect(exclusionReason(job, profile, [], [])).toBe('experience');
  expect(
    exclusionReason(
      job,
      {
        sharedSkills: [],
        tracks: [{ role: 'FULLSTACK', skills: ['TypeScript'] }],
      },
      [],
      ['SENIOR'],
    ),
  ).toBeNull();
  expect(
    exclusionReason(
      job,
      {
        sharedSkills: [],
        tracks: [
          { role: 'FULLSTACK', skills: ['TypeScript'], experienceMonths: 36 },
        ],
      },
      [],
      ['SENIOR'],
    ),
  ).toBeNull();
  expect(exclusionReason(job, boundary, [], ['LEAD'])).toBe('seniority');
});
