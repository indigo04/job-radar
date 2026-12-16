import { describe, expect, it } from 'vitest';
import { normalizeSkillText } from './skill-text.normalizer.js';

describe('normalizeSkillText', () => {
  describe('Basic normalization', () => {
    it.each([
      ['', ''],
      ['   ', ''],
      ['  React  ', 'React'],
      ['React   Native', 'React Native'],
      ['Node\u2011js', 'Node-js'],
      ['ERC\u201120', 'ERC-20'],
      ['React\r\nNode.js', 'React\nNode.js'],
      ['Ｒｅａｃｔ', 'React'],
      ['Java\u00ADScript', 'JavaScript'],
    ])('normalizes "%s"', (input, expected) => {
      expect(normalizeSkillText(input)).toBe(expected);
    });
  });

  describe('Cyrillic homoglyph normalization', () => {
    it.each([
      ['\u0421laude Code', 'Claude Code'],
      ['Re\u0430ct', 'React'],
      ['N\u043Ede.js', 'Node.js'],
      ['TypeS\u0441ript', 'TypeScript'],
      ['J\u0430vaScript', 'JavaScript'],
      ['\u0420ython', 'Python'],
      ['\u0410ngular', 'Angular'],
      ['\u0415xpress', 'Express'],
      ['D\u043Ecker', 'Docker'],
      ['P\u043EstgreSQL', 'PostgreSQL'],
      ['\u0420HP', 'PHP'],
      ['\u0421SS', 'CSS'],
      ['HTM\u041B', 'HTM\u041B'],
      ['V\u0456te', 'Vite'],
      ['\u0422ypeScript', 'TypeScript'],
      ['\u041Dardhat', 'Hardhat'],
      ['\u041Aubernetes', 'Kubernetes'],
      ['\u041CongoDB', 'MongoDB'],
      ['\u0412lockchain', 'Blockchain'],
      ['\u0425ML', 'XML'],
    ])('normalizes mixed token "%s"', (input, expected) => {
      expect(normalizeSkillText(input)).toBe(expected);
    });
  });

  describe('Ukrainian text preservation', () => {
    it.each([
      'Досвід роботи з технологіями',
      'Розробка вебзастосунків',
      'Сучасні технології',
      'Працюємо віддалено',
      'Знання баз даних',
      'Київ, Львів, Одеса',
      'Комерційний досвід',
      'React та Node.js',
      'Досвід роботи з PostgreSQL',
      'Розробка на TypeScript',
    ])('preserves "%s"', (input) => {
      expect(normalizeSkillText(input)).toBe(input);
    });
  });

  describe('Mixed language descriptions', () => {
    it.each([
      ['Досвід роботи з Re\u0430ct', 'Досвід роботи з React'],
      ['Знання N\u043Ede.js та TypeScript', 'Знання Node.js та TypeScript'],
      ['Використовуємо \u0421laude Code', 'Використовуємо Claude Code'],
      [
        'Стек: Re\u0430ct, N\u043Ede.js, PostgreSQL.',
        'Стек: React, Node.js, PostgreSQL.',
      ],
      ['Вимоги:\nRe\u0430ct\nN\u043Ede.js', 'Вимоги:\nReact\nNode.js'],
      ['(Re\u0430ct) / N\u043Ede.js', '(React) / Node.js'],
    ])('normalizes description "%s"', (input, expected) => {
      expect(normalizeSkillText(input)).toBe(expected);
    });
  });

  describe('Unsupported character preservation', () => {
    it.each(['ReactЖ', 'NodeЯ', 'JavaЩ', 'PythonЮ', 'DockerЇ', 'TypeScriptЄ'])(
      'preserves unsupported token "%s"',
      (input) => {
        expect(normalizeSkillText(input)).toBe(input);
      },
    );
  });

  describe('Idempotency', () => {
    it.each([
      'Re\u0430ct',
      '\u0421laude Code',
      'Досвід роботи з N\u043Ede.js',
      '  React   Native  ',
      'Node\u2011js',
      'Знання PostgreSQL',
    ])('is idempotent for "%s"', (input) => {
      const normalized = normalizeSkillText(input);

      expect(normalizeSkillText(normalized)).toBe(normalized);
    });
  });

  describe('Multiple homoglyphs and token boundaries', () => {
    it.each([
      // Multiple homoglyphs
      ['R\u0435\u0430ct', 'React'],
      ['N\u043Ed\u0435.js', 'Node.js'],
      ['\u0421laud\u0435 Code', 'Claude Code'],
      ['\u0420\u041DP', 'PHP'],
      ['\u0421\u0421S', 'CCS'],
      ['R\u0435\u0430\u0441t', 'React'],

      // Case preservation
      ['RE\u0410CT', 'REACT'],
      ['re\u0430ct', 'react'],
      ['\u0420YTHON', 'PYTHON'],
      ['n\u043Ede.js', 'node.js'],

      // Digits and punctuation
      ['Re\u0430ct18', 'React18'],
      ['N\u043Ede.js 22', 'Node.js 22'],
      ['\u0421#', '\u0421#'],
      ['\u0421SS3', 'CSS3'],
      ['(Re\u0430ct), N\u043Ede.js!', '(React), Node.js!'],
      ['Re\u0430ct/N\u043Ede.js', 'React/Node.js'],

      // Atomic replacement
      ['Re\u0430ctЖ', 'Re\u0430ctЖ'],
      ['N\u043EdeЯ', 'N\u043EdeЯ'],
      ['\u0421laudeЖ', '\u0421laudeЖ'],
      ['Re\u0430ctЖ N\u043Ede.js', 'Re\u0430ctЖ Node.js'],

      // Pure Cyrillic preservation
      ['СSS'.replace(/S/g, 'С'), 'ССС'],
      ['РНР', 'РНР'],
      ['НТМЛ', 'НТМЛ'],
      ['Сучасний стек технологій', 'Сучасний стек технологій'],

      // Pure Latin preservation
      ['React18', 'React18'],
      ['Node.js', 'Node.js'],
      ['TypeScript', 'TypeScript'],
      ['C# and C++', 'C# and C++'],
    ])('normalizes "%s" to "%s"', (input, expected) => {
      expect(normalizeSkillText(input)).toBe(expected);
    });
  });
});
