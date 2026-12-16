import { describe, expect, it } from 'vitest';

import { htmlToText } from './html-to-text.js';

describe('htmlToText', () => {
  it.each([
    [
      '<p>First paragraph</p><p>Second paragraph</p>',
      'First paragraph\nSecond paragraph',
    ],
    [
      'First line<br />Second line<br>Third line',
      'First line\nSecond line\nThird line',
    ],
    ['<ul><li>React</li><li>TypeScript</li></ul>', 'React\nTypeScript'],
    ['<h2>Requirements</h2><p>React</p>', 'Requirements\nReact'],
    [
      '<p><strong>Requirements:</strong></p><p>Node.js</p>',
      'Requirements:\nNode.js',
    ],
    ['<p> React   &amp;   TypeScript </p>', 'React & TypeScript'],
    ['<p>Досвід роботи з&nbsp;React</p>', 'Досвід роботи з React'],
    [
      '<script>alert(1)</script><style>body{}</style><noscript>Hidden</noscript><p>Visible</p>',
      'Visible',
    ],
    ['<p>   </p>', ''],
  ])('converts HTML "%s"', (html, expected) => {
    expect(htmlToText(html)).toBe(expected);
  });

  it('removes source-specific elements only when requested', () => {
    const html = [
      '<p>Requirements</p>',
      '<a href="#reply-btn-id">Apply</a>',
    ].join('');

    expect(htmlToText(html)).toBe('Requirements\nApply');

    expect(htmlToText(html, ['a[href*="#reply-btn-id"]'])).toBe('Requirements');
  });
});
