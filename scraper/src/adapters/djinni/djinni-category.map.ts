import { JobCategory } from '../../common/enums/job.enums.js';

/** Map normalized Djinni category labels to development specializations. */
export const DJINNI_CATEGORY_MAP: Record<string, JobCategory> = {
  frontend: JobCategory.FRONTEND,
  'react.js': JobCategory.FRONTEND,
  react: JobCategory.FRONTEND,
  angular: JobCategory.FRONTEND,
  'vue.js': JobCategory.FRONTEND,
  vue: JobCategory.FRONTEND,

  backend: JobCategory.BACKEND,
  'node.js': JobCategory.BACKEND,
  nodejs: JobCategory.BACKEND,
  php: JobCategory.BACKEND,
  laravel: JobCategory.BACKEND,
  python: JobCategory.BACKEND,
  golang: JobCategory.BACKEND,
  '.net': JobCategory.BACKEND,
  'asp.net': JobCategory.BACKEND,

  fullstack: JobCategory.FULLSTACK,

  blockchain: JobCategory.BLOCKCHAIN,
  solidity: JobCategory.BLOCKCHAIN,
  web3: JobCategory.BLOCKCHAIN,
};
