/** Context checks for neighboring technologies and parenthesized lists. */
interface RelatedSkillPatterns {
  before: RegExp;
  after: RegExp;
  beforeParenthesis: RegExp;
  afterParenthesis: RegExp;
}

/** Positive and negative evidence for an ambiguous short technology name. */
interface ContextualAliasRule {
  alias: string;
  technicalAfter: RegExp;
  technicalBefore?: RegExp;
  related: RelatedSkillPatterns;
  rejectBefore?: RegExp;
  rejectAfter?: RegExp;
}

const WORD_CHARACTERS = String.raw`\p{L}\p{M}\p{N}_`;

const CONNECTOR = String.raw`(?:\s*[,/+&|]\s*|\s+(?:and|with|та|і|й|з)\s+)`;

const ITEM_END = String.raw`(?=$|\s*(?:[,;!?)/+&|]|\.(?![${WORD_CHARACTERS}]))|\s+(?:and|with|та|і|й|з)\s+)`;

const ITEM_END_PATTERN = new RegExp(`^${ITEM_END}`, 'iu');

const NODE_JS = String.raw`node[. -]?js`;
const NEST_JS = String.raw`nest[. -]?js`;
const REACT = String.raw`react(?:[. -]?js)?`;
const EXPRESS = String.raw`express(?:[. -]?js)?`;
const TYPESCRIPT = String.raw`typescript`;
const POSTGRESQL = String.raw`postgresql|postgres|psql`;

/** Match related technologies on either side of a candidate alias. */
function createRelatedSkillPatterns(source: string): RelatedSkillPatterns {
  const skill = `(?:${source})`;
  const leftBoundary = `(?<![${WORD_CHARACTERS}])`;

  return {
    before: new RegExp(`${leftBoundary}${skill}${CONNECTOR}$`, 'iu'),

    after: new RegExp(`^${CONNECTOR}${skill}${ITEM_END}`, 'iu'),

    beforeParenthesis: new RegExp(
      String.raw`${leftBoundary}${skill}\s*\(\s*$`,
      'iu',
    ),

    afterParenthesis: new RegExp(String.raw`^\s*\(\s*${skill}\s*\)`, 'iu'),
  };
}

/** Evidence required to interpret ambiguous short names as technical skills. */
export const CONTEXTUAL_ALIAS_RULES: Readonly<
  Partial<Record<string, ContextualAliasRule>>
