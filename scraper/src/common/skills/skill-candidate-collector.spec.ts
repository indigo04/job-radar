import { describe, expect, it } from 'vitest';
import { collectSkillCandidates } from './skill-candidate-collector.js';
import { createSkillPattern } from './skill-pattern.js';
import type { SkillDefinition } from './skills.dictionary.js';

describe('collectSkillCandidates', () => {
  describe('Basic candidate collection', () => {
    it('returns no candidates for empty text', () => {
      expect(collectSkillCandidates('')).toEqual([]);
    });

    it('returns no candidates for unrelated text', () => {
      expect(collectSkillCandidates('Welcome to our company')).toEqual([]);
    });

    it('collects candidate with correct positions', () => {
      const dictionary: SkillDefinition[] = [
        {
          name: 'React',
          pattern: createSkillPattern('react'),
        },
      ];

      expect(
        collectSkillCandidates('Experience with React', dictionary),
      ).toEqual([
        {
          name: 'React',
          match: 'React',
          start: 16,
          end: 21,
          priority: 0,
        },
      ]);
    });

    it('preserves original matched casing', () => {
      expect(collectSkillCandidates('rEaCt')).toEqual([
        {
          name: 'React',
          match: 'rEaCt',
          start: 0,
          end: 5,
          priority: 0,
        },
      ]);
    });
  });

  describe('Overlapping candidates', () => {
    it('collects both general and specific technologies', () => {
      const candidates = collectSkillCandidates('Redux Saga');

      expect(candidates).toHaveLength(2);

      expect(candidates).toEqual(
        expect.arrayContaining([
          {
            name: 'Redux',
            match: 'Redux',
            start: 0,
            end: 5,
            priority: 0,
          },
          {
            name: 'Redux Saga',
            match: 'Redux Saga',
            start: 0,
            end: 10,
            priority: 0,
          },
        ]),
      );
    });

    it('preserves independent occurrences of the same skill', () => {
      const candidates = collectSkillCandidates('Redux Saga and Redux');

      expect(candidates).toHaveLength(3);

      const reduxCandidates = candidates.filter(
        (candidate) => candidate.name === 'Redux',
      );

      expect(
        reduxCandidates.map(({ start, end }) => ({
          start,
          end,
        })),
      ).toEqual([
        { start: 0, end: 5 },
        { start: 15, end: 20 },
      ]);
    });

    it('does not create artificial matches', () => {
      const candidates = collectSkillCandidates('React JavaScript Native');

      expect(candidates.map(({ name }) => name).sort()).toEqual([
        'JavaScript',
        'React',
      ]);
    });

    it('does not deduplicate repeated occurrences', () => {
      const candidates = collectSkillCandidates('React, React');

      expect(candidates).toHaveLength(2);

      expect(candidates.map(({ start }) => start)).toEqual([0, 7]);
    });
  });

  describe('Context validation', () => {
    it('rejects candidates with invalid context', () => {
      expect(collectSkillCandidates('React to feedback')).toEqual([]);
    });

    it('preserves valid occurrences after invalid ones', () => {
      const text = 'React to feedback. Experience with React.';

      const candidates = collectSkillCandidates(text);

      expect(candidates).toEqual([
        {
          name: 'React',
          match: 'React',
          start: text.lastIndexOf('React'),
          end: text.lastIndexOf('React') + 5,
          priority: 0,
        },
      ]);
    });

    it('validates contextual aliases using original text', () => {
      const candidates = collectSkillCandidates('Node.js (Nest)');

      expect(candidates.map(({ name }) => name).sort()).toEqual([
        'NestJS',
        'Node.js',
      ]);
    });

    it('rejects contextual aliases without evidence', () => {
      expect(collectSkillCandidates('Nest')).toEqual([]);
    });
  });

  describe('Dictionary and RegExp isolation', () => {
    it('preserves explicitly configured priority', () => {
      const dictionary: SkillDefinition[] = [
        {
          name: 'React',
          pattern: createSkillPattern('react'),
          priority: 100,
        },
      ];

      const candidates = collectSkillCandidates('React', dictionary);

      expect(candidates[0]?.priority).toBe(100);
    });

    it('does not depend on or mutate pattern lastIndex', () => {
      const pattern = createSkillPattern('react');

      pattern.lastIndex = 100;

      const dictionary: SkillDefinition[] = [
        {
          name: 'React',
          pattern,
        },
      ];

      expect(collectSkillCandidates('React', dictionary)).toHaveLength(1);

      expect(pattern.lastIndex).toBe(100);

      expect(collectSkillCandidates('React', dictionary)).toHaveLength(1);
    });

    it('handles patterns containing capturing groups', () => {
      const dictionary: SkillDefinition[] = [
        {
          name: 'React',
          pattern: /(React)/gi,
        },
      ];

      expect(collectSkillCandidates('Use React', dictionary)).toEqual([
        {
          name: 'React',
          match: 'React',
          start: 4,
          end: 9,
          priority: 0,
        },
      ]);
    });

    it('supports non-global dictionary patterns', () => {
      const dictionary: SkillDefinition[] = [
        {
          name: 'React',
          pattern: /React/i,
        },
      ];

      expect(collectSkillCandidates('React, React', dictionary)).toHaveLength(
        2,
      );
    });

    it('ignores zero-length matches', () => {
      const dictionary: SkillDefinition[] = [
        {
          name: 'Invalid skill',
          pattern: /(?=React)/g,
        },
      ];

      expect(collectSkillCandidates('React', dictionary)).toEqual([]);
    });
  });

  describe('Unicode positions', () => {
    it('preserves valid UTF-16 string offsets', () => {
      const text = '🧪 React';

      const candidates = collectSkillCandidates(text);

      expect(candidates).toEqual([
        {
          name: 'React',
          match: 'React',
          start: 3,
          end: 8,
          priority: 0,
        },
      ]);

      for (const candidate of candidates) {
        expect(text.slice(candidate.start, candidate.end)).toBe(
          candidate.match,
        );
      }
    });
  });

  describe('Malformed compound boundaries', () => {
    it('rejects partial candidates from malformed suffixes', () => {
      expect(collectSkillCandidates('React.jsЖ')).toEqual([]);
    });

    it('rejects orphaned suffix candidates', () => {
      expect(collectSkillCandidates('ЖNode-JS')).toEqual([]);
    });

    it('preserves independent occurrences of the same skill', () => {
      const text = 'React.jsЖ and React';

      expect(collectSkillCandidates(text)).toEqual([
        {
          name: 'React',
          match: 'React',
          start: text.lastIndexOf('React'),
          end: text.lastIndexOf('React') + 5,
          priority: 0,
        },
      ]);
    });

    it('preserves independent generic aliases', () => {
      const text = 'ЖNode-JS and JS';

      expect(collectSkillCandidates(text)).toEqual([
        {
          name: 'JavaScript',
          match: 'JS',
          start: text.lastIndexOf('JS'),
          end: text.lastIndexOf('JS') + 2,
          priority: 0,
        },
      ]);
    });
  });
});
