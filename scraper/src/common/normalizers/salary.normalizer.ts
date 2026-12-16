import { Currency } from '../enums/job.enums.js';
import { normalizeText } from '../utils/normalize-text.js';

/** Optional bounds and their shared currency in the original units. */
export interface NormalizedSalary {
  salaryMin?: number;
  salaryMax?: number;
  currency?: Currency;
}

/**
 * Parse fixed amounts, ranges and one-sided limits with a single currency. Reject
 * ambiguous or nonfinite values.
 */
export function normalizeSalary(text?: string): NormalizedSalary {
  if (!text?.trim()) return {};

  const value = normalizeText(text).toLowerCase();

  const currencies: Currency[] = [];

  if (/\$|\busd\b/.test(value)) {
    currencies.push(Currency.USD);
  }

  if (/€|\beur\b/.test(value)) {
    currencies.push(Currency.EUR);
  }

  if (/₴|\buah\b|грн/.test(value)) {
    currencies.push(Currency.UAH);
  }

  if (currencies.length !== 1) {
    return {};
  }

  const currency = currencies[0];

  const amount = String.raw`(?:\d{1,3}(?: \d{3})+|\d+)(?:[.,]\d{1,2})?`;

  const cleaned = value
    .replace(/\$|€|₴|\busd\b|\beur\b|\buah\b|грн\.?/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const toNumber = (input: string): number =>
    Number(input.replace(/\s/g, '').replace(',', '.'));

  const isValidAmount = (amount: number): boolean =>
    Number.isFinite(amount) && amount >= 0;

  const range = cleaned.match(new RegExp(`^(${amount})\\s*-\\s*(${amount})$`));

  if (range) {
    const salaryMin = toNumber(range[1]);
    const salaryMax = toNumber(range[2]);

    if (
      !Number.isFinite(salaryMin) ||
      !Number.isFinite(salaryMax) ||
      salaryMin > salaryMax
    ) {
      return {};
    }

    return { salaryMin, salaryMax, currency };
  }

  const min = cleaned.match(new RegExp(`^(?:від|from)\\s+(${amount})$`));

  if (min) {
    const salaryMin = toNumber(min[1]);

    if (!isValidAmount(salaryMin)) {
      return {};
    }

    return {
      salaryMin: salaryMin,
      currency,
    };
  }

  const max = cleaned.match(new RegExp(`^(?:до|up to)\\s+(${amount})$`));

  if (max) {
    const salaryMax = toNumber(max[1]);

    if (!isValidAmount(salaryMax)) {
      return {};
    }

    return {
      salaryMax: salaryMax,
      currency,
    };
  }

  const fixed = cleaned.match(new RegExp(`^(${amount})$`));

  if (fixed) {
    const salary = toNumber(fixed[1]);

    if (!isValidAmount(salary)) {
      return {};
    }

    return {
      salaryMin: salary,
      salaryMax: salary,
      currency,
    };
  }

  return {};
}
