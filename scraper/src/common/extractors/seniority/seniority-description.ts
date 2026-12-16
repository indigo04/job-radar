import { Seniority } from '../../enums/job.enums.js';
import { normalizeText } from '../../utils/normalize-text.js';
import { extractTitleSeniorityLevels } from './seniority-title.js';
import { findSeniorityRanges } from './seniority-range.js';
import { extractSeniorityMatches } from '../../normalizers/seniority.normalizer.js';

const WORD_CHARACTERS = String.raw`\p{L}\p{M}\p{N}_`;

const HIRING_PATTERNS: readonly RegExp[] = [
  // English hiring statements
  /^(?:(?:we\s+(?:are\s+)?|we're\s+))?(?:looking\s+for|seeking|hiring)\s+(.+)$/iu,

  /^we\s+(?:seek|need|want\s+to\s+hire)\s+(.+)$/iu,

  /^join\s+us\s+as\s+(.+)$/iu,

  /^our\s+ideal\s+candidate\s+is\s+(.+)$/iu,

  /^(?:the\s+)?(?:ideal|successful)\s+candidate\s+(?:is|will\s+be|must\s+be)\s+(.+)$/iu,

  /^you\s+(?:are|must\s+be|should\s+be)\s+(.+)$/iu,

  /^we\s+expect\s+you\s+to\s+be\s+(.+)$/iu,

  // Ukrainian hiring statements
  /^(?:ми\s+)?(?:шукаємо|запрошуємо|наймаємо)\s+(.+)$/iu,

  /^(?:книжкова\s+платформа|платформа|компанія|стартап|проєкт|проект)(?:[ \t]+[\p{L}\p{M}\p{N}._-]+){0,4}\s+шукає\s+(?:(?:в|у)\s+(?:(?:свою|нашу)\s+)?команду\s+)?(.+)$/iu,

  /^(?:нам\s+)?(?:потрібен|потрібна|потрібні)\s+(.+)$/iu,

  /^(?:наш\s+)?ідеальний\s+кандидат\s*[:-]\s*(.+)$/iu,

  /^(?:ти|ви)\s+(?:маєш|маєте|повинен|повинні)\s+бути\s+(.+)$/iu,
];

const EXPLICIT_LEVEL_PATTERN =
  /^(?:seniority(?:\s+level)?|experience\s+level|job\s+level|required\s+seniority|рівень(?:\s+(?:позиції|спеціаліста|кандидата|розробника))?)\s*:\s*(.+)$/iu;

const OPEN_LEVELS_PATTERN =
  /^(?:we\s+are|we're)\s+open\s+to\s+(?:hire|hiring)\s+all\s+(?:skill|seniority)\s+levels\s*\[([^\]\n]+)\](?=\s*(?:[,.;:!?-]|$))/iu;

const ROLE_ALIASES = [
  // English
  String.raw`developers?`,
  String.raw`engineers?`,
  String.raw`architects?`,
  String.raw`programmers?`,
  String.raw`specialists?`,
  String.raw`testers?`,
  String.raw`analysts?`,
  String.raw`designers?`,
  String.raw`managers?`,
  String.raw`consultants?`,
  String.raw`qa`,
  String.raw`aqa`,
  String.raw`interns?`,
  String.raw`trainees?`,
  String.raw`(?:tech|team)[ -]*lead`,
  String.raw`head\s+of`,
  String.raw`cto`,

  // Ukrainian
  String.raw`розробник(?:а|у|и|ів|ом)?`,
  String.raw`розробниц(?:я|ю|і|ею|ь)`,
  String.raw`інженер(?:а|у|и|ів|ом|ка|ку)?`,
  String.raw`програміст(?:а|у|и|ів|ом|ка|ку)?`,
  String.raw`тестувальник(?:а|у|и|ів|ом)?`,
  String.raw`фахів(?:ець|ця|ці|ців)`,
  String.raw`спеціаліст(?:а|у|и|ів|ом|ка|ку)?`,
  String.raw`стажер(?:а|ка|ку|и|ів)?`,
  String.raw`інтерн(?:а|ка|ку|и|ів)?`,
];

const ROLE_PATTERN = new RegExp(
  [
    `(?<![${WORD_CHARACTERS}])`,
    `(?:${ROLE_ALIASES.join('|')})`,
    `(?![${WORD_CHARACTERS}])`,
  ].join(''),
  'iu',
);

const IGNORED_HEADINGS = [
  // English
  'about us',
  'about the company',
  'our team',
  'team',
  'responsibilities',
  'your responsibilities',
  'what you will do',
  "what you'll do",
  'benefits',
  'perks',
  'we offer',
  'what we offer',
  'recruitment process',
  'hiring process',
  'interview process',

  // Ukrainian
  'про компанію',
  'наша команда',
  'команда',
  "обов'язки",
  "твої обов'язки",
  "ваші обов'язки",
  'ми пропонуємо',
  'що ми пропонуємо',
  'переваги',
  'етапи відбору',
  'процес відбору',
];

const CANDIDATE_HEADINGS = [
  // English
  'about the role',
  'about the position',
  'about the job',
  'about the project',
  'requirements',
  'job requirements',
  'mandatory requirements',
  'required qualifications',
  'qualifications',
  'who we are looking for',
  "who we're looking for",
  'what we are looking for',
  "what we're looking for",
  'our ideal candidate',
  'ideal candidate',
  'candidate profile',

  // Ukrainian
  'про вакансію',
  'про позицію',
  'про проєкт',
  'вимоги',
  'основні вимоги',
  "обов'язкові вимоги",
  'кого ми шукаємо',
  'кого шукаємо',
  'ідеальний кандидат',
  'портрет кандидата',
];

const IGNORED_HEADING_SET = new Set(IGNORED_HEADINGS);
const CANDIDATE_HEADING_SET = new Set(CANDIDATE_HEADINGS);

const NEGATED_CANDIDATE_PATTERN =
  /^(?:(?:a|an|the)\s+)?(?:not|no|non[- ]|не(?:\s|$))/iu;

const CANDIDATE_CONTEXT_MARKERS = [
  // Relative clauses
  String.raw`who`,
  String.raw`whose`,
  String.raw`that`,
  String.raw`which`,

  // Purpose, future plans and additional requirements
  String.raw`to`,
  String.raw`with`,
  String.raw`for`,
  String.raw`responsible\s+for`,
  String.raw`previously`,
  String.raw`formerly`,

  // Negation and contrast
  String.raw`but\s+not`,
  String.raw`not`,

  // Ukrainian
  String.raw`який`,
  String.raw`яка`,
  String.raw`які`,
  String.raw`котрий`,
  String.raw`котра`,
  String.raw`щоб`,
  String.raw`для`,
  String.raw`з\s+досвідом`,
  String.raw`із\s+досвідом`,
  String.raw`раніше`,
  String.raw`але\s+не`,
];

const CANDIDATE_CONTEXT_PATTERN = new RegExp(
  [
    `(?<![${WORD_CHARACTERS}])`,
    `(?:${CANDIDATE_CONTEXT_MARKERS.join('|')})`,
    `(?![${WORD_CHARACTERS}])`,
  ].join(''),
  'giu',
);

// Do not split Node.js, .NET, Jr. or Sr.
const SENTENCE_SEPARATOR = /(?<!\b(?:jr|sr))\.(?=\s|$)|[!?;]+(?=\s|$)/iu;

/** Remove leading bullet or list numbering before recognizing a heading. */
function stripListMarker(line: string): string {
  return line.replace(/^(?:[-*•]\s+|\d+[.)]\s+)/u, '').trim();
}

/** Split an inline section heading from its body at the first colon. */
function getHeading(line: string): {
  heading: string;
  body: string;
} {
  const separator = line.indexOf(':');

  if (separator === -1) {
    return {
      heading: line.toLowerCase().trim(),
      body: '',
    };
  }

  return {
    heading: line.slice(0, separator).toLowerCase().trim(),
    body: line.slice(separator + 1).trim(),
  };
}

/**
 * Isolate the advertised role from subsequent qualifications and reject negated
 * levels.
 */
function extractCandidateLevels(
  phrase: string,
  requireRole: boolean,
): Seniority[] {
  const value = normalizeText(phrase);

  if (!value || NEGATED_CANDIDATE_PATTERN.test(value)) {
    return [];
  }

  const ranges = findSeniorityRanges(value);

  const contextStart = [...value.matchAll(CANDIDATE_CONTEXT_PATTERN)].find(
    (match) => {
      const index = match.index;

      const belongsToRange = ranges.some(
        (range) => index >= range.start && index < range.end,
      );

      return !belongsToRange;
    },
  );

  const candidate =
    contextStart?.index !== undefined
      ? value.slice(0, contextStart.index).trim()
      : value;

  if (!candidate) {
    return [];
  }

  if (requireRole && !ROLE_PATTERN.test(candidate)) {
    return [];
  }

  return extractTitleSeniorityLevels(candidate);
}

/**
 * Require a list of at least two complete seniority labels in an explicit hiring
 * statement.
 */
function extractOpenSeniorityLevels(sentence: string): Seniority[] {
  const match = OPEN_LEVELS_PATTERN.exec(sentence);

  if (!match) {
    return [];
  }

  const items = match[1].split(/[/,]/u).map((item) => normalizeText(item));

  if (items.length < 2) {
    return [];
  }

  const isValidLevelList = items.every((item) => {
    const matches = extractSeniorityMatches(item);

    if (matches.length !== 1) {
      return false;
    }

    const [levelMatch] = matches;

    return levelMatch.start === 0 && levelMatch.end === item.length;
  });

  if (!isValidLevelList) {
    return [];
  }

  return extractTitleSeniorityLevels(match[1]);
}

/** Read level labels, open-level lists and candidate-focused hiring statements. */
function extractSentenceLevels(sentence: string): Seniority[] {
  const explicitMatch = EXPLICIT_LEVEL_PATTERN.exec(sentence);

  if (explicitMatch) {
    return extractCandidateLevels(explicitMatch[1], false);
  }

  const openLevels = extractOpenSeniorityLevels(sentence);

  if (openLevels.length > 0) {
    return openLevels;
  }

  for (const pattern of HIRING_PATTERNS) {
    const match = pattern.exec(sentence);

    if (!match) {
      continue;
    }

    const levels = extractCandidateLevels(match[1], true);

    if (levels.length > 0) {
      return levels;
    }
  }

  return [];
}

/** Collect distinct sets of advertised levels while skipping irrelevant sections. */
export function extractDescriptionSeniorityCandidates(
  description: string,
): Seniority[][] {
  const text = normalizeText(description);

  if (!text) {
    return [];
  }

  const candidates: Seniority[][] = [];
  const seenCandidates = new Set<string>();

  let ignoredSection = false;

  for (const rawLine of text.split('\n')) {
    let line = stripListMarker(rawLine);

    if (!line) {
      continue;
    }

    const { heading, body } = getHeading(line);

    if (IGNORED_HEADING_SET.has(heading)) {
      ignoredSection = true;
      continue;
    }

    if (CANDIDATE_HEADING_SET.has(heading)) {
      ignoredSection = false;
      line = body;
    }

    if (ignoredSection || !line) {
      continue;
    }

    for (const rawSentence of line.split(SENTENCE_SEPARATOR)) {
      const sentence = rawSentence.trim();

      if (!sentence) {
        continue;
      }

      const levels = extractSentenceLevels(sentence);

      if (levels.length === 0) {
        continue;
      }

      const key = levels.join('|');

      if (seenCandidates.has(key)) {
        continue;
      }

      seenCandidates.add(key);
      candidates.push(levels);
    }
  }

  return candidates;
}
