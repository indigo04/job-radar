import { normalizeText } from '../../utils/normalize-text.js';

const TECHNICAL_CONTEXT_PATTERNS: RegExp[] = [
  /\bremote\s+desktop\b/iu,
  /\bremote\s+procedure\s+calls?\b/iu,
  /\bremote\s+(?:servers?|hosts?|repositories|repository|branches|branch)\b/iu,
  /\bremote\s+(?:access|connections?|devices?|debugging|control)\b/iu,
  /\bremote\s+(?:team\s+management|monitoring)\b/iu,

  /\bmicrosoft\s+office\b/iu,
  /\bms\s+office\b/iu,
  /\boffice\s+365\b/iu,
  /\b(?:back|front)[\s-]+office\b/iu,

  /\bhybrid\s+(?:applications?|apps?|architecture|cloud|infrastructure|solutions?|frameworks?)\b/iu,

  /\bhybrid\s+(?:ai|ml|machine\s+learning|data|statistical|predictive|computational)\s+models?\b/iu,

  /віддален(?:ий|ого|ому|им)\s+(?:сервер|доступ|робочий\s+стіл)/iu,
  /віддален(?:е|ого|им)\s+(?:керування|підключення|адміністрування)/iu,
  /гібридн(?:а|ої|ою)\s+(?:архітектура|інфраструктура|хмара)/iu,
  /гібридн(?:ий|ого|им)\s+застосунок/iu,
];

const EXPERIENCE_CONTEXT_PATTERNS: RegExp[] = [
  /\bexperience\s+(?:of\s+|in\s+|with\s+)?working\s+remotely\b/iu,
  /\bexperience\s+(?:of\s+|in\s+|with\s+)?remote\s+work\b/iu,
  /\b(?:previous|prior|past)\s+remote\s+work\b/iu,
  /\bremote\s+work\s+experience\b/iu,

  /\bexperience\s+(?:of\s+|in\s+|with\s+)?working\s+in\s+(?:a\s+)?remote\s+team\b/iu,
  /\bexperience\s+(?:of\s+|in\s+|with\s+)?managing\s+remote\s+teams?\b/iu,
  /\bexperience\s+(?:of\s+|in\s+|with\s+)?working\s+in\s+(?:an?\s+)?office\b/iu,

  /(?<!\p{L})досвід\s+(?:віддаленої|дистанційної|офісної|гібридної)(?:\s*(?:або|чи|та|і|й|\/|,)\s*(?:віддаленої|дистанційної|офісної|гібридної))*\s+роботи(?!\p{L})/iu,
  /досвід\s+роботи\s+(?:віддалено|дистанційно|в\s+офісі|у\s+офісі)/iu,
  /досвід\s+роботи\s+(?:в|у)\s+віддаленій\s+команді/iu,
  /досвід\s+керування\s+віддаленими\s+командами/iu,
  /попередн(?:ій|ього)\s+досвід\s+віддаленої\s+роботи/iu,

  /(?<!\p{L})досвід\s+роботи\s+(?:вдома|удома|(?:з|із|зі)\s+дому)(?!\p{L})/iu,

  /(?<!\p{L})досвід\s+роботи\s+(?:з|із|зі)\s+офісу(?!\p{L})/iu,
];

