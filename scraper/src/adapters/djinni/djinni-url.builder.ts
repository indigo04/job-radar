import { DJINNI_CONFIG } from './djinni.config.js';

/** Encode repeated experience and work-format filters for one Djinni results page. */
export function buildDjinniUrl(page = 1): string {
  const url = new URL('/jobs/', DJINNI_CONFIG.baseUrl);

  url.searchParams.set(
    'any_of_keywords',
    DJINNI_CONFIG.keywords.join(' '),
  );

  url.searchParams.set('search_type', 'basic-search');

  for (const level of DJINNI_CONFIG.experienceLevels) {
    url.searchParams.append('exp_level', level);
  }

  for (const format of DJINNI_CONFIG.workFormats) {
    url.searchParams.append('format', format);
  }

  url.searchParams.set('sortby', DJINNI_CONFIG.sortBy);

  url.searchParams.set('page', String(page));

  return url.href;
}