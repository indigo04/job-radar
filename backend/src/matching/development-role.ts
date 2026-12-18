/**
 * Identify the advertised occupation from the title. The employer's industry,
 * team members and preferred tools in the description do not establish a role.
 */
const testing =
  /\b(?:sdet|business developer|(?:qa|test automation) developer|software (?:development )?(?:engineer|developer) in test)\b/iu;
const developer =
  /\b(?:developer|programmer|(?:software|front[ -]?end|back[ -]?end|full[ -]?stack|blockchain|web3?|solidity) engineer)\b|розробни[кц]|програміст/iu;
const otherOccupations = [
  /\b(?:sales|bizdev|business development|lead gen(?:eration)?|affiliate manager|account executive|media buyer)\b/iu,
  /\b(?:marketing|marketer|growth|seo|smm|community manager|content (?:creator|manager)|copywriter)\b/iu,
  /\b(?:aml|kyc|kyt|compliance|analyst|game mathematician|transaction monitoring|investigator)\b/iu,
  /\b(?:a?qa|quality assurance|test automation|test engineer|tester|technical support|support (?:agent|manager|specialist|engineer))\b/iu,
  /\b(?:recruiter|talent acquisition|designer|project manager|product (?:manager|owner)|customer support)\b/iu,
  /продаж[уіа]|маркетинг|маркетолог|рекрутер|копірайтер|підтримки|комплаєнс|аналітик|тестувальни[кц]|фінансового моніторингу/iu,
];

/** Keep ambiguous titles and engineers building tools for a non-engineering team. */
export function allowsDevelopmentRole(title: string) {
  const normalized = title.replace(/\s+/gu, ' ');
  return (
    !testing.test(normalized) &&
    (developer.test(normalized) ||
      !otherOccupations.some((pattern) => pattern.test(normalized)))
  );
}
