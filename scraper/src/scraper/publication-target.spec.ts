import { expect, it } from 'vitest';
import { planVisit } from './publication-target.js';

const uuid = '550e8400-e29b-41d4-a716-446655440000';
const id = 'abcdef123456abcdef123456';
it.each([
  ['ASHBY_WEB3', '0x:' + uuid, 'https://jobs.ashbyhq.com/0x/' + uuid],
  ['LEVER_WEB3', 'crypto:' + uuid, 'https://jobs.lever.co/crypto/' + uuid],
  ['CAREERS', 'airalo:' + uuid, 'https://jobs.lever.co/airalo/' + uuid],
  [
    'CAREERS',
    'clickhouse:' + uuid,
    'https://jobs.ashbyhq.com/clickhouse/' + uuid,
  ],
  ['CAREERS', 'WebbyLab:react', 'https://webbylab.com/vacancies/react/'],
  [
    'CAREERS',
    'Cleveroad:react',
    'https://career.cleveroad.com/vacancies/react',
  ],
  [
    'CAREERS',
    'Softjourn:react',
    'https://softjourn.com/careers/vacancies/react',
  ],
  [
    'CAREERS',
    'breezy:codeminders:abc123abc123',
    'https://codeminders.breezy.hr/p/abc123abc123-react',
  ],
  ['WEB3_CAREER', '42', 'https://web3.career/frontend-dev/42'],
  ['FIND_WEB3', id, 'https://findweb3.com/job/' + id],
] as const)('allows canonical %s posting %s only', (source, key, url) => {
  expect(planVisit(source, key, url)).toEqual({ kind: 'page', url });
  expect(planVisit(source, key, url + '?redirect=x')).toBeUndefined();
  expect(planVisit(source, key + 'x', url)).toBeUndefined();
});
it.each([
  [
    'CAREERS',
    'breezy:unknown:abc123abc123',
    'https://unknown.breezy.hr/p/abc123abc123-job',
  ],
  ['CAREERS', 'WebbyLab:../login', 'https://webbylab.com/vacancies/../login'],
  ['CAREERS', 'WebbyLab:react:extra', 'https://webbylab.com/vacancies/react'],
  ['CAREERS', 'unknown:' + uuid, 'https://jobs.lever.co/unknown/' + uuid],
  [
    'CAREERS',
    'airalo:' + uuid + ':extra',
    'https://jobs.lever.co/airalo/' + uuid,
  ],
  ['ASHBY_WEB3', 'airalo:' + uuid, 'https://jobs.lever.co/airalo/' + uuid],
  ['LEVER_WEB3', '0x:' + uuid, 'https://jobs.ashbyhq.com/0x/' + uuid],
  ['JOBICO', id, 'https://jobico.io/jobs/one/other'],
  ['JOBICO', '42', 'https://jobico.io/jobs/one'],
  ['ROBOTA_UA', '42', 'https://robota.ua/company9/vacancy41'],
  ['ROBOTA_UA', '42', 'https://robota.ua.example.org/company9/vacancy42'],
] as const)(
  'skips invalid or unconfigured %s target %s',
  (source, key, url) => {
    expect(planVisit(source, key, url)).toBeUndefined();
  },
);
it('uses fixed public APIs and discards tracking parameters', () => {
  expect(
    planVisit('JOBICO', id, 'https://jobico.io/jobs/react-dev?utm_source=feed'),
  ).toEqual({ kind: 'jobico', slug: 'react-dev' });
  expect(
    planVisit('ROBOTA_UA', '42', 'https://robota.ua/company1/vacancy42'),
  ).toEqual({
    kind: 'robota',
    url: 'https://api.rabota.ua/vacancy/?id=42',
    company: '1',
  });
});
