import { expect, it } from 'vitest';
import { locationEligibility } from './location.js';
import { profileSchema, type MatchingProfile } from './profile.js';
import { scoreVacancy } from './score.js';

it.each([
  [['REMOTE'], null, '', 1, 'remote'],
  [[], null, 'Fully remote role', 1, 'remote'],
  [
    ['REMOTE'],
    'Remote (Poland)',
    '',
    0,
    'local-only-or-relocation-unavailable',
  ],
  [
    ['OFFICE'],
    null,
    'No relocation',
    0,
    'local-only-or-relocation-unavailable',
  ],
  [[], null, 'No relocation', null, 'location-to-confirm'],
  [
    [],
    'Berlin, Germany',
    'Full-time, on-site at our office in Berlin-Schöneberg.',
    0,
    'local-only-or-relocation-unavailable',
  ],
  [[], null, 'Office-based position or remote from Ukraine.', 1, 'remote'],
  [
    [],
    null,
    'Optional on-site events at our office.',
    null,
    'location-to-confirm',
  ],
  [[], null, 'This role is on-site. Relocation available.', 1, 'relocation'],
  [
    ['REMOTE'],
    null,
    'On-site only.',
    0,
    'local-only-or-relocation-unavailable',
  ],
  [
    ['REMOTE'],
    null,
    'Робота тільки з офісу.',
    0,
    'local-only-or-relocation-unavailable',
  ],
  [
    ['REMOTE'],
    null,
    'No remote, no relocation',
    0,
    'local-only-or-relocation-unavailable',
  ],
  [['HYBRID'], 'Warsaw', 'Relocation assistance available', 1, 'relocation'],
  [['OFFICE'], null, 'Можлива релокація до Праги', 1, 'relocation'],
  [
    ['OFFICE'],
    null,
    'Компанія покриває витрати на переїзд до Києва для роботи в офісі.',
    1,
    'relocation',
  ],
  [
    ['OFFICE'],
    null,
    'Компанія не покриває витрати на переїзд до Києва.',
    0,
    'local-only-or-relocation-unavailable',
  ],
  [['REMOTE'], 'Remote within Europe', '', null, 'remote-region-to-confirm'],
  [
    ['REMOTE'],
    'Remote',
    'Must already reside in Poland',
    0,
    'local-only-or-relocation-unavailable',
  ],
  [
    ['OFFICE'],
    null,
    'Local candidates only',
    0,
    'local-only-or-relocation-unavailable',
  ],
  [
    [],
    'Selangor',
    'Open to candidates based in Malaysia only and office-based in Kuala Lumpur. We support remote and in-office collaboration.',
    0,
    'local-only-or-relocation-unavailable',
  ],
  [
    ['REMOTE'],
    null,
    'Open to applicants based in New Zealand only.',
    0,
    'local-only-or-relocation-unavailable',
  ],
  [
    ['OFFICE'],
    null,
    'Candidates based in Malaysia may apply. Relocation assistance available.',
    1,
    'relocation',
  ],
  [
    ['OFFICE'],
    null,
    'No relocation support',
    0,
    'local-only-or-relocation-unavailable',
  ],
  [
    ['REMOTE'],
    null,
    'No remote work',
    0,
    'local-only-or-relocation-unavailable',
  ],
  [[], null, '', null, 'location-to-confirm'],
  [['OFFICE'], 'Kyiv', '', 0, 'local-only-or-relocation-unavailable'],
] as const)(
  'assesses formats %j, location %s and wording %s',
  (formats, location, description, fit, reason) => {
    expect(locationEligibility([...formats], location, description)).toEqual({
      fit,
      reason,
    });
  },
);

const job = {
  title: 'Frontend Developer',
  description: 'Advanced TypeScript required',
  englishLevel: 'B1',
  skills: [{ name: 'TypeScript' }],
  category: 'FRONTEND',
  seniority: 'UNKNOWN',
  location: null,
  experienceYears: null,
  workFormat: 'REMOTE',
} as const;
const profile: MatchingProfile = {
  sharedSkills: [{ name: 'TS', level: 'intermediate' }],
  tracks: [{ role: 'FRONTEND', skills: ['CSS'] }],
  english: 'B1',
  locationPolicy: 'REMOTE_OR_RELOCATION',
};

it('rescoring reflects edits, aliases, shared levels and unknown proficiency', () => {
  const vacancy = { ...job, skills: [...job.skills] };
  const initial = scoreVacancy(vacancy, profile);
  expect(initial.matchDetails.criteria).toMatchObject({
    work: { points: 10 },
    english: { points: 10 },
    skills: { points: 0 },
  });
  const edited = profileSchema.parse({
    ...profile,
    tracks: [
      { role: 'FRONTEND', skills: [{ name: 'TypeScript', level: 'advanced' }] },
    ],
  });
  expect(scoreVacancy(vacancy, edited).matchScore - initial.matchScore).toBe(
    40,
  );
  const ungraded = {
    ...profile,
    sharedSkills: ['TS'],
    workFormats: ['OFFICE'] as ['OFFICE'],
  };
  expect(scoreVacancy(vacancy, ungraded).matchDetails.criteria).toMatchObject({
    work: { points: 0 },
    skills: { points: 20 },
  });
  expect(
    scoreVacancy({ ...vacancy, description: '', englishLevel: 'B2' }, profile)
      .matchDetails.criteria,
  ).toMatchObject({ english: { points: 0 }, skills: { points: 40 } });
  expect(() =>
    profileSchema.parse({
      ...profile,
      sharedSkills: [{ name: 'React', level: 'typo' }],
    }),
  ).toThrow();
});

