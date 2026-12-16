import { Seniority } from '../../enums/job.enums.js';
import { extractSeniorityRangeLevels } from './seniority-range.js';
import { normalizeText } from '../../utils/normalize-text.js';

const WORD_CHARACTERS = String.raw`\p{L}\p{M}\p{N}_`;

const TITLE_CONTEXT_MARKERS = [
  // Reporting and collaboration
  String.raw`report(?:ing|s)?\s+to`,
  String.raw`work(?:ing|s)?\s+with`,
  String.raw`collaborat(?:e|ing|es)\s+with`,
  String.raw`supported\s+by`,
  String.raw`supervised\s+by`,
  String.raw`mentored\s+by`,
  String.raw`under\s+(?:the\s+)?(?:supervision|guidance)\s+of`,

  // Mentoring other employees
  String.raw`mentoring`,
  String.raw`supervising`,
  String.raw`coaching`,

  // Team and mentorship context
  String.raw`with\s+(?:(?:a|an|the|our)\s+)?(?:senior|middle|junior|experienced)\s+(?:mentorship|guidance|support|engineers?|developers?|mentors?|team)`,
  String.raw`with\s+(?:mentorship|guidance|support)\s+from`,
  String.raw`with\s+(?:a|the|our)\s+team\s+of`,
  String.raw`in\s+(?:a|an|the|our)\s+(?:(?:senior|middle|junior|experienced)\s+)?(?:engineering\s+)?team`,

  // Ukrainian context
  String.raw`під\s+(?:менторством|керівництвом|наглядом)`,
  String.raw`з\s+(?:менторством|підтримкою)`,
  String.raw`(?:у|в)\s+команді`,
  String.raw`разом\s+з`,
  String.raw`працюючи\s+з`,
];

const TITLE_CONTEXT_PATTERN = new RegExp(
  [
    `(?<![${WORD_CHARACTERS}])`,
    `(?:${TITLE_CONTEXT_MARKERS.join('|')})`,
    `(?![${WORD_CHARACTERS}])`,
  ].join(''),
  'iu',
);

const NON_SENIORITY_PHRASES = [
  // Geographic and business terminology
  String.raw`middle[ -]+east(?:ern)?`,
  String.raw`middle[ -]+office`,
  String.raw`mid[ -]+market`,
  String.raw`mid[ -]+term`,
  String.raw`mid[ -]+siz(?:e|ed)`,

  // Lead generation and acquisition
  String.raw`lead[ -]+generation`,
  String.raw`lead[ -]+gen`,
  String.raw`lead[ -]+acquisition`,
  String.raw`lead[ -]+qualification`,
  String.raw`lead[ -]+scoring`,

  // Other meanings of Lead-level aliases
  String.raw`staff[ -]+augmentation`,
  String.raw`head[ -]+office`,
  String.raw`head[ -]+hunter`,
  String.raw`principal[ -]+components?`,

  // Mentorship and employee context
  String.raw`(?:senior|middle|junior)\s+(?:mentorship|mentors?|guidance)`,
  String.raw`senior\s+citizens?`,
];

const NON_SENIORITY_PATTERN = new RegExp(
  [
    `(?<![${WORD_CHARACTERS}])`,
    `(?:${NON_SENIORITY_PHRASES.join('|')})`,
    `(?![${WORD_CHARACTERS}])`,
  ].join(''),
  'giu',
);

/** Read title levels and inclusive ranges while avoiding unrelated role wording. */
export function extractTitleSeniorityLevels(title: string): Seniority[] {
  const normalizedTitle = normalizeText(title);

  if (!normalizedTitle) {
    return [];
  }

  const contextStart = TITLE_CONTEXT_PATTERN.exec(normalizedTitle);

  const roleTitle =
    contextStart?.index !== undefined
      ? normalizedTitle.slice(0, contextStart.index)
      : normalizedTitle;

  const cleanedTitle = roleTitle.replace(NON_SENIORITY_PATTERN, ' | ');

  return extractSeniorityRangeLevels(cleanedTitle);
}
