import { normalizeText } from '../utils/normalize-text.js';

const CYRILLIC_HOMOGLYPHS: ReadonlyMap<string, string> = new Map([
  // Uppercase
  ['\u0410', 'A'],
  ['\u0412', 'B'],
  ['\u0421', 'C'],
  ['\u0415', 'E'],
  ['\u041D', 'H'],
  ['\u0406', 'I'],
  ['\u0408', 'J'],
  ['\u041A', 'K'],
  ['\u041C', 'M'],
  ['\u041E', 'O'],
  ['\u0420', 'P'],
  ['\u0405', 'S'],
  ['\u0422', 'T'],
  ['\u0425', 'X'],
  ['\u0423', 'Y'],

  // Lowercase
  ['\u0430', 'a'],
  ['\u0441', 'c'],
  ['\u0435', 'e'],
  ['\u0456', 'i'],
  ['\u0458', 'j'],
  ['\u043E', 'o'],
  ['\u0440', 'p'],
  ['\u0455', 's'],
  ['\u0445', 'x'],
  ['\u0443', 'y'],
]);

const LATIN_PATTERN = /\p{Script=Latin}/u;
const CYRILLIC_PATTERN = /\p{Script=Cyrillic}/u;
const TOKEN_PATTERN = /[\p{L}\p{M}\p{N}_]+/gu;

/**
 * Replace known Cyrillic lookalikes only inside mixed-script tokens that can be
 * fully converted.
 */
function normalizeMixedToken(token: string): string {
  const hasLatin = LATIN_PATTERN.test(token);
  const hasCyrillic = CYRILLIC_PATTERN.test(token);

  if (!hasLatin || !hasCyrillic) {
    return token;
  }

  let normalized = '';

  for (const character of token) {
    if (!CYRILLIC_PATTERN.test(character)) {
      normalized += character;
      continue;
    }

    const replacement = CYRILLIC_HOMOGLYPHS.get(character);

    if (replacement === undefined) {
      return token;
    }

    normalized += replacement;
  }

  return normalized;
}

/** Normalize punctuation and mixed-script technology names before dictionary lookup. */
export function normalizeSkillText(value: string): string {
  const normalized = normalizeText(value);

  return normalized.replace(TOKEN_PATTERN, normalizeMixedToken);
}
