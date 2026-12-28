const DURATION = String.raw`(?<![\w.,-])(\d+(?:[.,]\d+)?)\s*\+?\s*(?:-\s*\d+(?:[.,]\d+)?\s*)?(years?|yrs?|months?)\b`;

const EXPERIENCE_QUALIFIER = String.raw`(?:commercial|professional|hands-on|practical|relevant|work|working|industry|backend|back-end|frontend|front-end|fullstack|full-stack|software development|software engineering|systems engineering|development|engineering|programming|technical|freelance|pet-project|pet project|production|web|mobile|game|testing|automation|IT)`;

const EXPERIENCE_QUALIFIERS = String.raw`(?:${EXPERIENCE_QUALIFIER}(?:\s*,\s*|\s+(?:or|and)\s+|\s+))*`;

const ENGLISH_ROLE_EXPERIENCE_DOMAIN = String.raw`(?:front[ -]?end|back[ -]?end|full[ -]?stack|software|web|mobile)`;

const ENGLISH_ROLE_EXPERIENCE_TARGET = String.raw`${ENGLISH_ROLE_EXPERIENCE_DOMAIN}(?:[ \t]*(?:\/|or|and)[ \t]*${ENGLISH_ROLE_EXPERIENCE_DOMAIN})*[ \t]+(?:development|engineering|team[ \t]+leadership)`;

const ENGLISH_TECH_EXPERIENCE_TARGET = String.raw`(?:vue(?:\.js)?|node\.js|react(?:\.js)?|next\.js|nuxt(?:\.js)?|javascript|typescript|angular|nestjs)`;

const ENGLISH_EXTENDED_EXPERIENCE_PREFIX = String.raw`(?:^|,[ \t]*including[ \t]+)(?:[-*•][ \t]+)?(?:(?:at least|minimum(?: of)?|more than|over|from)[ \t]+)?`;

const ENGLISH_EXTENDED_EXPERIENCE_AMOUNT = String.raw`(\d+(?:[.,]\d+)?)(?:[ \t]*\+|[ \t]*(?:-|to)[ \t]*\d+(?:[.,]\d+)?[ \t]*\+?)?[ \t]+(years?|months?)`;

const ENGLISH_EXTENDED_EXPERIENCE_PATTERNS: readonly RegExp[] = [
  // Experience in specific development domains.
  new RegExp(
    [
      ENGLISH_EXTENDED_EXPERIENCE_PREFIX,
      ENGLISH_EXTENDED_EXPERIENCE_AMOUNT,
      String.raw`[ \t]+(?:in|of|with)[ \t]+`,
      ENGLISH_ROLE_EXPERIENCE_TARGET,
      String.raw`(?![\p{L}\p{M}\p{N}_-])`,
    ].join(''),
    'gimu',
  ),

  // Experience with explicitly recognized technologies.
  new RegExp(
    [
      ENGLISH_EXTENDED_EXPERIENCE_PREFIX,
      ENGLISH_EXTENDED_EXPERIENCE_AMOUNT,
      String.raw`[ \t]+(?:in|with)[ \t]+`,
      ENGLISH_TECH_EXPERIENCE_TARGET,
      String.raw`(?:[ \t]+(?:development|engineering))?`,
      String.raw`(?![\p{L}\p{M}\p{N}_-]|\.[\p{L}\p{N}_])`,
    ].join(''),
    'gimu',
  ),
];

/**
 * English duration expressions capturing an amount and time unit in requirement
 * contexts.
 */
export const ENGLISH_EXPERIENCE_PATTERNS: RegExp[] = [
  // 2 years of commercial backend experience
  // 6-9 months of hands-on industry experience
  // 1 year of commercial, freelance or pet-project experience
  new RegExp(
    String.raw`${DURATION}\s*(?:of\s+)?${EXPERIENCE_QUALIFIERS}experience\b`,
    'gi',
  ),

  // 2 years working with React
  // 3 years developing web applications
  new RegExp(
    String.raw`${DURATION}\s+(?:of\s+)?(?:working|developing|programming|coding|building)\s+(?:with|in|on|using|web|software|applications)\b`,
    'gi',
  ),

  // 3 years in software development
  // 2 years in backend development
  new RegExp(
    String.raw`${DURATION}\s+in\s+(?:software|web|mobile|backend|back-end|frontend|front-end|fullstack|full-stack|game|blockchain)\s+(?:development|engineering|programming)\b`,
    'gi',
  ),

  ...ENGLISH_EXTENDED_EXPERIENCE_PATTERNS,
];

/** English statements explicitly accepting candidates without experience. */
export const ENGLISH_NO_EXPERIENCE_PATTERNS: RegExp[] = [
  /\bno\s+(?:(?:commercial|professional|prior|previous|work)\s+)*experience\s+(?:is\s+)?required\b/iu,

  /\bexperience\s+(?:is\s+)?not\s+required\b/iu,

  /\bno\s+(?:(?:commercial|professional|prior|previous|work)\s+)*experience\s+(?:is\s+)?necessary\b/iu,

  /\bno\s+(?:(?:commercial|professional|prior|previous|work)\s+)*experience\s+yet\s*\?\s*(?:that(?:'s| is)\s+fine|no\s+problem|that's\s+okay)\b/iu,

  /\bno\s+(?:(?:commercial|professional|prior|previous|work)\s+)*experience\s+(?:is\s+)?needed\b/iu,
];

/** Detect upper limits so they are not used as minimum requirements. */
export const ENGLISH_MAXIMUM_EXPERIENCE_PATTERN =
  /\b(?:up\s+to|at\s+most|no\s+more\s+than|maximum(?:\s+of)?)\s+\d/iu;
