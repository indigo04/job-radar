const DURATION = String.raw`(?<![\p{L}\p{N}.,-])(\d+(?:[.,]\d+)?)(?:-(?:х|ох|и|ти))?\s*\+?\s*(?:-\s*\d+(?:[.,]\d+)?\s*)?(років|роки|року|рік|місяців|місяці|місяця|місяць)(?![\p{L}\p{N}])`;

const EXPERIENCE_QUALIFIER = String.raw`(?:комерційного|професійного|практичного|релевантного|технічного|реального)`;

const EXPERIENCE_QUALIFIERS = String.raw`(?:${EXPERIENCE_QUALIFIER}\s+)*`;

/** Ukrainian duration expressions capturing quantities and inflected time units. */
export const UKRAINIAN_EXPERIENCE_PATTERNS: RegExp[] = [
  // A duration followed by optional qualifiers and the word for experience.
  new RegExp(
    String.raw`${DURATION}\s+${EXPERIENCE_QUALIFIERS}досвіду(?!\p{L})`,
    'giu',
  ),

  // A duration followed by work with a technology or in development.
  new RegExp(
    String.raw`${DURATION}\s+(?:комерційної\s+|професійної\s+)?(?:роботи\s+(?:з|із|у|в|над)|розробки)(?!\p{L})`,
    'giu',
  ),

  // An experience label and optional role or lower bound before the duration.
  new RegExp(
    String.raw`(?<!\p{L})досвід(?!\p{L})(?:\s+(?:роботи|розробки|комерційної розробки))?(?:\s+(?:як|на посаді|з|із|у|в)\s+[^.!?;\n\d]{1,80}?)?\s*:?\s*(?:(?:від|мінімум|щонайменше|не менше ніж|не менше)\s+)?${DURATION}`,
    'giu',
  ),
];

/** Ukrainian statements explicitly waiving prior experience. */
export const UKRAINIAN_NO_EXPERIENCE_PATTERNS: RegExp[] = [
  /досвід\s+(?:роботи\s+)?не\s+(?:потрібен|обов'язковий|вимагається)/iu,

  /без\s+(?:(?:комерційного|професійного|попереднього|практичного)\s+)?досвіду/iu,

  /досвід\s+(?:роботи\s+)?не\s+є\s+обов'язковим/iu,

  /не\s+вимагаємо\s+(?:комерційного\s+)?досвіду/iu,

  /не\s+потрібно\s+мати\s+(?:комерційний\s+)?досвід/iu,
];

/** Detect upper bounds on experience in Ukrainian. */
export const UKRAINIAN_MAXIMUM_EXPERIENCE_PATTERN =
  /(?<!\p{L})(?:до|не\s+більше(?:\s+ніж)?|максимум|щонайбільше)\s+\d/iu;
