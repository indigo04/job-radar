import { extractEnglishWorkFormats } from './work-format/work-format-english.js';
import { extractUkrainianWorkFormats } from './work-format/work-format-ukrainian.js';
import { describe, it, expect } from 'vitest';
import { normalizeSalary } from '../normalizers/salary.normalizer.js';
import { extractSeniorityMatches } from '../normalizers/seniority.normalizer.js';
import { validateContextualAlias } from '../skills/contextual-alias.js';
import { extractDescriptionSeniorityCandidates } from './seniority/seniority-description.js';
import { ExperienceExtractor } from './experience/experience-extractor.service.js';
import { extractEnglishExperienceCandidates } from './experience/experience-english.js';
import { extractUkrainianExperienceCandidates } from './experience/experience-ukrainian.js';
import { EnglishExtractor } from './english/english-extractor.service.js';
import { EmploymentTypeExtractor } from './employment/employment-type-extractor.service.js';
import { WorkFormatExtractor } from './work-format/work-format-extractor.service.js';
import { extractAlternativeWorkFormats } from './work-format/work-format-alternatives.js';

describe('Boundary cases in vacancy text', () => {
  const huge = '9'.repeat(320);
  it('rejects numbers outside the finite range', () => {
    for (const prefix of ['from ', 'up to ', ''])
      expect(normalizeSalary(prefix + huge + ' USD')).toEqual({});
    expect(
      extractEnglishExperienceCandidates(huge + ' years of experience'),
    ).toEqual([]);
    expect(
      extractUkrainianExperienceCandidates(huge + ' років досвіду'),
    ).toEqual([]);
  });
  it('does not validate a contextual alias at the wrong offset', () => {
    expect(
      validateContextualAlias('Node.js', 'Node', 1, 'Node and TypeScript'),
    ).toBe(false);
  });
  it('ignores empty levels, negations, role context and malformed lists', () => {
    expect(extractSeniorityMatches('  ')).toEqual([]);
    for (const sentence of [
      'Seniority: not Junior',
      'Seniority: with Senior Engineers',
      'We are open to hiring all seniority levels [Junior]',
      'We are open to hiring all seniority levels [Junior/unknown]',
    ]) {
      expect(extractDescriptionSeniorityCandidates(sentence)).toEqual([]);
    }
  });
  it('does not strip unrelated notes between levels', () => {
    expect(new EnglishExtractor().extract('English B1 (speaking) to B2')).toBe(
      'UNKNOWN',
    );
  });
  it('merges repeated level sections and ignores incomplete headings', () => {
    const extractor = new ExperienceExtractor();
    expect(
      extractor.extract(
        'Requirements:\n:\nJunior Developer\nJunior:\n1 year of experience\nJunior:\n2 years of experience\nMiddle:\n4 years of experience',
      ),
    ).toBe(2);
  });
  it.each([
    'About the role',
    'About the position',
    'Job description',
    'Про вакансію',
    'Опис вакансії',
  ])('resumes reading job terms under %s', (heading) => {
    const section = 'Nice to have:\nOffice\nPart-time\n' + heading + ':\n';
    expect(new WorkFormatExtractor().extract('', section + 'Remote')).toBe(
      'REMOTE',
    );
    expect(
      new EmploymentTypeExtractor().extract('', section + 'Full-time'),
    ).toBe('FULL_TIME');
  });
  it('does not infer two workloads from repeated full-time labels', () => {
    const result = new EmploymentTypeExtractor().extractDetailed(
      'Developer',
      'Full / full-time',
    );
    expect(result.hasWorkloadAlternatives).toBe(false);
    expect(result.extractedWorkloads).not.toContain('PART_TIME');
  });
  it('rejects a missing format in a list', () => {
    expect(extractAlternativeWorkFormats('office / / remote')).toEqual([]);
  });
});

it('keeps recognized options when a line break interrupts a multiword label', () => {
  expect(extractEnglishWorkFormats('remote or on\nsite')).toEqual(['REMOTE']);
  expect(extractUkrainianWorkFormats('гібрид або з\nдому')).toEqual(['HYBRID']);
});
