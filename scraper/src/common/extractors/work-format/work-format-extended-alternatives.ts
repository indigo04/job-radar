import { normalizeText } from '../../utils/normalize-text.js';

/** Canonical text token used when rewriting an explicit workplace choice. */
type ChoiceToken = 'Remote' | 'Hybrid' | 'Office';

const RESTRICTED_CONTEXT =
  /\b(?:not|never|unless|except|after|until|during|only|subject\s+to|experience)\b|(?<!\p{L})(?:не|після|лише|тільки|крім|досвід)(?!\p{L})/iu;

const EXPLICIT_LOCATION_LABEL = /^flexible\s+working\s+location\s*\((.+)\)$/iu;

const FORMAT_LABEL =
  /^(?:(?:формат|режим)(?:\s+роботи)?|work\s+format|work\s+mode|working\s+model)\s*[:-]\s*/iu;

const CHOICE_PREFIX =
  /^(?:option\s+to\s+work|opportunity\s+to\s+work|possibility\s+to\s+work|можливість\s+працювати|можна\s+працювати|flexible)\s+/iu;

const CHOICE_SUFFIX =
  /(?:,\s*на\s+вибір|\s*\(\s*на\s+вибір\s*\)|\s+на\s+вибір|\s+work\s+options?)$/iu;

const ALTERNATIVE_SEPARATOR =
  /\s*(?:\bor\b|(?<!\p{L})(?:або|чи)(?!\p{L})|\/|\||,)\s*/iu;

const HAS_ALTERNATIVE_SEPARATOR =
  /\bor\b|(?<!\p{L})(?:або|чи)(?!\p{L})|\/|\|/iu;

const LOCATION_NAME = String.raw`[\p{L}\p{M}][\p{L}\p{M}'-]*(?:\s+[\p{L}\p{M}][\p{L}\p{M}'-]*){0,2}`;

const REMOTE_TOKEN = new RegExp(
  String.raw`^(?:(?:fully\s+)?remote(?:ly)?(?:\s+work)?|віддалено|дистанційно|ремоут|віддалена\s+робота|віддалений\s+формат(?:\s+роботи)?)(?:\s+(?:within|from|з|із|зі)\s+${LOCATION_NAME})?$`,
  'iu',
);

const HYBRID_TOKEN = new RegExp(
  String.raw`^(?:hybrid(?:\s+work)?|гібрид(?:но)?|гібридна\s+робота|гібридний\s+формат(?:\s+роботи)?|(?:в|у)\s+гібридному\s+форматі)(?:\s+(?:within|in)\s+${LOCATION_NAME})?$`,
  'iu',
);

const OFFICE_TOKEN = new RegExp(
  String.raw`^(?:office(?:-based\s+work)?|on[\s-]?site|(?:in|from|at)\s+(?:the\s+|our\s+)?office|офіс|офісний(?:\s+формат(?:\s+роботи)?)?|(?:робота\s+)?(?:в|у)\s+офісі|(?:робота\s+)?(?:з|із|зі)\s+(?:нашого\s+)?офісу)(?:\s+(?:in|в|у)\s+${LOCATION_NAME})?$`,
  'iu',
);

/** Interpret a single extended label in a workplace choice. */
function normalizeChoiceToken(
  text: string,
  allowMixed: boolean,
): ChoiceToken | undefined {
  const value = text.trim();

  if (REMOTE_TOKEN.test(value)) {
    return 'Remote';
  }

  if (HYBRID_TOKEN.test(value) || (allowMixed && /^mixed$/iu.test(value))) {
    return 'Hybrid';
  }

  if (OFFICE_TOKEN.test(value)) {
    return 'Office';
  }

  return undefined;
}

/** Rewrite recognized alternatives into a common form for the standard choice parser. */
export function normalizeExtendedWorkFormatChoice(
  text: string,
): string | undefined {
  let value = normalizeText(text)
    .replace(/^[-•*]\s*/u, '')
    .replace(/^\d+[.)]\s*/u, '')
    .replace(/[.!?;]+$/u, '')
    .trim();

  if (!value || RESTRICTED_CONTEXT.test(value)) {
    return undefined;
  }

  const locationLabel = value.match(EXPLICIT_LOCATION_LABEL);

  const allowMixed = locationLabel !== null;

  if (locationLabel) {
    value = locationLabel[1].trim();
  }

  value = value
    .replace(FORMAT_LABEL, '')
    .replace(CHOICE_PREFIX, '')
    .replace(CHOICE_SUFFIX, '')
    .trim();

  if (!HAS_ALTERNATIVE_SEPARATOR.test(value)) {
    return undefined;
  }

  const tokens = value.split(ALTERNATIVE_SEPARATOR);

  const formats = new Set<ChoiceToken>();

  for (const token of tokens) {
    const format = normalizeChoiceToken(token, allowMixed);

    if (format === undefined) {
      return undefined;
    }

    formats.add(format);
  }

  if (formats.size < 2) {
    return undefined;
  }

  return [...formats].join(' or ');
}
