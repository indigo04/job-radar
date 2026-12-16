import { describe, expect, it } from 'vitest';
import { normalizeText } from './normalize-text.js';

describe('normalizeText', () => {
  it.each([
    ['Full\u2010stack', 'Full-stack'],
    ['Full\u2011stack', 'Full-stack'],
    ['Full\u2012stack', 'Full-stack'],
    ['Full\u2013stack', 'Full-stack'],
    ['Full\u2014stack', 'Full-stack'],
    ['Full\u2015stack', 'Full-stack'],
    ['Full\u2212stack', 'Full-stack'],
  ])('normalizes hyphen in "%s"', (input, expected) => {
    expect(normalizeText(input)).toBe(expected);
  });

  it('removes soft hyphens', () => {
    expect(normalizeText('Java\u00ADScript')).toBe('JavaScript');
  });

  it('normalizes non-breaking spaces', () => {
    expect(normalizeText('Full\u00A0Stack')).toBe('Full Stack');
  });

  it('removes redundant whitespace', () => {
    expect(normalizeText('  Full    Stack   Developer  ')).toBe(
      'Full Stack Developer',
    );
  });

  it('preserves line breaks', () => {
    expect(normalizeText('Requirements:\n  React\n  TypeScript')).toBe(
      'Requirements:\nReact\nTypeScript',
    );
  });

  it('normalizes Windows line endings', () => {
    expect(normalizeText('React\r\nTypeScript')).toBe('React\nTypeScript');
  });

  it('normalizes full-width characters', () => {
    expect(normalizeText('Ｒｅａｃｔ')).toBe('React');
  });

  it('handles an empty string', () => {
    expect(normalizeText('')).toBe('');
  });

  it('preserves already normalized text', () => {
    expect(normalizeText('Junior Full-stack Developer')).toBe(
      'Junior Full-stack Developer',
    );
  });

  it('normalizes Ukrainian apostrophes', () => {
    expect(normalizeText('обов\u2019язковий')).toBe("обов'язковий");
  });
});
