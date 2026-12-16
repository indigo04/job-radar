import { describe, expect, it } from 'vitest';

import type { SkillCandidate } from './skill-candidate.js';

import {
  hasSkillOverlap,
  resolveSkillOverlaps,
} from './skill-overlap-resolver.js';

import { collectSkillCandidates } from './skill-candidate-collector.js';

import { SKILLS_DICTIONARY } from './skills.dictionary.js';

function createCandidate(
  name: string,
  start: number,
  end: number,
  priority = 0,
): SkillCandidate {
  return {
    name,
    match: 'x'.repeat(end - start),
    start,
    end,
    priority,
  };
}

describe('hasSkillOverlap', () => {
  it.each([
    [0, 10, 2, 6, true],
    [2, 6, 0, 10, true],
    [0, 7, 4, 11, true],
    [4, 11, 0, 7, true],
    [0, 8, 0, 8, true],
    [0, 5, 5, 10, false],
    [5, 10, 0, 5, false],
    [0, 4, 7, 11, false],
    [7, 11, 0, 4, false],
    [0, 10, 0, 5, true],
    [0, 10, 5, 10, true],
    [0, 1, 1, 2, false],
  ])(
    'checks overlap between [%i, %i) and [%i, %i)',
    (firstStart, firstEnd, secondStart, secondEnd, expected) => {
      const first = createCandidate('First', firstStart, firstEnd);

      const second = createCandidate('Second', secondStart, secondEnd);

      expect(hasSkillOverlap(first, second)).toBe(expected);
    },
  );
});

