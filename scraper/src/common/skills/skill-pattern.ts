const WORD_CHARACTERS = String.raw`\p{L}\p{M}\p{N}_`;

/** Case handling and extra characters forbidden at each alias boundary. */
interface SkillPatternOptions {
  caseSensitive?: boolean;
  forbiddenBefore?: string;
  forbiddenAfter?: string;
}

/** Compile a global Unicode expression bounded by word and alias-specific characters. */
export function createSkillPattern(
  source: string,
  options: SkillPatternOptions = {},
): RegExp {
  const {
    caseSensitive = false,
    forbiddenBefore = '',
    forbiddenAfter = '',
  } = options;

  const leftBoundary = `(?<![${WORD_CHARACTERS}${forbiddenBefore}])`;

  const rightBoundary = `(?![${WORD_CHARACTERS}${forbiddenAfter}])`;

  const flags = caseSensitive ? 'gu' : 'giu';

  return new RegExp(`${leftBoundary}(?:${source})${rightBoundary}`, flags);
}
