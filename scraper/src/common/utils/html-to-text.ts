import * as cheerio from 'cheerio';

/** Strip markup and excluded elements while retaining paragraph and line boundaries. */
export function htmlToText(
  html: string,
  removeSelectors: readonly string[] = [],
): string {
  const $ = cheerio.load(html);

  $('script, style, noscript').remove();

  for (const selector of removeSelectors) {
    $(selector).remove();
  }

  $('br').replaceWith('\n');

  $('p, li, div, h1, h2, h3, h4, h5, h6').each((_, element) => {
    $(element).append('\n');
  });

  return $('body')
    .text()
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