describe('resolveSkillOverlaps', () => {
  describe('Basic resolution', () => {
    it('returns an empty array for empty input', () => {
      expect(resolveSkillOverlaps([])).toEqual([]);
    });

    it('preserves a single candidate', () => {
      const candidate = createCandidate('React', 0, 5);

      expect(resolveSkillOverlaps([candidate])).toEqual([candidate]);
    });

    it('preserves independent candidates', () => {
      const react = createCandidate('React', 0, 5);
      const redux = createCandidate('Redux', 7, 12);

      expect(resolveSkillOverlaps([react, redux])).toEqual([react, redux]);
    });

    it('preserves adjacent candidates', () => {
      const first = createCandidate('First', 0, 5);
      const second = createCandidate('Second', 5, 10);

      expect(resolveSkillOverlaps([first, second])).toEqual([first, second]);
    });
  });

  describe('Candidate specificity', () => {
    it('prefers a longer candidate', () => {
      const redux = createCandidate('Redux', 0, 5);

      const reduxSaga = createCandidate('Redux Saga', 0, 10);

      expect(resolveSkillOverlaps([redux, reduxSaga])).toEqual([reduxSaga]);
    });

    it('prefers the longer candidate regardless of input order', () => {
      const redux = createCandidate('Redux', 0, 5);

      const reduxSaga = createCandidate('Redux Saga', 0, 10);

      expect(resolveSkillOverlaps([reduxSaga, redux])).toEqual([reduxSaga]);
    });

    it('rejects candidates contained inside a longer match', () => {
      const framework = createCandidate('Django REST Framework', 0, 21);

      const django = createCandidate('Django', 0, 6);

      const rest = createCandidate('REST API', 7, 11);

      expect(resolveSkillOverlaps([django, rest, framework])).toEqual([
        framework,
      ]);
    });

    it('resolves partially overlapping candidates', () => {
      const shorter = createCandidate('Shorter', 0, 6);
      const longer = createCandidate('Longer', 3, 12);

      expect(resolveSkillOverlaps([shorter, longer])).toEqual([longer]);
    });
  });

  describe('Explicit priority', () => {
    it('prefers higher priority over match length', () => {
      const longer = createCandidate('Longer', 0, 12);
      const shorter = createCandidate('Shorter', 0, 5, 10);

      expect(resolveSkillOverlaps([longer, shorter])).toEqual([shorter]);
    });

    it('preserves independent candidates regardless of priority', () => {
      const first = createCandidate('First', 0, 5, 100);
      const second = createCandidate('Second', 8, 12, 0);

      expect(resolveSkillOverlaps([first, second])).toEqual([first, second]);
    });

    it('uses length when priorities are equal', () => {
      const shorter = createCandidate('Shorter', 0, 5, 10);
      const longer = createCandidate('Longer', 0, 10, 10);

      expect(resolveSkillOverlaps([shorter, longer])).toEqual([longer]);
    });
  });

  describe('Deterministic tie breaking', () => {
    it('prefers the earlier candidate when lengths and priorities match', () => {
      const first = createCandidate('First', 0, 5);
      const second = createCandidate('Second', 2, 7);

      expect(resolveSkillOverlaps([second, first])).toEqual([first]);
    });

    it('uses canonical name when ranges and priorities match', () => {
      const alpha = createCandidate('Alpha', 0, 5);
      const beta = createCandidate('Beta', 0, 5);

      expect(resolveSkillOverlaps([beta, alpha])).toEqual([alpha]);

      expect(resolveSkillOverlaps([alpha, beta])).toEqual([alpha]);
    });

    it('removes duplicate candidates with identical ranges', () => {
      const candidate = createCandidate('React', 0, 5);

      expect(resolveSkillOverlaps([candidate, { ...candidate }])).toEqual([
        candidate,
      ]);
    });
  });

  describe('Independent occurrences', () => {
    it('preserves a standalone skill outside a longer match', () => {
      const redux = createCandidate('Redux', 0, 5);

      const reduxSaga = createCandidate('Redux Saga', 0, 10);

      const standaloneRedux = createCandidate('Redux', 15, 20);

      expect(resolveSkillOverlaps([redux, standaloneRedux, reduxSaga])).toEqual(
        [reduxSaga, standaloneRedux],
      );
    });

    it('does not deduplicate independent mentions of the same skill', () => {
      const first = createCandidate('React', 0, 5);
      const second = createCandidate('React', 7, 12);

      expect(resolveSkillOverlaps([first, second])).toEqual([first, second]);
    });

    it('checks overlaps against accepted candidates only', () => {
      const first = createCandidate('First', 0, 6);
      const second = createCandidate('Second', 4, 10);
      const third = createCandidate('Third', 8, 14);

      expect(resolveSkillOverlaps([second, third, first])).toEqual([
        first,
        third,
      ]);
    });
  });

  describe('Immutability and output ordering', () => {
    it('does not mutate the input array', () => {
      const redux = createCandidate('Redux', 0, 5);

      const reduxSaga = createCandidate('Redux Saga', 0, 10);

      const candidates = Object.freeze([redux, reduxSaga]);

      expect(resolveSkillOverlaps(candidates)).toEqual([reduxSaga]);

      expect(candidates).toEqual([redux, reduxSaga]);
    });

    it('returns accepted candidates in text order', () => {
      const first = createCandidate('First', 0, 5);
      const second = createCandidate('Second', 7, 15);
      const third = createCandidate('Third', 17, 20);

      expect(resolveSkillOverlaps([third, second, first])).toEqual([
        first,
        second,
        third,
      ]);
    });
  });

  describe('Integration with SkillCandidateCollector', () => {
    it.each([
      ['Redux Saga', ['Redux Saga']],
      ['Redux Saga and Redux', ['Redux Saga', 'Redux']],
      ['React Native and React', ['React Native', 'React']],
      ['React Hook Form', ['React Hook Form']],
      [
        'Django REST Framework and REST API',
        ['Django REST Framework', 'REST API'],
      ],
      ['ASP.NET and .NET', ['ASP.NET', '.NET']],
      ['Tailwind CSS and CSS', ['Tailwind CSS', 'CSS']],
      ['Java Script and Java', ['JavaScript', 'Java']],
      ['Node JS and JS', ['Node.js', 'JavaScript']],
      ['React JavaScript Native', ['React', 'JavaScript']],
      ['Node.js (Nest)', ['Node.js', 'NestJS']],
      ['React (Next)', ['React', 'Next.js']],
    ])('resolves collected candidates in "%s"', (input, expected) => {
      const candidates = collectSkillCandidates(input);

      const resolved = resolveSkillOverlaps(candidates);

      expect(resolved.map(({ name }) => name)).toEqual(expected);
    });

    it('produces identical results with a reversed dictionary', () => {
      const text =
        'Redux Saga, React Native, ASP.NET, Tailwind CSS, Node.js (Nest)';

      const normal = resolveSkillOverlaps(
        collectSkillCandidates(text, SKILLS_DICTIONARY),
      );

      const reversed = resolveSkillOverlaps(
        collectSkillCandidates(text, [...SKILLS_DICTIONARY].reverse()),
      );

      expect(reversed).toEqual(normal);
    });
  });
});
