import { z } from 'zod';
import { boards } from '../adapters/web3/web3.adapter.js';
import { careerBoards } from '../adapters/careers/career-boards.js';
import { breezyEmployers } from '../adapters/careers/breezy.js';
import { pages } from '../adapters/careers/careers.parser.js';
import type { PublicationSource } from '../backend-api/publication-check.schema.js';

/** Separate fixed JSON endpoints from validated public detail pages. */
export type Visit =
  | { kind: 'page'; url: string }
  | { kind: 'robota'; url: string; company: string }
  | { kind: 'jobico'; slug: string };

const paths = {
  DJINNI: /^https:\/\/djinni\.co\/jobs\/(\d+)(?:-[a-z0-9-]+)?\/$/iu,
  DOU: /^https:\/\/jobs\.dou\.ua\/companies\/[\w-]+\/vacancies\/(\d+)\/$/iu,
  WEB3_CAREER: /^https:\/\/web3\.career\/[a-z0-9_-]+\/(\d+)$/iu,
  FIND_WEB3: /^https:\/\/findweb3\.com\/job\/([a-f0-9]{24})$/u,
};

/** Only allow previously configured employers and canonical paths for the stored ID. */
function employerPage(
  source: 'CAREERS' | 'ASHBY_WEB3' | 'LEVER_WEB3',
  id: string,
  url: string,
) {
  const [slug, uuid] = id.split(':');
  if (source === 'CAREERS') {
    const breezy = /^breezy:([\w-]+):([a-f\d]{12,16})$/u.exec(id);
    if (breezy)
      return (
        Object.hasOwn(breezyEmployers, breezy[1]) &&
        url.startsWith(
          'https://' + breezy[1] + '.breezy.hr/p/' + breezy[2] + '-',
        ) &&
        /^https:\/\/[\w-]+\.breezy\.hr\/p\/[\w-]+$/u.test(url)
      );
    const page = pages.find((entry) => entry.company === slug);
    if (page) {
      const prefix = new URL(page.index).origin + page.path;
      return (
        /^[\w-]{1,200}$/u.test(uuid) &&
        id === slug + ':' + uuid &&
        (url === prefix + uuid || url === prefix + uuid + '/')
      );
    }
  }
  if (!z.uuid().safeParse(uuid).success || id !== slug + ':' + uuid)
    return false;
  const ashby =
    source === 'CAREERS'
      ? careerBoards[0].employers
      : boards.ASHBY_WEB3.employers;
  const lever =
    source === 'CAREERS'
      ? careerBoards[1].employers
      : boards.LEVER_WEB3.employers;
  return (
    (source !== 'LEVER_WEB3' &&
      Object.hasOwn(ashby, slug) &&
      url === 'https://jobs.ashbyhq.com/' + slug + '/' + uuid) ||
    (source !== 'ASHBY_WEB3' &&
      Object.hasOwn(lever, slug) &&
      url === 'https://jobs.lever.co/' + slug + '/' + uuid)
  );
}

/** Build a request only when the stored source, URL and external identifier agree. */
export function planVisit(
  source: PublicationSource,
  id: string,
  url: string,
): Visit | undefined {
  if (source === 'ROBOTA_UA') {
    const parts = /^https:\/\/robota\.ua\/company(\d+)\/vacancy(\d+)$/u.exec(
      url,
    );
    if (parts?.[2] === id)
      return {
        kind: 'robota',
        company: parts[1],
        url: 'https://api.rabota.ua/vacancy/?id=' + id,
      };
    return;
  }
  if (source === 'JOBICO') {
    const slug =
      /^https:\/\/jobico\.io\/jobs\/([a-zA-Z0-9_-]{1,200})\/?(?:\?[^#\s]*)?$/u.exec(
        url,
      )?.[1];
    if (slug && /^[a-f\d]{24}$/u.test(id)) return { kind: 'jobico', slug };
    return;
  }
  const valid =
    source === 'CAREERS' || source === 'ASHBY_WEB3' || source === 'LEVER_WEB3'
      ? employerPage(source, id, url)
      : paths[source].exec(url)?.[1] === id;
  if (valid) return { kind: 'page', url };
}
