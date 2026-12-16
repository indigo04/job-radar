import { normalizeText } from '../../utils/normalize-text.js';

const COMPANY_CONTEXT_PATTERNS: RegExp[] = [
  // Our company / team has experience
  /\b(?:our|the)\s+(?:company|team|organization|agency)\s+(?:has|have|brings?|offers?)\b/iu,

  // We have / bring experience
  /\bwe\s+(?:have|bring)\b/iu,

  // Combined team experience
  /\bcombined\s+experience\b/iu,

  // Company introduction
  /\b(?:is|are)\s+(?:an?\s+)?[^.!?\n]{0,100}\b(?:provider|company|agency|organization|firm)\b[^.!?\n]{0,150}\bwith\b/iu,

  // Provider of services with experience
  /\b(?:provider|company|agency|organization|firm)\s+of\s+[^.!?\n]{1,100}\bwith\b/iu,

  // Ukrainian company context
  /(?:наша|наша\s+міжнародна)\s+(?:компанія|команда|організація|агенція)\s+має/iu,

  /ми\s+маємо/iu,

  /(?:компанія|команда|організація|агенція)\s+(?:працює|працюємо)\s+на\s+ринку/iu,

  /(?:компанія|команда|організація|агенція)\s+з\s+досвідом/iu,
];

/** Identify company history that must not be counted as candidate experience. */
export function isCompanyExperienceContext(text: string): boolean {
  const value = normalizeText(text);

  return COMPANY_CONTEXT_PATTERNS.some((pattern) => pattern.test(value));
}
