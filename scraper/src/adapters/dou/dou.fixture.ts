import type { DouListJob, DouRssJob, DouRawJob } from './dou.schema.js';

/** Expected list-card data for the sample DOU vacancy. */
export const DOU_LIST_JOB_FIXTURE: DouListJob = {
  externalId: '380563',

  title: 'Junior Frontend Developer',

  company: 'Halyard & Keel',

  url: 'https://jobs.dou.ua/companies/halyard-and-keel/vacancies/380563/',

  location: 'віддалено',

  salaryText: '$400–800',

  shortDescription: 'Experience with React and TypeScript',

  dateText: '1 грудня',

  isHot: false,
};

/** Corresponding RSS record with the full description and UTC publication time. */
export const DOU_RSS_JOB_FIXTURE: DouRssJob = {
  externalId: '380563',

  url: DOU_LIST_JOB_FIXTURE.url,

  description: [
    'Must have',
    'React and TypeScript',
    'English at B1 or higher',
    'Nice to have',
    'Next.js and Node.js',
  ].join('\n'),

  publishedAt: '2026-12-01T12:32:58.000Z',
};

/** Joined sample vacancy including the queries that discovered it. */
export const DOU_RAW_JOB_FIXTURE: DouRawJob = {
  ...DOU_LIST_JOB_FIXTURE,

  description: DOU_RSS_JOB_FIXTURE.description,

  publishedAt: DOU_RSS_JOB_FIXTURE.publishedAt,

  searchCategories: ['Front End'],

  searchKeywords: [],

  experienceRanges: ['0-1'],
};

/** Search page with a feed link and a tracked vacancy URL. */
export const DOU_HTML_FIXTURE = `
<!DOCTYPE html>
<html>
<head>
  <title>Вакансії | DOU</title>
</head>
<body>
  <a class="rss"
     href="https://jobs.dou.ua/vacancies/feeds/?exp=0-1&amp;remote&amp;category=Front%20End">
    RSS
  </a>

  <div id="vacancyListId">
    <ul class="lt">
      <li class="l-vacancy">
        <div class="date">1 грудня</div>

        <div class="title">
          <a class="vt"
             href="${DOU_LIST_JOB_FIXTURE.url}?from=list">
            Junior Frontend Developer
          </a>

          <a class="company">
            Halyard &amp; Keel
          </a>

          <span class="salary">$400–800</span>
          <span class="cities">віддалено</span>
        </div>

        <div class="sh-info">
          Experience with React and TypeScript
        </div>
      </li>
    </ul>
  </div>
</body>
</html>
`;

/** Feed sample containing encoded HTML and an application link to remove. */
export const DOU_RSS_FIXTURE = `
<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0">
  <channel>
    <title>DOU Vacancies</title>

    <item>
      <title>Junior Frontend Developer</title>

      <link>${DOU_LIST_JOB_FIXTURE.url}?utm_source=jobsrss</link>

      <description>
        &lt;p&gt;Must have&lt;/p&gt;
        &lt;ul&gt;
          &lt;li&gt;React and TypeScript&lt;/li&gt;
          &lt;li&gt;English at B1 or higher&lt;/li&gt;
        &lt;/ul&gt;
        &lt;p&gt;Nice to have&lt;/p&gt;
        &lt;p&gt;Next.js and Node.js&lt;/p&gt;
        &lt;a href="#reply-btn-id"&gt;Відгукнутись&lt;/a&gt;
      </description>

      <pubDate>Tue, 01 Dec 2026 14:32:58 +0200</pubDate>

      <guid>${DOU_LIST_JOB_FIXTURE.url}?1796128378</guid>
    </item>
  </channel>
</rss>
`.trim();
