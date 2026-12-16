import { describe, expect, it } from 'vitest';

import { JobCategory } from '../enums/job.enums.js';

import { normalizeCategoryFromTitle } from './category.normalizer.js';

describe('normalizeCategoryFromTitle', () => {
  it.each([
    ['Junior Front End Developer', JobCategory.FRONTEND],
    ['Node.js Backend Developer', JobCategory.BACKEND],
    ['Full Stack Engineer (Python / Web3)', JobCategory.FULLSTACK],
    ['Web3 Frontend Developer', JobCategory.FRONTEND],
    ['Solidity Developer', JobCategory.BLOCKCHAIN],
    ['Blockchain Engineer', JobCategory.BLOCKCHAIN],
    ['Blockchain AML / KYC Specialist', JobCategory.OTHER],
    ['QA Fullstack Engineer', JobCategory.OTHER],
    ['React Native Developer', JobCategory.OTHER],
    ['Software Engineer', undefined],
  ])('normalizes "%s"', (title, expected) => {
    expect(normalizeCategoryFromTitle(title)).toBe(expected);
  });

  it.each([
    ['Full\u2011stack Developer (Java&JS)', JobCategory.FULLSTACK],
    ['Front\u2013end Developer', JobCategory.FRONTEND],
    ['Back\u2014end Developer', JobCategory.BACKEND],
  ])('normalizes Unicode title "%s"', (title, expected) => {
    expect(normalizeCategoryFromTitle(title)).toBe(expected);
  });

  describe('Category audit regressions', () => {
    it.each([
      'Technical Night Support (L1)',
      'Technical Consultant / Product Support Engineer',
      'Junior Technical Specialist (Binom / HTML / JS)',
      'Webflow Developer (Business Intelligence platform)',
      'Middle/Senior GAME MATHEMATICIAN',
      'Technical Integrator (Affiliate)',
      'Junior Copywriter (Web3)',
    ])('explicitly excludes "%s"', (title) => {
      expect(normalizeCategoryFromTitle(title)).toBe(JobCategory.OTHER);
    });

    it.each([
      ['Tech Specialist (Web / Infrastructure)', undefined],
      ['Strong Junior - Middle TypeScript Developer', undefined],
      ['Backend Integration Engineer', JobCategory.BACKEND],
      ['Technical Lead Frontend Developer', JobCategory.FRONTEND],
      ['Fullstack / DevOps Developer', JobCategory.FULLSTACK],
      ['Smart Contract Engineer', JobCategory.BLOCKCHAIN],
    ])('preserves category for "%s"', (title, expected) => {
      expect(normalizeCategoryFromTitle(title)).toBe(expected);
    });
  });

  describe('Educational program exclusions', () => {
    it.each([
      'Безкоштовна Академія Full-Stack від TenThousand',
      'Академія Fullstack',
      'Full-Stack Academy',
    ])('excludes educational program "%s"', (title) => {
      expect(normalizeCategoryFromTitle(title)).toBe(JobCategory.OTHER);
    });

    it.each([
      'Junior Full-Stack Developer',
      'Full-Stack Developer for an Academy',
    ])('preserves developer role "%s"', (title) => {
      expect(normalizeCategoryFromTitle(title)).toBe(JobCategory.FULLSTACK);
    });
  });
});
