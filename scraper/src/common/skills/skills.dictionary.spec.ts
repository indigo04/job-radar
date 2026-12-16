import { describe, expect, it } from 'vitest';

import { SKILLS_DICTIONARY } from './skills.dictionary.js';
import { SKILL_CONTEXT_RULES } from './skill-context.js';
import {
  CONTEXTUAL_ALIAS_RULES,
  validateContextualAlias,
} from './contextual-alias.js';

const canonicalNames = [...new Set(SKILLS_DICTIONARY.map(({ name }) => name))];

const canonicalNameSet = new Set(canonicalNames);

const rawMatchers = SKILLS_DICTIONARY.map(({ name, pattern }) => ({
  name,
  pattern: new RegExp(pattern.source, pattern.flags.replace(/[gy]/g, '')),
}));

function getFullMatchNames(input: string): string[] {
  const names = new Set<string>();

  for (const { name, pattern } of rawMatchers) {
    const match = pattern.exec(input);

    if (match && match.index === 0 && match[0] === input) {
      names.add(name);
    }
  }

  return [...names].sort();
}

describe('Skills dictionary integrity', () => {
  describe('Canonical names', () => {
    it('contains valid non-empty canonical names', () => {
      expect(SKILLS_DICTIONARY.length).toBeGreaterThan(0);

      const errors: string[] = [];

      for (const { name } of SKILLS_DICTIONARY) {
        if (
          !name ||
          name !== name.trim() ||
          /[\t\r\n]/u.test(name) ||
          name !== name.normalize('NFKC')
        ) {
          errors.push(`Invalid canonical name: ${JSON.stringify(name)}`);
        }
      }

      expect(errors).toEqual([]);
    });

    it('does not contain conflicting canonical name casing', () => {
      const namesByNormalizedKey = new Map<string, string>();

      const errors: string[] = [];

      for (const name of canonicalNames) {
        const key = name.normalize('NFKC').toLowerCase();

        const existing = namesByNormalizedKey.get(key);

        if (existing && existing !== name) {
          errors.push(`Conflicting names: "${existing}" and "${name}"`);
        }

        namesByNormalizedKey.set(key, name);
      }

      expect(errors).toEqual([]);
    });

    it('uses valid numeric priorities', () => {
      const errors: string[] = [];

      for (const { name, priority } of SKILLS_DICTIONARY) {
        if (priority !== undefined && !Number.isFinite(priority)) {
          errors.push(`Invalid priority for "${name}": ${priority}`);
        }
      }

      expect(errors).toEqual([]);
    });
  });

  describe('Regular expression integrity', () => {
    it('uses global Unicode patterns without sticky matching', () => {
      const errors: string[] = [];

      for (const { name, pattern } of SKILLS_DICTIONARY) {
        if (!pattern.global || !pattern.unicode || pattern.sticky) {
          errors.push(`Invalid flags for "${name}": ${pattern.flags}`);
        }
      }

      expect(errors).toEqual([]);
    });

    it('does not contain duplicate regular expressions', () => {
      const registeredPatterns = new Map<string, string>();

      const errors: string[] = [];

      for (const { name, pattern } of SKILLS_DICTIONARY) {
        const key = JSON.stringify([pattern.source, pattern.flags]);

        const existing = registeredPatterns.get(key);

        if (existing !== undefined) {
          errors.push(
            `Duplicate pattern: "${existing}" and "${name}" ` +
              `(${pattern.toString()})`,
          );
        }

        registeredPatterns.set(key, name);
      }

      expect(errors).toEqual([]);
    });

    it('does not produce zero-length matches', () => {
      const samples = [
        '',
        ' ',
        'a',
        '123',
        'JS',
        'TypeScript',
        'React, Node.js, PostgreSQL',
        'Український текст',
        'Ж',
        '_',
        '.',
        '-',
      ];

      const errors: string[] = [];

      for (const { name, pattern } of SKILLS_DICTIONARY) {
        for (const sample of samples) {
          const flags = pattern.global ? pattern.flags : `${pattern.flags}g`;

          const regex = new RegExp(pattern.source, flags);

          for (const match of sample.matchAll(regex)) {
            if (match[0].length === 0) {
              errors.push(
                `"${name}" produced an empty match ` +
                  `in ${JSON.stringify(sample)}`,
              );
            }
          }
        }
      }

      expect(errors).toEqual([]);
    });
  });

  describe('Canonical name coverage and collisions', () => {
    it('can fully match every canonical name', () => {
      const errors: string[] = [];

      for (const name of canonicalNames) {
        const matches = getFullMatchNames(name);

        if (!matches.includes(name)) {
          errors.push(`Canonical name "${name}" cannot match itself`);
        }
      }

      expect(errors).toEqual([]);
    });

    it('does not assign canonical names to multiple technologies', () => {
      const errors: string[] = [];

      for (const name of canonicalNames) {
        const matches = getFullMatchNames(name);

        const conflictingNames = matches.filter((match) => match !== name);

        if (conflictingNames.length > 0) {
          errors.push(`"${name}" also matches: ` + conflictingNames.join(', '));
        }
      }

      expect(errors).toEqual([]);
    });
  });

  describe('Context rule integrity', () => {
    it('defines negative context rules only for registered technologies', () => {
      const errors: string[] = [];

      for (const [name, rule] of Object.entries(SKILL_CONTEXT_RULES)) {
        if (!canonicalNameSet.has(name)) {
          errors.push(`Negative context rule has unknown skill: "${name}"`);
        }

        if (!rule) {
          errors.push(`Missing negative context rule for "${name}"`);
        }
      }

      expect(errors).toEqual([]);
    });

    it('defines positive context aliases for registered technologies without collisions', () => {
      const errors: string[] = [];

      for (const [name, rule] of Object.entries(CONTEXTUAL_ALIAS_RULES)) {
        if (!canonicalNameSet.has(name)) {
          errors.push(`Positive context rule has unknown skill: "${name}"`);
        }

        if (!rule) {
          errors.push(`Missing positive context rule for "${name}"`);

          continue;
        }

        const variants = [
          rule.alias,
          rule.alias.toUpperCase(),
          rule.alias.toLowerCase(),
        ];

        const matchedNames = new Set<string>();

        for (const variant of variants) {
          for (const match of getFullMatchNames(variant)) {
            matchedNames.add(match);
          }
        }

        if (!matchedNames.has(name)) {
          errors.push(
            `Context alias "${rule.alias}" ` + `cannot match "${name}"`,
          );
        }

        const conflicts = [...matchedNames].filter((match) => match !== name);

        if (conflicts.length > 0) {
          errors.push(
            `Context alias "${rule.alias}" for "${name}" ` +
              `also matches: ${conflicts.join(', ')}`,
          );
        }
      }

      expect(errors).toEqual([]);
    });

    it('does not use stateful regular expressions in context rules', () => {
      const errors: string[] = [];

      function checkPattern(label: string, pattern: RegExp | undefined): void {
        if (pattern && (pattern.global || pattern.sticky)) {
          errors.push(`${label} uses stateful flags: ${pattern.flags}`);
        }
      }

      for (const [name, rule] of Object.entries(SKILL_CONTEXT_RULES)) {
        if (!rule) continue;

        checkPattern(`${name}.ambiguousMatch`, rule.ambiguousMatch);

        if (rule.before) {
          rule.before.forEach((pattern, index) => {
            checkPattern(`${name}.before[${index}]`, pattern);
          });
        }

        if (rule.after) {
          rule.after.forEach((pattern, index) => {
            checkPattern(`${name}.after[${index}]`, pattern);
          });
        }
      }

      for (const [name, rule] of Object.entries(CONTEXTUAL_ALIAS_RULES)) {
        if (!rule) continue;

        checkPattern(`${name}.technicalAfter`, rule.technicalAfter);

        checkPattern(`${name}.technicalBefore`, rule.technicalBefore);

        checkPattern(`${name}.rejectBefore`, rule.rejectBefore);

        checkPattern(`${name}.rejectAfter`, rule.rejectAfter);

        checkPattern(`${name}.related.before`, rule.related.before);

        checkPattern(`${name}.related.after`, rule.related.after);

        checkPattern(
          `${name}.related.beforeParenthesis`,
          rule.related.beforeParenthesis,
        );

        checkPattern(
          `${name}.related.afterParenthesis`,
          rule.related.afterParenthesis,
        );
      }

      expect(errors).toEqual([]);
    });

    it('rejects ambiguous contextual aliases without technical context', () => {
      const errors: string[] = [];

      for (const [name, rule] of Object.entries(CONTEXTUAL_ALIAS_RULES)) {
        if (!rule) continue;

        const alias = rule.alias;

        const result = validateContextualAlias(name, alias, 0, alias);

        if (result !== false) {
          errors.push(
            `Alias "${alias}" for "${name}" ` +
              `was not rejected without context`,
          );
        }
      }

      expect(errors).toEqual([]);
    });
  });
});
