import { describe, expect, it } from 'vitest';
import { findMalformedCompoundRanges } from './compound-alias-boundary.js';

describe('findMalformedCompoundRanges', () => {
  describe('Malformed compound detection', () => {
    it.each([
      ['React.jsЖ', [{ start: 0, end: 8 }]],
      ['ЖNode-JS', [{ start: 1, end: 8 }]],
      ['myTailwind-CSS', [{ start: 2, end: 14 }]],
      ['🧪 React.jsЖ', [{ start: 3, end: 11 }]],
      ['\u{10400}Node-JS', [{ start: 2, end: 9 }]],
      ['Node-JS\u0338', [{ start: 0, end: 7 }]],
      ['Ethers.js2', [{ start: 0, end: 9 }]],
      ['Phaser.js_', [{ start: 0, end: 9 }]],
      ['Tailwind-CSSЖ', [{ start: 0, end: 12 }]],
      [
        'React.jsЖ and ЖNode-JS',
        [
          { start: 0, end: 8 },
          { start: 15, end: 22 },
        ],
      ],
    ])('detects malformed ranges in "%s"', (input, expected) => {
      expect(findMalformedCompoundRanges(input)).toEqual(expected);
    });
  });

  describe('Valid compound and punctuation boundaries', () => {
    it.each([
      'React.js',
      'Node-JS',
      'React-Node.js',
      'React.js/Node.js',
      'JS-based',
      'CSS-based',
      'React JSX',
      'React JSON',
      'Tailwind-CSS',
      'Node JS',
    ])('preserves valid boundaries in "%s"', (input) => {
      expect(findMalformedCompoundRanges(input)).toEqual([]);
    });
  });

  describe('Supplementary Unicode character boundaries', () => {
    it.each([
      ['Node-JS\u{10400}', [{ start: 0, end: 7 }]],
      ['x \u{10400}Node-JS', [{ start: 4, end: 11 }]],
      ['\u{1D7D8}Node-JS', [{ start: 2, end: 9 }]],
      ['Node-JS\u{1D7D8}', [{ start: 0, end: 7 }]],
    ])('detects supplementary word characters in "%s"', (input, expected) => {
      expect(findMalformedCompoundRanges(input)).toEqual(expected);
    });

    it.each(['🧪Node-JS', 'Node-JS🧪', '🧪Node-JS🧪', ''])(
      'preserves valid boundaries in "%s"',
      (input) => {
        expect(findMalformedCompoundRanges(input)).toEqual([]);
      },
    );
  });
});
