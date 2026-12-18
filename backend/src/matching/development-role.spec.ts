import { expect, it } from 'vitest';
import { allowsDevelopmentRole } from './development-role.js';

it.each([
  'Sales Manager (SEO/GEO) — Fintech, Crypto, SaaS, Web3',
  'Junior Growth & Digital Marketing Specialist (Web3 & Digital Products)',
  'Sales Team Lead (Influencer Marketing) - Fintech, SaaS, Web3',
  'Strong Junior Automation QA Engineer (JS)',
  'QA Automation Engineer (AI-assisted testing)',
  'Trainee AQA (JavaScript)',
  'Manual QA (Web/Backend)',
  'SDET (TypeScript)',
  'QA Developer (JS)',
  'Business Developer (Web3)',
  'Software Engineer in Test',
  'Тестувальник автоматизованих систем',
  'Full-Stack Marketer',
  'Менеджер з продажу Web3 продуктів',
  'Blockchain AML / KYC Specialist (On-Chain Analysis)',
  'Web3 AML/KYC Analyst',
  'KYC Expert',
  'Crypto Compliance Officer',
  'Керівник відділу продажів',
  'Content Creator, Web3 and AI',
])('excludes an unrelated occupation despite domain keywords: %s', (title) => {
  expect(allowsDevelopmentRole(title)).toBe(false);
});

it.each([
  'Frontend Developer for a Digital Marketing platform',
  'Software Engineer (sales manager tools)',
  'Розробник платформи для маркетингу',
  'Salesforce Developer',
  'TypeScript Developer for QA tools',
  'Full-Stack Engineer (Python / Web3 experience MUST HAVE)',
  'Technical Specialist (Binom / HTML / JS)',
  'Solidity Engineer',
  'Blockchain Developer (AML / KYC tools)',
])('preserves engineering and ambiguous titles: %s', (title) => {
  expect(allowsDevelopmentRole(title)).toBe(true);
});
