import { normalizeText } from '../common/utils/normalize-text.js';

const excluded =
  /\b(?:a?qa|sdet|test(?:er|ing)?|quality assurance|devops|support|sales|marketing|designer|manager|analyst|recruiter|advocate|relations|instructor|teacher|business develop(?:er|ment)|embedded|firmware|ios|android|react native|mobile|security|talent pool|academy)\b|академі|курс[иу]|викладач|тестуваль|менеджер|аналітик|дизайнер|кадровий резерв/iu;
const specialization =
  /\b(?:front[ -]?end|back[ -]?end|full[ -]?stack|web3?|dapps?|blockchain|smart[ -]?contracts?|solidity|evm|react|next\.?js|nest\.?js|node\.?js|typescript|javascript|indexer)\b|фронтенд|бекенд|фулстек/iu;

/** A developer title is required even when the description mentions our stack. */
export function developerTitle(value: string) {
  const title = normalizeText(value);
  return (
    !excluded.test(title) &&
    /\b(?:engineer|developer|programmer|intern|trainee)\b|розробни[кц]|програміст/iu.test(
      title,
    ) &&
    (specialization.test(title) ||
      /\b(?:software|product) engineer\b/iu.test(title))
  );
}

/** Narrow broad engineering titles using the posting and omit explicit candidate pools. */
export function developerListing(job: { title: string; description: string }) {
  return (
    developerTitle(job.title) &&
    (specialization.test(normalizeText(job.title)) ||
      /\b(?:javascript|typescript|react|next\.?js|node\.?js|nest\.?js|solidity|smart contracts?)\b/iu.test(
        job.description,
      )) &&
    !/\b(?:building (?:our |an? )?(?:internal )?talent pool|no (?:current|open) vacancies|this (?:vacancy|position) (?:is|has been) (?:closed|filled))\b|вакансі[яю] закрит[ао]/iu.test(
      job.description,
    )
  );
}
