import { describe, expect, it } from 'vitest';

import { Currency } from '../enums/job.enums.js';

import { normalizeSalary } from './salary.normalizer.js';

describe('normalizeSalary', () => {
  it.each([
    [
      '$400–800',
      {
        salaryMin: 400,
        salaryMax: 800,
        currency: Currency.USD,
      },
    ],
    [
      '$1500',
      {
        salaryMin: 1500,
        salaryMax: 1500,
        currency: Currency.USD,
      },
    ],
    [
      'до $1000',
      {
        salaryMax: 1000,
        currency: Currency.USD,
      },
    ],
    [
      'від $500',
      {
        salaryMin: 500,
        currency: Currency.USD,
      },
    ],
    [
      '€1000–2000',
      {
        salaryMin: 1000,
        salaryMax: 2000,
        currency: Currency.EUR,
      },
    ],
    [
      '25 000–40 000 грн',
      {
        salaryMin: 25000,
        salaryMax: 40000,
        currency: Currency.UAH,
      },
    ],
    [
      '40000 UAH',
      {
        salaryMin: 40000,
        salaryMax: 40000,
        currency: Currency.UAH,
      },
    ],
    [
      '25\u00a0000 грн',
      {
        salaryMin: 25000,
        salaryMax: 25000,
        currency: Currency.UAH,
      },
    ],
    [
      'from 1000 USD',
      {
        salaryMin: 1000,
        currency: Currency.USD,
      },
    ],
    [
      'up to 2000 EUR',
      {
        salaryMax: 2000,
        currency: Currency.EUR,
      },
    ],
  ])('normalizes %s', (input, expected) => {
    expect(normalizeSalary(input)).toEqual(expected);
  });

  it.each([
    undefined,
    'За домовленістю',
    '$2000–1000',
    '$25/hour',
    '$1000–€2000',
  ])('rejects unsupported salary: %s', (input) => {
    expect(normalizeSalary(input)).toEqual({});
  });

  it('normalizes salary range with Unicode hyphen', () => {
    expect(normalizeSalary('$400\u2011800')).toEqual({
      salaryMin: 400,
      salaryMax: 800,
      currency: Currency.USD,
    });
  });
});
