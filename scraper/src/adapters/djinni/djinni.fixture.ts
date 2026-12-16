import type { DjinniJobPosting } from './djinni.schema.js';

/** Representative structured posting with monthly pay and experience in months. */
export const DJINNI_JOB_FIXTURE: DjinniJobPosting = {
  '@type': 'JobPosting',
  identifier: 861129,
  title: 'Junior Full Stack Developer',
  description: 'Experience with React, Next.js, Node.js and TypeScript',

  url: 'https://djinni.co/jobs/861129-junior-full-stack-developer/',

  category: 'Fullstack',
  employmentType: 'FULL_TIME',
  jobLocationType: 'TELECOMMUTE',
  datePosted: '2026-12-04T14:21:46.128108',

  hiringOrganization: {
    name: 'TenThousand',
  },

  experienceRequirements: {
    monthsOfExperience: 6,
  },

  baseSalary: {
    currency: 'USD',
    value: {
      minValue: 400,
      maxValue: 800,
      unitText: 'MONTH',
    },
  },
};

/** Embed supplied postings and pagination in an offline Djinni page. */
export function createDjinniHtml(
  jobs: unknown[] = [DJINNI_JOB_FIXTURE],
  pagination = '',
): string {
  return `
    <!DOCTYPE html>
    <html>
      <head>
        <title>Вакансії на Djinni – Djinni</title>

        <script type="application/ld+json">
          ${JSON.stringify(jobs)}
        </script>
      </head>

      <body>
        <div class="job-item" id="job-item-861129">
          <span class="location-text">
            Країни Європи та Україна
          </span>

          <span>
            <svg>
              <use href="/static/icons/bootstrap-icons.svg#translate">
              </use>
            </svg>
            Англійська - B2
          </span>

          <span>
            <svg>
              <use href="/static/icons/bootstrap-icons.svg#laptop">
              </use>
            </svg>
            Тільки віддалено
          </span>
        </div>

        <ul class="pagination pagination_with_numbers">
          ${pagination}
        </ul>
      </body>
    </html>
  `;
}