const NEGATED_CONTEXT_PATTERNS: RegExp[] = [
  /\bnot\s+(?:an?\s+)?(?:fully\s+)?(?:remote|hybrid|on[\s-]?site|office[\s-]based)\b/iu,

  /\bno\s+(?:remote|hybrid|on[\s-]?site|office[\s-]based)\s+(?:work|positions?|options?|roles?|opportunities?)\b/iu,

  /\b(?:remote|hybrid|on[\s-]?site|office[\s-]based)\s+(?:work|working|positions?|options?|roles?)\s+(?:(?:is|are)\s+)?(?:not\s+(?:available|allowed|possible|supported|offered)|unavailable|prohibited)\b/iu,

  /\b(?:cannot|can't)\s+work\s+remotely\b/iu,

  /без\s+можливості\s+(?:віддаленої|дистанційної)\s+роботи/iu,
  /(?:віддалена|дистанційна|гібридна)\s+робота\s+не\s+(?:передбачена|доступна|дозволена|можлива)/iu,
  /не\s+(?:передбачаємо|пропонуємо|дозволяємо)\s+(?:віддалену|дистанційну|гібридну)\s+роботу/iu,
  /не\s+можна\s+працювати\s+(?:віддалено|дистанційно)/iu,
  /не\s+(?:віддалений|дистанційний|гібридний|офісний)\s+формат/iu,

  /(?<!\p{L})не\s+можна\s+працювати\s+(?:вдома|удома|(?:з|із|зі)\s+дому)(?!\p{L})/iu,

  /(?<!\p{L})працювати\s+(?:вдома|удома|(?:з|із|зі)\s+дому)\s+(?:не\s+(?:можна|дозволяється|дозволено|передбачено)|заборонено)(?!\p{L})/iu,

  /(?<!\p{L})робота\s+(?:вдома|удома|(?:з|із|зі)\s+дому)\s+(?:не\s+(?:передбачена|дозволена|доступна|можлива)|заборонена)(?!\p{L})/iu,
];

const FUTURE_CONTEXT_PATTERNS: RegExp[] = [
  /\b(?:remote|hybrid)\s+work\s+(?:(?:is|will\s+be)\s+)?(?:available\s+|possible\s+)?(?:only\s+)?after\s+(?:the\s+)?(?:probation(?:ary)?(?:\s+period)?|onboarding|training)\b/iu,

  /\b(?:possibility|opportunity|option|chance)\s+(?:of|for|to)\s+(?:working\s+remotely|work\s+remotely|remote\s+work|hybrid\s+work)\s+after\b/iu,

  /можливістю\s+(?:віддаленої|дистанційної|гібридної)\s+роботи\s+після/iu,

  /можливістю\s+працювати\s+(?:віддалено|дистанційно)\s+після/iu,

  /\b(?:transition|switch|move)\s+to\s+(?:remote|hybrid)\s+work\b/iu,

  /\b(?:remote|hybrid)\s+work\s+in\s+the\s+future\b/iu,

  /(?:віддалена|дистанційна|гібридна)\s+робота\s+(?:можлива\s+|доступна\s+)?(?:лише\s+|тільки\s+)?після\s+(?:випробувального\s+терміну|стажування|навчання|адаптації)/iu,

  /можливість\s+(?:віддаленої|дистанційної|гібридної)\s+роботи\s+після/iu,

  /можливість\s+працювати\s+(?:віддалено|дистанційно)\s+після/iu,

  /перехід\s+на\s+(?:віддалену|дистанційну|гібридну)\s+роботу/iu,

  /(?<!\p{L})працювати\s+(?:вдома|удома|(?:з|із|зі)\s+дому)\s+(?:лише\s+|тільки\s+)?після(?!\p{L})/iu,

  /(?<!\p{L})робот(?:а|у|и|ою|і)\s+(?:вдома|удома|(?:з|із|зі)\s+дому)\s+(?:лише\s+|тільки\s+)?після(?!\p{L})/iu,

  /(?<!\p{L})робота\s+(?:вдома|удома|(?:з|із|зі)\s+дому)\s+(?:буде\s+)?(?:доступна|можлива|дозволена)\s+після(?!\p{L})/iu,
];

/** Test a normalized fragment against one family of exclusion rules. */
function matchesContext(text: string, patterns: RegExp[]): boolean {
  const normalized = normalizeText(text);

  return patterns.some((pattern) => pattern.test(normalized));
}

/** Recognize technical terms such as remote access or hybrid cloud. */
export function isTechnicalWorkFormatContext(text: string): boolean {
  return matchesContext(text, TECHNICAL_CONTEXT_PATTERNS);
}

/** Recognize past work arrangements mentioned as experience requirements. */
export function isExperienceWorkFormatContext(text: string): boolean {
  return matchesContext(text, EXPERIENCE_CONTEXT_PATTERNS);
}

/** Detect explicitly unavailable work arrangements. */
export function isNegatedWorkFormatContext(text: string): boolean {
  return matchesContext(text, NEGATED_CONTEXT_PATTERNS);
}

/** Detect arrangements conditional on a future transition or milestone. */
export function isFutureWorkFormatContext(text: string): boolean {
  return matchesContext(text, FUTURE_CONTEXT_PATTERNS);
}

/** Reject references that do not establish a current workplace option. */
export function shouldIgnoreWorkFormatContext(text: string): boolean {
  return (
    isTechnicalWorkFormatContext(text) ||
    isExperienceWorkFormatContext(text) ||
    isNegatedWorkFormatContext(text) ||
    isFutureWorkFormatContext(text)
  );
}
