import { describe, expect, it } from 'vitest';
import { createSkillPattern } from './skill-pattern.js';

describe('createSkillPattern', () => {
  describe('Unicode boundaries', () => {
    it.each([
      'ReactЖ',
      'ЖReact',
      'ReactΩ',
      'ΩReact',
      'React漢',
      '漢React',
      'React\u0661',
      '\u0661React',
      'React\u0338',
      '\u0338React',
      'React123',
      '123React',
      'React_component',
      'my_React',
      'ReactNative',
      'myReact',
    ])('rejects embedded match "%s"', (input) => {
      const pattern = createSkillPattern('react');

      expect(pattern.test(input)).toBe(false);
    });

    it.each([
      'React',
      'react',
      'REACT',
      '(React)',
      '[React]',
      '{React}',
      'React,',
      'React.',
      'React!',
      'React?',
      'React/Node.js',
      'React + TypeScript',
      'React-Node.js',
      'React\nNode.js',
      'Досвід роботи з React',
    ])('accepts valid match "%s"', (input) => {
      const pattern = createSkillPattern('react');

      expect(pattern.test(input)).toBe(true);
    });
  });

  describe('Alternatives', () => {
    it.each([
      'PostgreSQL',
      'Postgres',
      'PSQL',
      '(PostgreSQL)',
      'Postgres,',
      'PSQL.',
    ])('accepts alias "%s"', (input) => {
      const pattern = createSkillPattern('postgresql|postgres|psql');

      expect(pattern.test(input)).toBe(true);
    });

    it.each([
      'PostgreSQLЖ',
      'ЖPostgreSQL',
      'PostgresЖ',
      'ЖPostgres',
      'PSQLЖ',
      'ЖPSQL',
    ])('rejects embedded alias "%s"', (input) => {
      const pattern = createSkillPattern('postgresql|postgres|psql');

      expect(pattern.test(input)).toBe(false);
    });
  });

  describe('Case sensitivity', () => {
    it.each([
      ['Go', true],
      ['go', false],
      ['GO', false],
      ['Golang', false],
      ['GoЖ', false],
      ['ЖGo', false],
      ['(Go)', true],
    ])('handles case-sensitive input "%s"', (input, expected) => {
      const pattern = createSkillPattern('Go', {
        caseSensitive: true,
      });

      expect(pattern.test(input)).toBe(expected);
    });
  });

  describe('Special characters', () => {
    it.each([
      ['C#', true],
      ['c#', true],
      ['(C#)', true],
      ['C#Ж', false],
      ['ЖC#', false],
      ['C##', false],
      ['C#+', false],
      ['C#123', false],
      ['C#_test', false],
    ])('handles C# input "%s"', (input, expected) => {
      const pattern = createSkillPattern('c#', {
        forbiddenAfter: '+#',
      });

      expect(pattern.test(input)).toBe(expected);
    });

    it.each([
      ['C++', true],
      ['c++', true],
      ['(C++)', true],
      ['C++Ж', false],
      ['ЖC++', false],
      ['C+++', false],
      ['C++123', false],
      ['C++_test', false],
    ])('handles C++ input "%s"', (input, expected) => {
      const pattern = createSkillPattern(String.raw`c\+\+`, {
        forbiddenAfter: '+',
      });

      expect(pattern.test(input)).toBe(expected);
    });

    it.each([
      ['.NET', true],
      ['.net', true],
      ['(.NET)', true],
      ['.NETЖ', false],
      ['Ж.NET', false],
      ['ASP.NET', false],
      ['example.net', false],
      ['.NETFramework', false],
      ['.NET123', false],
    ])('handles .NET input "%s"', (input, expected) => {
      const pattern = createSkillPattern(String.raw`\.net`);

      expect(pattern.test(input)).toBe(expected);
    });

    it('supports additional forbidden prefix characters', () => {
      const pattern = createSkillPattern('react', {
        forbiddenBefore: '@',
      });

      expect(pattern.test('@react')).toBe(false);
    });

    it('supports additional forbidden suffix characters', () => {
      const pattern = createSkillPattern('react', {
        forbiddenAfter: '@',
      });

      expect(pattern.test('react@')).toBe(false);
    });
  });

  describe('RegExp flags', () => {
    it('enables global matching', () => {
      expect(createSkillPattern('react').global).toBe(true);
    });

    it('enables Unicode mode', () => {
      expect(createSkillPattern('react').unicode).toBe(true);
    });

    it('ignores case by default', () => {
      expect(createSkillPattern('react').ignoreCase).toBe(true);
    });

    it('supports case-sensitive patterns', () => {
      expect(
        createSkillPattern('Go', {
          caseSensitive: true,
        }).ignoreCase,
      ).toBe(false);
    });

    it('matches multiple occurrences', () => {
      const pattern = createSkillPattern('react');

      expect('React, react, REACT'.match(pattern)).toEqual([
        'React',
        'react',
        'REACT',
      ]);
    });

    it('does not consume surrounding punctuation', () => {
      const pattern = createSkillPattern('react');

      expect('(React), [React]'.replace(pattern, 'SKILL')).toBe(
        '(SKILL), [SKILL]',
      );
    });
  });
});
