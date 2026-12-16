/** Optional category and free-text filters for a DOU search. */
export interface DouSearchQuery {
  category?: string;
  search?: string;
}

/** DOU query combinations, experience bands, remote preference and throttle interval. */
export const DOU_CONFIG = {
  baseUrl: 'https://jobs.dou.ua',

  queries: [
    { category: 'Front End' },
    { category: 'Node.js' },
    { category: 'Blockchain' },

    { search: 'Fullstack' },
    { search: 'Solidity' },
    { search: 'Web3' },
    { search: 'JavaScript' },
  ] satisfies DouSearchQuery[],

  experienceLevels: ['0-1', '1-3'],

  remote: true,

  requestDelayMs: 2000,
} as const;
