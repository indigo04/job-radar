/** Djinni search terms, experience bands, page cap and request pacing. */
export const DJINNI_CONFIG = {
  baseUrl: 'https://djinni.co',

  keywords: [
    'JavaScript',
    'TypeScript',
    'React',
    'Next.js',
    'Node.js',
    'NestJS',
    'Frontend',
    'Fullstack',
    'Full-stack',
    'Backend',
    'Solidity',
    'Blockchain',
    'Web3',
  ],

  experienceLevels: ['no_exp', '1y', '2y'],

  workFormats: ['remote'],

  sortBy: 'date',

  maxPages: 5,

  requestDelayMs: 2000,
} as const;