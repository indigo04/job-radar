import { expect, it } from 'vitest';
import {
  alternatives,
  databaseMatch,
  preferredWeight,
} from './alternatives.js';

const tags = ['angular', 'vue.js', 'react'].map((skill) => ({
  skill,
  weight: 3,
  priority: 'required',
}));
it('counts a single gap for an unmatched choice and keeps cumulative requirements', () => {
  expect(alternatives('React or Vue.js or Angular', tags, new Set())).toEqual([
    tags[0],
  ]);
  expect(alternatives('React / Angular', tags, new Set(['react']))).toEqual(
    tags.slice(1),
  );
  for (const line of [
    'React and Vue',
    'React, Angular',
    'One of React and Angular',
    'A modern framework (React)',
    'One of ASP.NET or Spring',
  ])
    expect(alternatives(line, tags, new Set())).toEqual(tags);
  expect(
    preferredWeight([{ skill: 'git', weight: 1, priority: 'preferred' }]),
  ).toBe(1);
});
it('respects the actual database family when the employer does not offer a choice', () => {
  expect(databaseMatch('nosql', 'NoSQL', new Set(['postgresql']))).toBe(false);
  expect(databaseMatch('sql', 'SQL', new Set(['mongodb']))).toBe(false);
  expect(databaseMatch('nosql', 'NoSQL', new Set(['mongodb']))).toBe(true);
  expect(databaseMatch('sql', 'SQL or NoSQL', new Set(['mongodb']))).toBe(true);
});
