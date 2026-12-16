import { JobCategory } from '../../common/enums/job.enums.js';

/** Translate DOU search categories into shared development specializations. */
export const DOU_CATEGORY_MAP: Record<string, JobCategory> = {
  'front end': JobCategory.FRONTEND,
  'node.js': JobCategory.BACKEND,
  blockchain: JobCategory.BLOCKCHAIN,

  '.net': JobCategory.BACKEND,
  python: JobCategory.BACKEND,
  php: JobCategory.BACKEND,
  golang: JobCategory.BACKEND,
  ruby: JobCategory.BACKEND,
};
