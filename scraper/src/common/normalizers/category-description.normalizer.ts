import { JobCategory } from '../enums/job.enums.js';
import { normalizeText } from '../utils/normalize-text.js';

const RESPONSIBILITIES_HEADING =
  /^(?:responsibilities|key responsibilities(?: and your contribution)?|what (?:you will|you'll) do|your responsibilities|твій вплив ми бачимо у)$/iu;

const ROLE_HEADING =
  /^(?:role|job summary|job description|about the role|about the position)$/iu;

const OTHER_SECTION_HEADING =
  /^(?:requirements|must have|nice to have|required qualifications|qualifications|what we offer|we offer|benefits|about (?:us|the company)|compensation(?: and working conditions)?|our tech stack|tech stack|our next steps)$/iu;

const CROSS_LAYER_SCOPE =
  /\b(?:contribut(?:e|ing)|work(?:ing)?|deliver(?:ing)?(?:\s+functionality)?)\s+across\s+(?:both\s+)?(?:front[\s-]?end\s+(?:and|&)\s+back[\s-]?end|back[\s-]?end(?:\s+(?:and|&)\s+|\s*,\s*)front[\s-]?end)\b/iu;

const BACKEND_RESPONSIBILITY =
  /^(?:develop|build|implement|maintain)\s+(?:and\s+(?:develop|build|maintain)\s+)?back[\s-]?end\s+(?:services|applications|systems|components)\b/iu;

const FRONTEND_RESPONSIBILITY =
  /^(?:(?:develop|build|implement|maintain)\s+(?:and\s+(?:develop|build|maintain)\s+)?front[\s-]?end\s+(?:applications|interfaces|components|features)|work\s+with\s+front[\s-]?end\s+technologies)\b/iu;

// Explicit description of the advertised role.
const BACKEND_ROLE_STATEMENT =
  /(?:^|[.!?]\s+)(?:we(?: are|'re) looking for\s+(?:a|an)\s+|as\s+(?:a|an)\s+)(?:(?:senior|middle|junior|lead|strong)\s+)*back[\s-]?end\s+(?:software\s+)?(?:developer|engineer|architect|programmer)\b/iu;

// Explicit primary development direction.
const BACKEND_PRIMARY_SCOPE =
  /\byou(?:'ll| will)\s+focus\s+on\s+back[\s-]?end\s+development\b/iu;

// Backend architecture ownership.
const BACKEND_ARCHITECTURE_RESPONSIBILITY =
  /^design\s+and\s+(?:evolve|maintain|develop)\s+back[\s-]?end\s+services\s+and\s+(?:the\s+)?(?:overall\s+)?(?:platform|system|application)\s+architecture\b/iu;

// Explicit cross-layer feature development in Ukrainian.
const UKRAINIAN_FULLSTACK_DELIVERY =
  /^(?:розроб\p{L}*|реаліз\p{L}*)\s+.*\bend[\s-]+to[\s-]+end\s*\(\s*(?:front[\s-]?end\s*(?:\+|&|and)\s*back[\s-]?end|back[\s-]?end\s*(?:\+|&|and)\s*front[\s-]?end)\s*\)/iu;

/** Infer development scope from explicit role statements and responsibilities. */
export function normalizeCategoryFromDescription(
  description: string,
): JobCategory | undefined {
  let inResponsibilities = false;
  let inOtherSection = false;

  let hasBackendResponsibility = false;
  let hasFrontendResponsibility = false;
  let hasExplicitBackendScope = false;

  const lines = normalizeText(description)
    .split('\n')
    .map((line) =>
      line
        .trim()
        .replace(/^[-•*]\s*/u, '')
        .trim(),
    )
    .filter(Boolean);

  for (const line of lines) {
    const heading = line.replace(/:$/u, '').trim();

    if (RESPONSIBILITIES_HEADING.test(heading)) {
      inResponsibilities = true;
      inOtherSection = false;
      continue;
    }

    if (ROLE_HEADING.test(heading)) {
      inResponsibilities = false;
      inOtherSection = false;
      continue;
    }

    if (OTHER_SECTION_HEADING.test(heading) || line.endsWith(':')) {
      inResponsibilities = false;
      inOtherSection = true;
      continue;
    }

    const isExplicitRoleStatement = /\bin this role\b/iu.test(line);

    if (
      (inResponsibilities || isExplicitRoleStatement) &&
      CROSS_LAYER_SCOPE.test(line)
    ) {
      return JobCategory.FULLSTACK;
    }

    if (
      !inOtherSection &&
      (BACKEND_ROLE_STATEMENT.test(line) || BACKEND_PRIMARY_SCOPE.test(line))
    ) {
      hasExplicitBackendScope = true;
    }

    if (!inResponsibilities) {
      continue;
    }

    if (UKRAINIAN_FULLSTACK_DELIVERY.test(line)) {
      return JobCategory.FULLSTACK;
    }

    if (BACKEND_ARCHITECTURE_RESPONSIBILITY.test(line)) {
      hasExplicitBackendScope = true;
      hasBackendResponsibility = true;
    }

    if (BACKEND_RESPONSIBILITY.test(line)) {
      hasBackendResponsibility = true;
    }

    if (FRONTEND_RESPONSIBILITY.test(line)) {
      hasFrontendResponsibility = true;
    }
  }

  if (hasBackendResponsibility && hasFrontendResponsibility) {
    return JobCategory.FULLSTACK;
  }

  if (hasExplicitBackendScope && !hasFrontendResponsibility) {
    return JobCategory.BACKEND;
  }

  return undefined;
}
