import { describe, expect, it } from 'vitest';
import { validateContextualAlias } from './contextual-alias.js';

describe('validateContextualAlias', () => {
  describe('Positive technical context', () => {
    it.each([
      ['NestJS', 'Nest', 'Nest framework'],
      ['NestJS', 'Nest', 'Node.js (Nest)'],
      ['NestJS', 'Nest', 'Node.js and Nest'],
      ['NestJS', 'Nest', 'Nest, TypeScript'],

      ['Node.js', 'Node', 'Node runtime'],
      ['Node.js', 'Node', 'Node and Express'],
      ['Node.js', 'Node', 'Express / Node'],
      ['Node.js', 'Node', 'Node (NestJS)'],

      ['Next.js', 'Next', 'Next framework'],
      ['Next.js', 'Next', 'React (Next)'],
      ['Next.js', 'Next', 'Next + React'],
      ['Next.js', 'Next', 'React та Next'],
    ])('accepts %s: %s in "%s"', (skill, match, text) => {
      expect(
        validateContextualAlias(skill, match, text.indexOf(match), text),
      ).toBe(true);
    });
  });

  describe('Negative or insufficient context', () => {
    it.each([
      ['NestJS', 'Nest', 'Nest'],
      ['NestJS', 'Nest', 'Google Nest, PostgreSQL'],
      ['NestJS', 'Nest', 'Node.js and Nest thermostat'],
      ['NestJS', 'nest', 'Bird nest, TypeScript'],

      ['Node.js', 'Node', 'Node'],
      ['Node.js', 'node', 'Blockchain node, TypeScript'],
      ['Node.js', 'node', 'Network node and Express'],
      ['Node.js', 'Node', 'Node and Express delivery'],

      ['Next.js', 'Next', 'Next'],
      ['Next.js', 'Next', 'React and Next steps'],
      ['Next.js', 'Next', 'React developer. Next week'],
      ['Next.js', 'Next', 'Next, React to feedback'],
    ])('rejects %s: %s in "%s"', (skill, match, text) => {
      expect(
        validateContextualAlias(skill, match, text.indexOf(match), text),
      ).toBe(false);
    });
  });

  describe('Standard aliases bypass contextual validation', () => {
    it.each([
      ['NestJS', 'NestJS'],
      ['Node.js', 'Node.js'],
      ['Next.js', 'Next.js'],
      ['React', 'React'],
    ])('returns undefined for %s: %s', (skill, match) => {
      expect(validateContextualAlias(skill, match, 0, match)).toBeUndefined();
    });
  });

  describe('Programming language and runtime context', () => {
    it.each([
      ['C', 'C', 'C programming'],
      ['C', 'C', 'Embedded C'],
      ['C', 'C', 'Written in C'],
      ['C', 'C', 'C/C++'],

      ['Bun', 'Bun', 'Bun runtime'],
      ['Bun', 'Bun', 'Node.js and Bun'],
      ['Bun', 'Bun', 'Bun with Deno'],
      ['Bun', 'Bun', 'JavaScript runtime Bun'],
    ])('accepts contextual alias %s in "%s" (%s)', (skill, match, text) => {
      expect(
        validateContextualAlias(skill, match, text.indexOf(match), text),
      ).toBe(true);
    });

    it.each([
      ['C', 'C', 'C'],
      ['C', 'C', 'Vitamin C'],
      ['C', 'C', 'Grade C'],
      ['C', 'C', 'C-level executive'],

      ['Bun', 'Bun', 'Bun'],
      ['Bun', 'bun', 'Hot bun'],
      ['Bun', 'Bun', 'Bun recipe'],
      ['Bun', 'Bun', 'Bun hairstyle'],
    ])('rejects ambiguous alias %s in "%s" (%s)', (skill, match, text) => {
      expect(
        validateContextualAlias(skill, match, text.indexOf(match), text),
      ).toBe(false);
    });

    it('bypasses contextual validation for Bun.sh', () => {
      expect(
        validateContextualAlias('Bun', 'Bun.sh', 0, 'Bun.sh'),
      ).toBeUndefined();
    });
  });
});
