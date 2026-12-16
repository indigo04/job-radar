import { normalizeText } from '../../utils/normalize-text.js';

const CANDIDATE_EXPERIENCE_PATTERNS: RegExp[] = [
  // Previous internship experience
  // Prior full-time employment experience
  /\b(?:previous|prior|past)\s+(?:(?:relevant|professional|commercial|work)\s+)*(?:internship|full[\s-]?time|part[\s-]?time|employment)\b/iu,

  // Relevant internship
  // Relevant internship experience
  /\b(?:relevant|previous|prior|past|completed)\s+internship\b/iu,

  // Internship experience
  // Full-time work experience
  /\b(?:internship|full[\s-]?time|part[\s-]?time)\s+(?:(?:work|employment|professional|commercial)\s+)*experience\b/iu,

  // Experience from an internship
  // Experience gained during an internship
  /\bexperience\s+(?:gained\s+)?(?:from|during|through|in)\s+(?:an?\s+|the\s+)?internship\b/iu,

  // Completed an internship
  // Have completed an internship
  /\b(?:completed|finished)\s+(?:an?\s+|the\s+)?internship\b/iu,

  // Experience gained during an internship.
  /досвід\s+(?:проходження\s+)?стажування/iu,

  // Previous or relevant internships.
  /(?:попереднє|релевантне|пройдене|завершене)\s+стажування/iu,

  // Past participation in a completed internship.
  /(?:пройшли|проходили|завершили)\s+стажування/iu,

  // Prior full-time or part-time work experience.
  /досвід\s+роботи\s+на\s+(?:повну|неповну|часткову)\s+зайнятість/iu,
];

const FUTURE_EMPLOYMENT_PATTERNS: RegExp[] = [
  // Opportunity to transition to full-time employment
  // Possibility of full-time employment
  /\b(?:possibility|opportunity|chance|potential)\s+(?:of|for|to)\s+(?:(?:transition(?:ing)?|convert(?:ing)?|move|moving)\s+to\s+)?(?:an?\s+)?(?:full[\s-]?time|part[\s-]?time)\b/iu,

  // Transition to full-time employment
  /\b(?:transition|convert|conversion)\s+to\s+(?:an?\s+)?(?:full[\s-]?time|part[\s-]?time)\b/iu,

  // Full-time employment after the internship
  /\b(?:after|following|during)\s+(?:the\s+|an?\s+)?internship\b/iu,

  // A potential transition to another workload.
  /можливість\s+переходу/iu,

  // Employment after the internship.
  /після\s+стажування/iu,

  // A possible future job offer.
  /можливість\s+(?:подальшого\s+)?працевлаштування/iu,
];

const NEGATED_EMPLOYMENT_PATTERNS: RegExp[] = [
  // This is not a full-time position
  // This is not an internship
  /\bnot\s+(?:an?\s+)?(?:full[\s-]?time|part[\s-]?time|internship)\b/iu,

  // No full-time employment
  // No part-time positions
  // No full-time jobs
  /\bno\s+(?:full[\s-]?time|part[\s-]?time)\s+(?:employment|positions?|roles?|jobs?)\b/iu,

  // Explicit denial that the role is an internship.
  /це\s+не\s+стажування/iu,
];

/**
 * Detect descriptions of previous employment that should not classify the current
 * offer.
 */
export function isCandidateExperienceContext(text: string): boolean {
  const value = normalizeText(text);

  return CANDIDATE_EXPERIENCE_PATTERNS.some((pattern) => pattern.test(value));
}

/** Identify conditional or future employment opportunities. */
export function isFutureEmploymentContext(text: string): boolean {
  const value = normalizeText(text);

  return FUTURE_EMPLOYMENT_PATTERNS.some((pattern) => pattern.test(value));
}

/** Detect an explicit denial of the mentioned employment type. */
export function isNegatedEmploymentContext(text: string): boolean {
  const value = normalizeText(text);

  return NEGATED_EMPLOYMENT_PATTERNS.some((pattern) => pattern.test(value));
}

/** Exclude historical, future or negated employment references. */
export function shouldIgnoreEmploymentContext(text: string): boolean {
  return (
    isCandidateExperienceContext(text) ||
    isFutureEmploymentContext(text) ||
    isNegatedEmploymentContext(text)
  );
}

/** Identify limits on outside employment rather than the advertised workload. */
export function isOtherEmploymentRestriction(text: string): boolean {
  const value = normalizeText(text)
    .replace(/^[-•*]\s*/, '')
    .trim();

  const negatedAdditionalEmploymentPattern =
    /^(?:this\s+is\s+)?not\s+(?:an?\s+)?(?:additional|secondary|extra)\s+(?:full|part)[\s-]+time\b/iu;

  const existingEmploymentRestrictionPattern =
    /^(?:any\s+)?other\s+ongoing\s+[^.!?;\n]*\b(?:employment|contractor\s+work|freelance\s+client\s+engagements)\b[^.!?;\n]*\bmust\s+(?:end|cease|be\s+terminated)\s+before\s+(?:the\s+)?start\s+date\b/iu;

  return (
    negatedAdditionalEmploymentPattern.test(value) ||
    existingEmploymentRestrictionPattern.test(value)
  );
}
