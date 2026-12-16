import { JobCategory } from '../enums/job.enums.js';
import { normalizeText } from '../utils/normalize-text.js';

/**
 * Classify an advertised role from its title while separating domain and
 * specialization.
 */
export function normalizeCategoryFromTitle(
  title: string,
): JobCategory | undefined {
  const value = normalizeText(title).toLowerCase();

  const excludedPatterns = [
    /\bqa\b/,
    /\baqa\b/,
    /\btester\b/,
    /\bquality assurance\b/,
    /\bsales\b/,
    /\bmarketing\b/,
    /\brecruiter\b/,
    /\bsourcer\b/,
    /\blead generation\b/,
    /\baffiliate manager\b/,
    /\btechnical support\b/,
    /\btechnical night support\b/,
    /\bproduct support\b/,
    /\btechnical specialist\s*\([^)]*\bbinom\b/,
    /\btechnical integrator\s*\([^)]*\baffiliate\b/,
    /\bwebflow developer\b/,
    /\bgame mathematician\b/,
    /^(?:безкоштовна\s+)?академія\s+full[\s-]?stack\b/u,
    /^full[\s-]?stack\s+academy(?:\s|$)/u,
    /\bcopywriter\b/,
    /\breact native\b/,
    /\baml\b/,
    /\bkyc\b/,
    /\bcompliance\b/,
  ];

  if (excludedPatterns.some((pattern) => pattern.test(value))) {
    return JobCategory.OTHER;
  }

  if (/\bfull[\s-]?stack\b/.test(value)) {
    return JobCategory.FULLSTACK;
  }

  if (/\bfront[\s-]?end\b/.test(value)) {
    return JobCategory.FRONTEND;
  }

  if (/\bback[\s-]?end\b/.test(value)) {
    return JobCategory.BACKEND;
  }

  const isBlockchain =
    /\b(?:blockchain|solidity|web3|smart[\s-]+contracts?)\b/.test(value);

  const isDeveloper =
    /\b(?:developer|engineer|architect|programmer)\b/.test(value) ||
    /розробник|інженер/.test(value);

  if (isBlockchain && isDeveloper) {
    return JobCategory.BLOCKCHAIN;
  }

  return undefined;
}