> = {
  NestJS: {
    alias: 'nest',

    technicalAfter:
      /^\s+(?:framework|developers?|backend\s+framework|modules?|controllers?|dependency\s+injection)\b/i,

    related: createRelatedSkillPatterns(
      `${NODE_JS}|${TYPESCRIPT}|${POSTGRESQL}`,
    ),

    rejectBefore: /\b(?:google|birds?|empty|wasps?|hornets?)\s+$/i,

    rejectAfter:
      /^\s+(?:thermostats?|cameras?|smart\s+home|devices?|products?|of\s+birds|in\s+a\s+tree)\b/i,
  },

  'Node.js': {
    alias: 'node',

    technicalAfter:
      /^\s+(?:runtime|developers?|backend\s+developers?|development\s+environment)\b/i,

    related: createRelatedSkillPatterns(
      `${NEST_JS}|${EXPRESS}|${TYPESCRIPT}|${POSTGRESQL}`,
    ),

    rejectBefore:
      /\b(?:network|blockchain|ethereum|bitcoin|dom|tree|graph|root|leaf|cluster|validator|parent|child|full|distributed)\s+$/i,

    rejectAfter:
      /^\s+in\s+(?:a|the)\s+(?:linked\s+list|distributed\s+network)\b/i,
  },

  'Next.js': {
    alias: 'next',

    technicalAfter: /^\s+(?:framework|developers?|frontend\s+framework)\b/i,

    related: createRelatedSkillPatterns(REACT),

    rejectAfter:
      /^\s+(?:steps?|week|month|year|level|generation|position|candidate|interview|project|page)\b/i,
  },

  C: {
    alias: 'c',

    technicalAfter:
      /^\s+(?:programming(?:\s+language)?|language|developers?|development|compiler|code)\b/i,

    technicalBefore:
      /\b(?:embedded|written\s+in|programming\s+in|developing\s+in|development\s+in|experience\s+with)\s+$/i,

    related: createRelatedSkillPatterns(String.raw`c\+\+|c#|rust|assembly`),

    rejectBefore:
      /\b(?:vitamin|grade|class|category|hepatitis|option|plan|section|type)\s+$/i,

    rejectAfter: /^[-\s]+(?:level|suite|section|grade)\b/i,
  },

  Bun: {
    alias: 'bun',

    technicalAfter:
      /^\s+(?:runtime|package\s+manager|bundler|test\s+runner|developers?)\b/i,

    technicalBefore:
      /\b(?:javascript\s+runtime|typescript\s+runtime|package\s+manager)\s*:?\s+$/i,

    related: createRelatedSkillPatterns(
      `${NODE_JS}|deno|${TYPESCRIPT}|javascript`,
    ),

    rejectBefore: /\b(?:hot|sweet|steamed|burger|cinnamon|bread)\s+$/i,

    rejectAfter: /^\s+(?:recipes?|bread|dough|bakery|hairstyles?)\b/i,
  },

  Yup: {
    alias: 'yup',

    technicalAfter:
      /^\s+(?:schema(?:s)?|validation|validators?|library|resolver)\b/i,

    technicalBefore:
      /\b(?:validation\s+(?:with|using)|schema\s+validation\s+(?:with|using))\s+$/i,

    related: createRelatedSkillPatterns(
      String.raw`formik|zod|react[\s-]+hook[\s-]+form|rhf`,
    ),

    rejectAfter: /^\s*,?\s*(?:we|you|they|it|that|i|sure|of\s+course)\b/i,
  },

  Spring: {
    alias: 'spring',

    technicalAfter:
      /^\s+(?:framework|developers?|mvc|security|data|cloud|webflux|boot)\b/i,

    technicalBefore:
      /\b(?:experience\s+with|knowledge\s+of|java\s+framework)\s*:?\s+$/i,

    related: createRelatedSkillPatterns(
      String.raw`java|kotlin|spring[\s-]?boot`,
    ),

    rejectBefore: /\b(?:next|last|this|early|late|during)\s+$/i,

    rejectAfter:
      /^\s+(?:season|semester|break|holidays?|collection|water|flowers?)\b/i,
  },

  'Ruby on Rails': {
    alias: 'ror',

    technicalAfter:
      /^\s+(?:framework|developers?|development|applications?)\b/i,

    technicalBefore: /\b(?:experience\s+with|ruby\s+framework)\s*:?\s+$/i,

    related: createRelatedSkillPatterns(String.raw`ruby|sidekiq`),

    rejectBefore: /\b(?:annual|financial|expected|investment)\s+$/i,
  },

  Gin: {
    alias: 'gin',

    technicalAfter:
      /^\s+(?:(?:web|http|backend)\s+framework|framework|middleware|developers?|router)\b/i,

    technicalBefore:
      /\b(?:go|golang)(?:\s+(?:web|http))?(?:\s+framework)?\s+$/i,

    related: createRelatedSkillPatterns(
      String.raw`golang|go|gofiber(?:/fiber)?`,
    ),

    rejectBefore: /\b(?:dry|london\s+dry|distilled|premium)\s+$/i,

    rejectAfter:
      /^\s+(?:and\s+tonic|tonic|cocktails?|drinks?|bottles?|distillery)\b/i,
  },

  Fiber: {
    alias: 'fiber',

    technicalAfter:
      /^\s+(?:(?:web|http|backend)\s+framework|framework|middleware|developers?|router)\b/i,

    technicalBefore:
      /\b(?:go|golang)(?:\s+(?:web|http))?(?:\s+framework)?\s+$/i,

    related: createRelatedSkillPatterns(String.raw`golang|go|gin-gonic/gin`),

    rejectBefore:
      /\b(?:dietary|carbon|optical|natural|synthetic|soluble|insoluble|glass)\s+$/i,

    rejectAfter:
      /^\s+(?:optics?|cables?|supplements?|materials?|content|intake|reinforcement)\b/i,
  },

  Phoenix: {
    alias: 'phoenix',

    technicalAfter:
      /^\s+(?:(?:web|backend)\s+framework|framework|liveview|developers?|channels?|controllers?|applications?)\b/i,

    technicalBefore: /\belixir(?:\s+web)?(?:\s+framework)?\s+$/i,

    related: createRelatedSkillPatterns(String.raw`elixir`),

    rejectBefore: /\b(?:mythical|legendary|ancient)\s+$/i,

    rejectAfter:
      /^\s*,?\s*(?:arizona|city|bird|airport|metropolitan|mythology)\b/i,
  },

  'Oracle Database': {
    alias: 'oracle',

    technicalAfter:
      /^\s+(?:sql|pl\/sql|rdbms|databases?|db|database\s+developers?)\b/i,

    technicalBefore: /\b(?:relational\s+database|database|rdbms)\s*:?\s+$/i,

    related: createRelatedSkillPatterns(
      String.raw`postgresql|postgres|mysql|mariadb|sql[\s-]+server|mssql`,
    ),

    rejectBefore:
      /\b(?:ancient|divine|blockchain|decentralized|price|data)\s+$/i,

    rejectAfter:
      /^\s+(?:cloud|corporation|java|linux|erp|netsuite|of\s+delphi)\b/i,
  },

  Polygon: {
    alias: 'polygon',

    technicalAfter:
      /^\s+(?:blockchain|network|chain|mainnet|testnet|pos|zkevm)\b/i,

    technicalBefore:
      /\b(?:deploy(?:ing)?\s+(?:smart\s+contracts?\s+)?(?:on|to)|blockchain|network)\s*:?\s+$/i,

    related: createRelatedSkillPatterns(
      String.raw`ethereum|arbitrum|solidity|evm`,
    ),

    rejectBefore: /\b(?:regular|irregular|convex|concave|geometric)\s+$/i,

    rejectAfter:
      /^\s+(?:rendering|geometry|mesh|meshes|shapes?|vertices|triangulation|modeling|modelling)\b/i,
  },

  Optimism: {
    alias: 'optimism',

    technicalAfter:
      /^\s+(?:blockchain|network|chain|mainnet|testnet|rollup|l2)\b/i,

    technicalBefore:
      /\b(?:deploy(?:ing)?\s+(?:smart\s+contracts?\s+)?(?:on|to)|blockchain|network)\s*:?\s+$/i,

    related: createRelatedSkillPatterns(
      String.raw`ethereum|arbitrum|solidity|evm`,
    ),

    rejectBefore: /\b(?:cautious|great|growing|renewed|natural|excessive)\s+$/i,

    rejectAfter:
      /^\s+(?:and\s+enthusiasm|and\s+confidence|about|regarding|for\s+the\s+future)\b/i,
  },

  Base: {
    alias: 'base',

    technicalAfter:
      /^\s+(?:blockchain|network|chain|mainnet|testnet|rollup|l2)\b/i,

    technicalBefore:
      /\b(?:deploy(?:ing)?\s+(?:smart\s+contracts?\s+)?(?:on|to)|blockchain|network)\s*:?\s+$/i,

    related: createRelatedSkillPatterns(
      String.raw`ethereum|arbitrum|solidity|evm`,
    ),

    rejectBefore:
      /\b(?:code|customer|user|client|data|knowledge|database|installation|existing)\s+$/i,

    rejectAfter:
      /^\s+(?:salary|pay|class|url|price|rate|camp|image|component|configuration)\b/i,
  },

  Avalanche: {
    alias: 'avalanche',

    technicalAfter:
      /^\s+(?:blockchain|network|chain|mainnet|testnet|c-chain|p-chain|x-chain)\b/i,

    technicalBefore:
      /\b(?:deploy(?:ing)?\s+(?:smart\s+contracts?\s+)?(?:on|to)|blockchain|network)\s*:?\s+$/i,

    related: createRelatedSkillPatterns(
      String.raw`ethereum|solana|arbitrum|solidity|evm`,
    ),

    rejectBefore: /\b(?:snow|mountain|massive|deadly|dangerous)\s+$/i,

    rejectAfter: /^\s+(?:of|warning|risk|danger|rescue|protection)\b/i,
  },

  Anchor: {
    alias: 'anchor',

    technicalAfter:
      /^\s+(?:framework|programs?|smart\s+contracts?|idl|accounts?)\b/i,

    technicalBefore:
      /\b(?:solana(?:\s+framework)?|smart\s+contract\s+framework)\s*:?\s+$/i,

    related: createRelatedSkillPatterns(String.raw`solana|rust`),

    rejectBefore: /\b(?:ship|boat|news|html|navigation|page|link|text)\s+$/i,

    rejectAfter:
      /^\s+(?:tags?|text|links?|points?|positions?|elements?|buttons?|chains?)\b/i,
  },

  Alchemy: {
    alias: 'alchemy',

    technicalAfter:
      /^\s+(?:sdk|api|rpc|node\s+provider|blockchain\s+infrastructure|web3\s+infrastructure)\b/i,

    technicalBefore:
      /\b(?:blockchain\s+infrastructure|rpc\s+provider|web3\s+infrastructure)\s*:?\s+$/i,

    related: createRelatedSkillPatterns(
      String.raw`ethereum|solana|infura|viem|wagmi|ethers(?:\.js|js)?`,
    ),

    rejectBefore: /\b(?:ancient|medieval|spiritual|traditional|magical)\s+$/i,

    rejectAfter: /^\s+(?:of|games?|potions?|magic|recipes?)\b/i,
  },

  Slither: {
    alias: 'slither',

    technicalAfter:
      /^\s+(?:static\s+analy[sz](?:er|is)|analy[sz]er|security\s+tool|detectors?|audit\s+tool)\b/i,

    technicalBefore:
      /\b(?:static\s+analy[sz](?:er|is)|smart\s+contract\s+analy[sz]er|security\s+tool)\s*:?\s+$/i,

    related: createRelatedSkillPatterns(
      String.raw`solidity|foundry|hardhat|certora`,
    ),

    rejectBefore: /\b(?:snakes?|serpents?)\s+$/i,

    rejectAfter: /^\s+(?:across|along|through|away|into|under)\b/i,
  },

  Echidna: {
    alias: 'echidna',

    technicalAfter:
      /^\s+(?:fuzzer|fuzzing|fuzz\s+testing|property-based\s+testing|security\s+tool)\b/i,

    technicalBefore:
      /\b(?:smart\s+contract\s+fuzzer|fuzzer|fuzz\s+testing\s+(?:with|using))\s*:?\s+$/i,

    related: createRelatedSkillPatterns(
      String.raw`solidity|foundry|hardhat|certora`,
    ),

    rejectBefore: /\b(?:wild|australian|short-beaked|long-beaked)\s+$/i,

    rejectAfter: /^\s+(?:animals?|species|habitat|population|mammals?)\b/i,
  },

  Helm: {
    alias: 'helm',

    technicalAfter:
      /^\s+(?:charts?|releases?|repositories|repository|templates?|package\s+manager)\b/i,

    technicalBefore:
      /\b(?:kubernetes(?:\s+package\s+manager)?|package\s+manager)\s*:?\s+$/i,

    related: createRelatedSkillPatterns(String.raw`kubernetes|k8s`),

    rejectBefore: /\b(?:at\s+the|take\s+the|took\s+the|ship's|ship|boat)\s+$/i,

    rejectAfter: /^\s+(?:of\s+the|steering|wheel)\b/i,
  },

  Render: {
    alias: 'render',

    technicalAfter:
      /^\s+(?:hosting|cloud\s+platform|deployment\s+platform|hosting\s+platform)\b/i,

    technicalBefore:
      /\b(?:deploy(?:ing|ed)?\s+(?:to|on)|host(?:ing|ed)?\s+on|deployment\s+(?:to|on)|hosting|cloud\s+platform)\s*:?\s+$/i,

    related: createRelatedSkillPatterns(
      String.raw`vercel|netlify|digital[\s-]?ocean|cloudflare`,
    ),

    rejectBefore:
      /\b(?:server-side|client-side|initial|conditional|repeated)\s+$/i,

    rejectAfter:
      /^\s+(?:(?:the|a|an)\s+)?(?:components?|pages?|elements?|html|jsx|ui|images?|props|templates?|content)\b/i,
  },

  Yarn: {
    alias: 'yarn',

    technicalAfter:
      /^\s+(?:package\s+manager|workspaces?|lockfile|install|add)\b/i,

    technicalBefore:
      /\b(?:package\s+manager|dependency\s+management\s+with)\s*:?\s+$/i,

    related: createRelatedSkillPatterns(String.raw`npm|pnpm`),

    rejectBefore: /\b(?:wool|cotton|knitting|acrylic|colored|coloured)\s+$/i,

    rejectAfter: /^\s+(?:balls?|fibers?|fibres?|knitting|spinning)\b/i,
  },

  Rollup: {
    alias: 'rollup',

    technicalAfter: /^\s+(?:bundler|plugins?|configuration|build\s+tool)\b/i,

    technicalBefore:
      /\b(?:bundler|module\s+bundler|javascript\s+bundler|build\s+tool)\s*:?\s+$/i,

    related: createRelatedSkillPatterns(String.raw`vite|webpack|esbuild`),

    rejectBefore:
      /\b(?:optimistic|zk|zero-knowledge|blockchain|ethereum|layer\s+2|l2)\s+$/i,

    rejectAfter: /^\s+(?:of|transactions?|banners?|reports?)\b/i,
  },

  Parcel: {
    alias: 'parcel',

    technicalAfter: /^\s+(?:bundler|build\s+tool|plugins?|configuration)\b/i,

    technicalBefore:
      /\b(?:bundler|module\s+bundler|javascript\s+bundler|build\s+tool)\s*:?\s+$/i,

    related: createRelatedSkillPatterns(String.raw`vite|webpack|esbuild`),

    rejectBefore: /\b(?:postal|delivery|international|land)\s+$/i,

    rejectAfter: /^\s+(?:delivery|tracking|shipping|service|of\s+land)\b/i,
  },

  Make: {
    alias: 'make',

    technicalAfter: /^\s+(?:build\s+tool|build\s+system|utility|targets?)\b/i,

    technicalBefore:
      /\b(?:build\s+tool|build\s+system|build\s+automation\s+tool)\s*:?\s+$/i,

    related: createRelatedSkillPatterns(String.raw`cmake`),

    rejectAfter:
      /^\s+(?:sure|changes?|decisions?|sense|money|progress|it\s+work)\b/i,
  },

  Mocha: {
    alias: 'mocha',

    technicalAfter:
      /^\s+(?:test(?:ing)?\s+framework|framework|test\s+runner|unit\s+tests?|tests?)\b/i,

    technicalBefore:
      /\b(?:test(?:ing)?\s+framework|test\s+runner|(?:unit\s+)?testing\s+(?:with|using))\s*:?\s+$/i,

    related: createRelatedSkillPatterns(
      String.raw`jest|vitest|super[\s-]?test|chai\.js`,
    ),

    rejectBefore: /\b(?:iced|hot|white|chocolate|caramel)\s+$/i,

    rejectAfter: /^\s+(?:coffee|latte|drink|frappuccino|flavou?r|cake)\b/i,
  },

  Chai: {
    alias: 'chai',

    technicalAfter:
      /^\s+(?:assertion\s+library|assertions?|testing\s+library|plugins?)\b/i,

    technicalBefore:
      /\b(?:assertion\s+library|assertions?\s+(?:with|using)|testing\s+(?:with|using))\s*:?\s+$/i,

    related: createRelatedSkillPatterns(
      String.raw`jest|vitest|super[\s-]?test|mocha\.js`,
    ),

    rejectBefore: /\b(?:masala|iced|hot|spiced|traditional)\s+$/i,

    rejectAfter: /^\s+(?:tea|latte|drink|spices?|recipe)\b/i,
  },

  Prettier: {
    alias: 'prettier',

    technicalAfter:
      /^\s+(?:code\s+formatter|formatter|configuration|config|plugin)\b/i,

    technicalBefore:
      /\b(?:code\s+formatter|formatter|code\s+formatting\s+(?:with|using))\s*:?\s+$/i,

    related: createRelatedSkillPatterns(String.raw`es[\s-]?lint`),

    rejectBefore: /\b(?:much|even|slightly|a\s+bit|looks?)\s+$/i,

    rejectAfter: /^\s+(?:than|design|interface|appearance|website)\b/i,
  },

  Codex: {
    alias: 'codex',

    technicalAfter:
      /^\s+(?:cli|(?:ai\s+)?coding\s+assistant|coding\s+agent|code\s+generation|agent)\b/i,

    technicalBefore:
      /\b(?:(?:ai\s+)?coding\s+assistant|coding\s+agent)\s*:?\s+$/i,

    related: createRelatedSkillPatterns(
      String.raw`claude[\s-]+code|github[\s-]+copilot`,
    ),

    rejectBefore: /\b(?:ancient|medieval|historical|manuscript)\s+$/i,

    rejectAfter: /^\s+(?:manuscripts?|of|alimentarius)\b/i,
  },

  Windsurf: {
    alias: 'windsurf',

    technicalAfter:
      /^\s+(?:ide|editor|ai\s+editor|(?:ai\s+)?coding\s+assistant|coding\s+agent)\b/i,

    technicalBefore:
      /\b(?:ai\s+editor|(?:ai\s+)?coding\s+assistant|ai\s+ide)\s*:?\s+$/i,

    related: createRelatedSkillPatterns(
      String.raw`claude[\s-]+code|github[\s-]+copilot`,
    ),

    rejectBefore: /\b(?:learn\s+to|learning\s+to|professional)\s+$/i,

    rejectAfter:
      /^\s+(?:boards?|equipment|lessons?|competitions?|on\s+the\s+water)\b/i,
  },

  Cline: {
    alias: 'cline',

    technicalAfter:
      /^\s+(?:extension|vs\s+code\s+extension|(?:ai\s+)?coding\s+assistant|coding\s+agent)\b/i,

    technicalBefore:
      /\b(?:vs\s+code\s+extension|(?:ai\s+)?coding\s+assistant|coding\s+agent)\s*:?\s+$/i,

    related: createRelatedSkillPatterns(
      String.raw`claude[\s-]+code|github[\s-]+copilot`,
    ),

    rejectBefore: /\b(?:mr|mrs|ms|dr)\.?\s+$/i,

    rejectAfter: /^\s+(?:surname|family|biography)\b/i,
  },

  MCP: {
    alias: 'mcp',

    technicalAfter:
      /^\s+(?:servers?|clients?|tools?|resources?|prompts?|integrations?|protocol|over\s+stdio)\b/i,

    technicalBefore: /\b(?:ai\s+protocol|model\s+context\s+protocol)\s*:?\s+$/i,

    related: createRelatedSkillPatterns(
      String.raw`lang[\s-]?chain|lang[\s-]?graph|claude[\s-]+code`,
    ),

    rejectBefore: /\b(?:microsoft\s+certified\s+professional)\s+$/i,

    rejectAfter: /^\s+(?:certifications?|exams?|credentials?|qualification)\b/i,
  },
};

/**
 * Check the exact offset and surrounding evidence. Return undefined when no rule
 * applies.
 */
export function validateContextualAlias(
  skillName: string,
  match: string,
  index: number,
  text: string,
): boolean | undefined {
  const rule = CONTEXTUAL_ALIAS_RULES[skillName];

  if (!rule || match.toLowerCase() !== rule.alias) {
    return undefined;
  }

  if (text.slice(index, index + match.length) !== match) {
    return false;
  }

  const before = text.slice(0, index);
  const after = text.slice(index + match.length);

  // Negative evidence takes precedence.
  if (rule.rejectBefore?.test(before) || rule.rejectAfter?.test(after)) {
    return false;
  }

  // Explicit technical description after the alias.
  if (rule.technicalAfter.test(after)) {
    return true;
  }

  // Explicit technical description before the alias.
  if (rule.technicalBefore?.test(before) && ITEM_END_PATTERN.test(after)) {
    return true;
  }

  // Related technology before the alias.
  if (rule.related.before.test(before) && ITEM_END_PATTERN.test(after)) {
    return true;
  }

  // Related technology after the alias.
  if (rule.related.after.test(after)) {
    return true;
  }

  // Example: Node.js (Nest)
  if (rule.related.beforeParenthesis.test(before) && /^\s*\)/.test(after)) {
    return true;
  }

  // Example: Node (NestJS)
  if (rule.related.afterParenthesis.test(after)) {
    return true;
  }

  return false;
}