it('keeps an unknown office arrangement open when both format and mobility are specified', () => {
  const result = scoreVacancy(
    { ...job, skills: [], location: 'Relocation', workFormat: 'UNKNOWN' },
    { ...profile, workFormats: ['OFFICE'] },
  );
  expect(result.matchDetails.criteria.work.assessed).toBe(false);
  expect(result.matchDetails.locationReason).toBe('relocation');
});

it('applies one explicit proficiency to every assigned role without leaking skills to unrelated roles', () => {
  const vacancy = { ...job, skills: [...job.skills] };
  const tracks = [
    { role: 'FRONTEND', skills: ['TypeScript'] },
    {
      role: 'FULLSTACK',
      skills: [
        { name: 'TS', level: 'advanced' },
        { name: 'typescript', level: 'basic' },
      ],
    },
    { role: 'BLOCKCHAIN', skills: ['Solidity'] },
  ] satisfies MatchingProfile['tracks'];
  const result = scoreVacancy(vacancy, { sharedSkills: [], tracks });
  expect(result.matchDetails.role).toBe('FRONTEND');
  expect(result.matchDetails.skills[0]).toMatchObject({
    level: 'advanced',
    matched: true,
    fit: 1,
  });
  const scores = new Map(
    result.matchDetails.tracks.map((track) => [track.role, track.score]),
  );
  expect(scores.get('FULLSTACK')! - scores.get('BLOCKCHAIN')!).toBe(40);
  const reversed = scoreVacancy(vacancy, {
    sharedSkills: [],
    tracks: [...tracks].reverse(),
  });
  expect(reversed.matchDetails.skills).toEqual(result.matchDetails.skills);
});

it('honors one explicit global level, including deliberate downgrades, without assigning orphaned names', () => {
  const vacancy = { ...job, skills: [...job.skills] };
  const saved = profileSchema.parse({
    sharedSkills: [],
    skillLevels: { TypeScript: 'basic', React: 'expert' },
    tracks: [{ role: 'FRONTEND', skills: [{ name: 'TS', level: 'expert' }] }],
  });
  expect(scoreVacancy(vacancy, saved).matchDetails.skills[0]).toMatchObject({
    level: 'basic',
    fit: 0,
  });
  expect(
    scoreVacancy({ ...vacancy, skills: [{ name: 'React' }] }, saved)
      .matchDetails.skills[0],
  ).toMatchObject({ matched: false, level: null });
  expect(
    profileSchema.safeParse({ ...saved, skillLevels: { CSS: 'high' } }).success,
  ).toBe(false);
});

it.each([
  [
    'Poland, Warsaw',
    'This role is remote and can be executed in any location in Poland.',
  ],
  ['Remote', 'Remote only for Poland'],
  ['Remote', 'US residents only'],
  ['New York', 'Must be authorized to work in the U.S. without sponsorship.'],
  ['Remote', 'U.S. citizenship or permanent residency is required.'],
  ['Remote', 'Віддалено лише з Польщі'],
  ['Країни ЄС', 'Remote work'],
  ['Remote', 'Remote only within the EU.'],
  ['Remote', 'Remote from Poland only. No relocation support.'],
])('hides a restricted role before ranking: %s %s', (location, description) => {
  const result = scoreVacancy(
    { ...job, skills: [...job.skills], location, description },
    profile,
  );
  expect(result.matchDetails.exclusionReason).toBe('location');
  expect(result.matchDetails.criteria.work.points).toBe(0);
});
it.each([
  'Remote from Poland or Ukraine',
  'Remote worldwide, offices in Poland',
  'Work remotely for US clients',
  'Open to candidates based in Ukraine only',
  'Remote within the EU or Ukraine',
  'Remote from Poland. Relocation support is available.',
])('keeps compatible options: %s', (description) => {
  expect(locationEligibility(['REMOTE'], null, description).fit).toBe(1);
});

it('scores one frontend framework and database choice and keeps a missing library visible', () => {
  const candidate: MatchingProfile = {
    sharedSkills: [],
    tracks: [
      {
        role: 'FULLSTACK',
        experienceMonths: 12,
        skills: ['React', 'Node.js', 'PostgreSQL', 'Docker'],
      },
    ],
  };
  const listing = {
    ...job,
    category: 'FULLSTACK',
    title: 'Full-Stack Developer',
    experienceYears: 1,
    skills: [
      'node.js',
      'React',
      'Angular',
      'Vue.js',
      'SQL',
      'Docker',
      'Kafka',
      'Jira',
      'MongoDB',
    ].map((name) => ({ name })),
    description:
      'Requirements: • At least 1 year with Node.js and a modern frontend framework (React, Vue.js, Angular, etc.); • SQL or NoSQL databases. Nice to have: • Docker • Kafka • Jira • MongoDB • Pixi.js',
  } as const;
  const result = scoreVacancy(listing, candidate);
  expect(result.matchDetails.criteria.experience.points).toBe(20);
  expect(result.matchDetails.criteria.skills.points).toBeGreaterThanOrEqual(32);
  expect(result.matchDetails.exclusionReason).toBeNull();
  const skills = result.matchDetails.skills;
  expect(skills.filter((t) => ['angular', 'vue.js'].includes(t.skill))).toEqual(
    [],
  );
  for (const skill of ['node.js', 'react', 'sql', 'docker'])
    expect(skills).toContainEqual(
      expect.objectContaining({ skill, matched: true }),
    );
  expect(skills).toContainEqual(
    expect.objectContaining({
      skill: 'pixi.js',
      matched: false,
      priority: 'preferred',
    }),
  );
});
