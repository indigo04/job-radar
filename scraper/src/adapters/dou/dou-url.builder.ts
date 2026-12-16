import { DOU_CONFIG, type DouSearchQuery } from './dou.config.js';

/** Build a DOU query for one experience band and the configured remote filter. */
export function buildDouSearchUrl(
  query: DouSearchQuery,
  experienceLevel: string,
): string {
  const url = new URL('/vacancies/', DOU_CONFIG.baseUrl);

  if (query.category) {
    url.searchParams.set('category', query.category);
  }

  if (query.search) {
    url.searchParams.set('search', query.search);
  }

  url.searchParams.set('exp', experienceLevel);

  if (DOU_CONFIG.remote) {
    url.searchParams.set('remote', '');
  }

  return url.href;
}
