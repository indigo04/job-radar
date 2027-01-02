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
  ['Full-Stack Developer (.NET + React)', 'stack'],
  ['React + Node.js Developer', null],
  ['Програміст BAS', 'stack'],
  ['RPA Розробник (UiPath)', 'stack'],
  ['Frontend Engineer (Pixi.js)', null],
  ['Node.js Developer (UiPath integration)', null],
  ['Розробник BAF', 'stack'],
  ['Програміст 1С:Підприємство', 'stack'],
  ['1C / BAS Developer', 'stack'],
  ['Node.js Developer (BAS integration)', null],
  ['JavaScript Developer for BaaS', null],
  ['Developer (Firebase)', null],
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

it.each([
  [
    'React Native Developer',
    'Must have\n1+ year commercial React Native experience',
    'stack',
  ],
  [
    'React Native Mobile Developer (Expo / TypeScript)',
    "Обов'язковий практичний досвід саме з React Native.",
    'stack',
  ],
  [
    'Junior Developer',
    'Commercial experience with React Native is required.',
    'stack',
  ],
  [
    'React Native Engineer',
    'Комерційний досвід роботи з React Native.',
    'stack',
  ],
  ['Mobile Developer', 'Must have experience with React Native.', 'stack'],
  [
    'Frontend Developer',
    'Nice to have: commercial React Native experience.',
    null,
  ],
  ['React Developer', 'React Native experience is not required.', null],
  ['Frontend Developer', 'React or React Native experience required.', null],
  ['React Developer', 'We also have a React Native team.', null],
  ['React Developer', 'No prior React Native experience required.', null],
  [
    'React Developer',
    'Must have React, working alongside a React Native team.',
    null,
  ],
  [
    'React Developer',
    'Professional experience in React Native is a bonus.',
    null,
  ],
  ['Frontend Developer', 'Будемо раді досвіду з React Native.', null],
])(
  'checks mobile experience separately for %s — %s',
  (title, description, expected) => {
    const job = { title, description, experienceYears: null };
    expect(exclusionReason(job, profile, [], [])).toBe(expected);
    expect(
      exclusionReason(
        job,
        {
          ...profile,
          sharedSkills: [...profile.sharedSkills, 'React Native'],
        },
        [],
        [],
      ),
    ).toBeNull();
  },
);

it('accepts an explicit UiPath skill for automation roles', () => {
  const job = { title: 'RPA Розробник (UiPath)', experienceYears: null };
  expect(
    exclusionReason(
      job,
      {
        ...profile,
        sharedSkills: [...profile.sharedSkills, 'UiPath'],
      },
      [],
      [],
    ),
  ).toBeNull();
});

it('excludes a remote BAS job despite neutral points and follows explicit profile changes', () => {
  const vacancy: Parameters<typeof scoreVacancy>[0] = {
    title: 'Програміст BAS',
    description:
      'Розробка конфігурацій BAS на платформі BAF. Віддалена робота.',
    category: 'OTHER',
    seniority: 'UNKNOWN',
    englishLevel: 'UNKNOWN',
    experienceYears: null,
    workFormat: 'REMOTE',
    location: 'Київ',
    skills: [],
  };
  const assessed = scoreVacancy(vacancy, {
    ...profile,
    workFormats: ['REMOTE'],
  });
  expect(assessed.matchScore).toBe(55);
  expect(assessed.matchDetails.exclusionReason).toBe('stack');
  expect(
    scoreVacancy(vacancy, {
      ...profile,
      sharedSkills: [...profile.sharedSkills, 'BAF'],
    }).matchDetails.exclusionReason,
  ).toBeNull();
  expect(
    scoreVacancy({ ...vacancy, title: 'Node.js Developer' }, profile)
      .matchDetails.exclusionReason,
  ).toBeNull();
});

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

it.each([
  ['Python is mandatory. React on the frontend.', 'stack'],
  ['Experience with Ruby or Node.js required', null],
  ['Must have TypeScript. Python integration is preferred.', null],
  ['React and Pixi.js required.', null],
])(
  'distinguishes a mandatory second language from an optional library: %s',
  (description, reason) => {
    expect(
      exclusionReason(
        { title: 'React Developer', experienceYears: null, description },
        profile,
        [],
        [],
      ),
    ).toBe(reason);
  },
);

it('excludes Siebel specialization despite preferred web tools at the experience boundary', () => {
  const annual = {
    ...profile,
    tracks: profile.tracks.map((track) => ({ ...track, experienceMonths: 12 })),
  };
  const job = {
    title: 'Siebel CRM Developer',
    experienceYears: 2,
    description:
      'Досвід комерційної розробки з Oracle Siebel CRM від 2-3 років. Бажані вимоги: JavaScript, CSS.',
  };
  const tags = [
    { skill: 'JavaScript', priority: 'preferred' },
    { skill: 'REST', priority: 'required' },
  ];
  expect(exclusionReason({ ...job, description: '' }, annual, tags, [])).toBe(
    'stack',
  );
  expect(
    exclusionReason({ ...job, title: 'CRM Developer' }, annual, tags, []),
  ).toBe('stack');
  expect(
    exclusionReason(
      job,
      { ...annual, sharedSkills: ['Oracle Siebel CRM'] },
      tags,
      [],
    ),
  ).toBeNull();
  expect(
    exclusionReason(
      {
        ...job,
        title: 'React Developer (Siebel integration)',
        description:
          'Build a CRM integration. Commercial experience with Siebel is a bonus.',
      },
      annual,
      tags,
      [],
    ),
  ).toBeNull();
});
