import { describe, expect, it } from 'vitest';

import { hasSkillSetChanged } from './skill-set.js';

describe('hasSkillSetChanged', () => {
  it.each([
    [
      'identical skills',
      ['React', 'TypeScript'],
      ['React', 'TypeScript'],
      false,
    ],
    [
      'different order',
      ['React', 'TypeScript'],
      ['TypeScript', 'React'],
      false,
    ],
    ['empty skill sets', [], [], false],
    ['added skill', ['React'], ['React', 'TypeScript'], true],
    ['removed skill', ['React', 'TypeScript'], ['React'], true],
    ['replaced skill', ['React', 'JavaScript'], ['React', 'TypeScript'], true],
    ['removed all skills', ['React', 'TypeScript'], [], true],
    ['case-sensitive canonical names', ['React'], ['react'], true],
  ] as const)('handles %s', (_name, existing, incoming, expected) => {
    expect(hasSkillSetChanged(existing, incoming)).toBe(expected);
  });
});
