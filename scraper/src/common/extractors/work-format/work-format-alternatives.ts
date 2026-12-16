import { WorkFormat } from '../../enums/job.enums.js';
import { normalizeText } from '../../utils/normalize-text.js';

import { shouldIgnoreWorkFormatContext } from './work-format-context.js';
import { extractEnglishWorkFormats } from './work-format-english.js';
import { extractUkrainianWorkFormats } from './work-format-ukrainian.js';

const ALTERNATIVE_SEPARATOR = /\s+(?:or|або|чи)\s+|\s*[/|]\s*/iu;

const UKRAINIAN_HOME_ALTERNATIVE_PATTERN = /^(?:вдома|удома)$/iu;

const UKRAINIAN_ADJECTIVE_PATTERN =
  /^(?:віддален|дистанційн|гібридн|офісн)(?:а|ий|е|і|ої|ого|ою|ому|им|ій|их|ими)$/iu;

const UKRAINIAN_SHARED_NOUN_PATTERN =
  /(?:^|\s)(робота|роботи|роботу|роботою|формат роботи|формату роботи|форматом роботи|графік роботи|графіку роботи)$/iu;

const EXPERIENCE_ALTERNATIVE_PATTERN =
  /(?<!\p{L})досвід\s+(?:віддаленої|дистанційної|офісної|гібридної)\s+(?:або|чи|\/|\|)\s+(?:віддаленої|дистанційної|офісної|гібридної)\s+роботи(?!\p{L})/iu;

/** Supply a trailing work noun to earlier coordinated Ukrainian adjectives. */
function expandSharedUkrainianNouns(parts: string[]): string[] {
  const lastPart = parts[parts.length - 1];

  const sharedNoun = lastPart.match(UKRAINIAN_SHARED_NOUN_PATTERN)?.[1];

  if (!sharedNoun) {
    return parts;
  }

  return parts.map((part, index) => {
    if (index === parts.length - 1) {
      return part;
    }

    if (UKRAINIAN_ADJECTIVE_PATTERN.test(part)) {
      return `${part} ${sharedNoun}`;
    }

    return part;
  });
}

/** Accept one unambiguous workplace option from a choice. */
function extractAlternativePart(text: string): WorkFormat | undefined {
  const normalized = normalizeText(text);

  // The caller rejects empty parts. Each language extractor checks context.
  if (UKRAINIAN_HOME_ALTERNATIVE_PATTERN.test(normalized)) {
    return WorkFormat.REMOTE;
  }

  const formats = new Set<WorkFormat>([
    ...extractEnglishWorkFormats(normalized),
    ...extractUkrainianWorkFormats(normalized),
  ]);

  if (formats.size !== 1) {
    return undefined;
  }

  return Array.from(formats)[0];
}

/** Require at least two distinct, individually understood work arrangements. */
export function extractAlternativeWorkFormats(text: string): WorkFormat[] {
  const normalized = normalizeText(text)
    .replace(/^[-•*]\s*/, '')
    .replace(/[.!?;]+$/, '')
    .trim();

  if (
    !normalized ||
    shouldIgnoreWorkFormatContext(normalized) ||
    EXPERIENCE_ALTERNATIVE_PATTERN.test(normalized)
  ) {
    return [];
  }

  const parts = normalized
    .split(ALTERNATIVE_SEPARATOR)
    .map((part) => part.trim());

  if (parts.length < 2 || parts.some((part) => !part)) {
    return [];
  }

  const expandedParts = expandSharedUkrainianNouns(parts);

  const formats = new Set<WorkFormat>();

  for (const part of expandedParts) {
    const format = extractAlternativePart(part);

    if (format === undefined) {
      return [];
    }

    formats.add(format);
  }

  if (formats.size < 2) {
    return [];
  }

  return [...formats];
}

/** Prefer remote, then hybrid, then office when the employer offers a choice. */
export function resolveAlternativeWorkFormat(
  text: string,
): WorkFormat | undefined {
  const formats = extractAlternativeWorkFormats(text);

  const priority = [WorkFormat.REMOTE, WorkFormat.HYBRID, WorkFormat.OFFICE];

  return priority.find((format) => formats.includes(format));
}
