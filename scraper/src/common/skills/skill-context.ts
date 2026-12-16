import { validateContextualAlias } from './contextual-alias.js';

/** Surrounding phrases that disqualify an ambiguous technology match. */
interface SkillContextRule {
  readonly ambiguousMatch: RegExp;
  readonly before?: readonly RegExp[];
  readonly after?: readonly RegExp[];
}

/** Language-specific false positives indexed by canonical skill name. */
export const SKILL_CONTEXT_RULES: Readonly<Partial<Record<string, SkillContextRule>>> =
  {
    Go: {
      ambiguousMatch: /^go$/i,
      after: [
        /^\s+(?:to|ahead|through|back|beyond|on|home|live)\b/i,
        /^\s+(?:away|outside|inside|forward|upstairs|downstairs)\b/i,
      ],
    },

    React: {
      ambiguousMatch: /^react$/i,
      after: [
        /^\s+(?:(?:very|quite|rather|too|so|really|[a-z]+ly)\s+){0,4}to\b/i,
        /^\s+[a-z]+ly\s+and\s+[a-z]+ly\s+to\b/i,
        /^\s+accordingly\b/i,
      ],
    },

    Express: {
      ambiguousMatch: /^express$/i,
      after: [
        /^\s+(?:your|our|their|his|her|my|its)\b/i,
        /^\s+(?:yourself|ourselves|themselves)\b/i,
        /^\s+(?:interest|gratitude|concerns?|opinions?|ideas?|feelings?)\b/i,
        /^\s+(?:delivery|shipping|transport|service)\b/i,
      ],
    },

    'REST API': {
      ambiguousMatch: /^rest$/i,
      before: [
        /\b(?:get|take|have)\s+(?:some|a|enough)\s+$/i,
        /\b(?:place|time|opportunity)\s+to\s+$/i,
        /\b(?:need|want)\s+to\s+$/i,
      ],
      after: [
        /^\s+of\s+(?:the|our|your|their|this|that)\b/i,
        /^\s+is\s+up\s+to\b/i,
        /^\s+assured\b/i,
        /^\s+and\s+relaxation\b/i,
      ],
    },

    Swift: {
      ambiguousMatch: /^swift$/i,
      after: [
        /^\s+(?:responses?|decisions?|actions?|delivery)\b/i,
        /^\s+(?:communication|resolution|movement|progress)\b/i,
        /^\s+(?:reaction|recovery|approval|execution)\b/i,
      ],
    },

    Cursor: {
      ambiguousMatch: /^cursor$/i,
      before: [
        /\b(?:move|moving|position|place|drag|hide|show)\s+(?:(?:the|a|your|mouse)\s+)*$/i,
        /\b(?:mouse|text|database)\s+$/i,
      ],
      after: [
        /^\s+(?:position|movement|coordinates|visibility|location|blinking)\b/i,
        /^\s+on\s+the\s+screen\b/i,
      ],
    },

    'The Graph': {
      ambiguousMatch: /^the\s+graph$/i,
      before: [
        /\b(?:look|looking)\s+at\s+$/i,
        /\b(?:analyze|analyse|draw|plot|display|inspect)\s+$/i,
      ],
      after: [
        /^\s+(?:shows?|represents?|illustrates?|depicts?)\b/i,
        /^\s+(?:below|above)\b/i,
        /^\s+generated\b/i,
      ],
    },

    Rust: {
      ambiguousMatch: /^rust$/i,
      before: [
        /\b(?:protection|protect)\s+against\s+$/i,
        /\b(?:resistance|resistant)\s+to\s+$/i,
        /\b(?:remove|removing|prevent|preventing)\s+$/i,
      ],
      after: [
        /^\s+(?:formation|removal|prevention|protection)\b/i,
        /^\s+on\s+the\s+surface\b/i,
        /^\s+from\s+metal\b/i,
        /^\s+and\s+corrosion\b/i,
      ],
    },

    Angular: {
      ambiguousMatch: /^angular$/i,
      after: [
        /^\s+(?:velocity|acceleration|momentum|displacement)\b/i,
        /^\s+(?:frequency|position|measurement|resolution)\b/i,
        /^\s+(?:distance|diameter|separation|rotation)\b/i,
      ],
    },

    Foundry: {
      ambiguousMatch: /^foundry$/i,
      before: [
        /\b(?:metal|iron|steel|industrial|aluminum|aluminium|copper|bronze)\s+$/i,
        /\b(?:palantir|azure(?:\s+ai)?|microsoft(?:\s+ai)?)\s+$/i,
      ],
      after: [
        /^\s+(?:workers?|equipment|machinery|furnaces?)\b/i,
        /^\s+production\s+facilit(?:y|ies)\b/i,
        /^\s+(?:casting|operations\s+manager)\b/i,
      ],
    },

    Hardhat: {
      ambiguousMatch: /^hardhat$/i,
      before: [
        /\b(?:wear|wearing|put\s+on)\s+(?:(?:a|the|your)\s+)?$/i,
        /\b(?:protective|safety|construction)\s+$/i,
      ],
      after: [
        /^\s+required\s+on[\s-]+site\b/i,
        /^\s+safety\s+equipment\b/i,
        /^\s+(?:helmet|protection)\b/i,
      ],
    },

    Drizzle: {
      ambiguousMatch: /^drizzle$/i,
      before: [
        /\b(?:light|heavy|persistent|occasional|freezing|constant|intermittent)\s+$/i,
      ],
      after: [
        /^\s+and\s+rain\b/i,
        /^\s+throughout\s+the\s+day\b/i,
        /^\s+with\s+(?:olive\s+oil|oil|honey|syrup|sauce)\b/i,
      ],
    },

    'Ethers.js': {
      ambiguousMatch: /^ethers$/i,
      before: [/\b(?:chemical|organic|aromatic|cyclic|glycol|aliphatic)\s+$/i],
      after: [
        /^\s+and\s+alcohols?\b/i,
        /^\s+as\s+solvents?\b/i,
        /^\s+in\s+organic\s+chemistry\b/i,
        /^\s+in\s+chemical\s+reactions?\b/i,
      ],
    },

    Solidity: {
      ambiguousMatch: /^solidity$/i,
      before: [/\b(?:structural|physical|financial|mechanical|material)\s+$/i],
      after: [
        /^\s+of\s+(?:the\s+)?(?:structure|material|foundation|building|construction)\b/i,
        /^\s+and\s+stability\b/i,
      ],
    },

    Docker: {
      ambiguousMatch: /^docker$/i,
      after: [
        /^\s+(?:(?:working|employed)\s+)?at\s+the\s+(?:port|docks?|harbou?r)\b/i,
        /^\s+unloading\s+cargo\b/i,
        /^\s+loading\s+ships?\b/i,
        /^\s+handling\s+freight\b/i,
        /^\s+working\s+on\s+ships?\b/i,
      ],
    },

    Ruby: {
      ambiguousMatch: /^ruby$/i,
      before: [/\b(?:natural|synthetic|precious|polished)\s+$/i],
      after: [
        /^\s+(?:gemstones?|jewelry|jewellery|rings?|necklaces?)\b/i,
        /^\s+(?:red|color|colour|crystals?)\b/i,
      ],
    },

    Bash: {
      ambiguousMatch: /^bash$/i,
      before: [/\b(?:birthday|holiday|christmas|anniversary)\s+$/i],
      after: [
        /^\s+(?:your|their|his|her|our|my|the)\b/i,
        /^\s+(?:someone|somebody|people)\b/i,
        /^\s+(?:into|against)\b/i,
      ],
    },

    Elixir: {
      ambiguousMatch: /^elixir$/i,
      before: [/\b(?:magic|magical|healing|herbal|medicinal)\s+$/i],
      after: [
        /^\s+of\s+(?:life|youth|immortality)\b/i,
        /^\s+(?:potions?|drinks?)\b/i,
      ],
    },

    Dart: {
      ambiguousMatch: /^dart$/i,
      before: [
        /\b(?:throw|throwing|threw|shoot|shooting)\s+(?:(?:a|the)\s+)?$/i,
        /\b(?:poison|poisoned|tranquilizer|tranquiliser)\s+$/i,
      ],
      after: [
        /^\s+(?:boards?|games?|tournaments?|competitions?)\b/i,
        /^\s+(?:across|towards?|away)\b/i,
      ],
    },

    Bootstrap: {
      ambiguousMatch: /^bootstrap$/i,
      before: [/\b(?:financial|statistical)\s+$/i],
      after: [
        /^\s+(?:the|a|an|your|our)\s+(?:application|project|business|company|startup|server|environment)\b/i,
        /^\s+(?:sampling|method|estimation)\b/i,
      ],
    },

    Storybook: {
      ambiguousMatch: /^storybook$/i,
      before: [/\b(?:children's|child's|illustrated|bedtime|fairytale)\s+$/i],
      after: [/^\s+(?:for\s+children|characters|illustrations)\b/i],
    },

    'D3.js': {
      ambiguousMatch: /^d3$/i,
      before: [/\b(?:vitamin|vitamins)\s+$/i],
      after: [/^\s+(?:supplements?|dosage|deficiency|capsules?|tablets?)\b/i],
    },

    SWR: {
      ambiguousMatch: /^swr$/i,
      before: [/\b(?:radio|antenna|standing\s+wave\s+ratio)\s+$/i],
      after: [/^\s+(?:meters?|measurements?|readings?|ratios?)\b/i],
    },

    Astro: {
      ambiguousMatch: /^astro$/i,
      before: [],
      after: [/^\s+(?:bot|photography|telescopes?)\b/i],
    },

    Koa: {
      ambiguousMatch: /^koa$/i,
      before: [/\b(?:hawaiian|acacia)\s+$/i],
      after: [/^\s+(?:wood|trees?|timber|furniture|guitars?)\b/i],
    },

    Flask: {
      ambiguousMatch: /^flask$/i,
      before: [
        /\b(?:laboratory|lab|vacuum|thermal|glass|hip|water|metal)\s+$/i,
      ],
      after: [
        /^\s+of\s+(?:water|coffee|tea|liquid|whiskey|whisky)\b/i,
        /^\s+(?:filled\s+with|containing|bottles?)\b/i,
      ],
    },

    Celery: {
      ambiguousMatch: /^celery$/i,
      before: [/\b(?:fresh|chopped|sliced|organic|raw|cooked)\s+$/i],
      after: [
        /^\s+(?:stalks?|sticks?|seeds?|juice|soup|salad|leaves|recipes?)\b/i,
      ],
    },

    Cassandra: {
      ambiguousMatch: /^cassandra$/i,
      before: [/\b(?:mythical|mythological|princess|prophetess)\s+$/i],
      after: [/^\s+(?:of\s+troy|mythology|complex|syndrome|prophecy)\b/i],
    },

    Mongoose: {
      ambiguousMatch: /^mongoose$/i,
      before: [/\b(?:wild|indian|egyptian|banded|dwarf|small)\s+$/i],
      after: [
        /^\s+(?:animals?|species|habitat|population|hunting|fur|predators?)\b/i,
      ],
    },

    'Apache Kafka': {
      ambiguousMatch: /^kafka$/i,
      before: [/\b(?:franz|writer|novelist|author)\s+$/i],
      after: [
        /^(?:'s)?\s+(?:novels?|literature|biography|literary\s+works)\b/i,
      ],
    },

    NATS: {
      ambiguousMatch: /^nats$/i,
      before: [/\bwashington\s+$/i],
      after: [/^\s+(?:baseball|fans?|stadium|players?|game)\b/i],
    },

    Pinata: {
      ambiguousMatch: /^pi[nñ]ata$/i,
      before: [
        /\b(?:birthday|party|paper|traditional|colorful|colourful)\s+$/i,
        /\b(?:break|breaking|hit|hitting)\s+(?:(?:a|the)\s+)?$/i,
      ],
      after: [/^\s+(?:filled\s+with|candy|decorations?|party|game)\b/i],
    },

    Jenkins: {
      ambiguousMatch: /^jenkins$/i,
      before: [/\b(?:mr|mrs|ms|dr)\.?\s+$/i],
      after: [/^\s+(?:family|surname|biography)\b/i],
    },

    Prometheus: {
      ambiguousMatch: /^prometheus$/i,
      before: [/\b(?:mythical|mythological|titan)\s+$/i],
      after: [/^\s+(?:mythology|legend|movie|film|myth)\b/i],
    },

    GitHub: {
      ambiguousMatch: /^github$/i,
      before: [],
      after: [/^\.(?:com|io)(?![\p{L}\p{M}\p{N}_])/iu],
    },

    GitLab: {
      ambiguousMatch: /^gitlab$/i,
      before: [],
      after: [/^\.com(?![\p{L}\p{M}\p{N}_])/iu],
    },

    Bitbucket: {
      ambiguousMatch: /^bitbucket$/i,
      before: [],
      after: [/^\.org(?![\p{L}\p{M}\p{N}_])/iu],
    },

    Babel: {
      ambiguousMatch: /^babel$/i,
      before: [/\b(?:tower\s+of|biblical|ancient)\s+$/i],
      after: [/^\s+(?:tower|mythology|movie|film)\b/i],
    },

    Selenium: {
      ambiguousMatch: /^selenium$/i,
      before: [/\b(?:dietary|organic|inorganic)\s+$/i],
      after: [
        /^\s+(?:supplements?|deficiency|dioxide|toxicity|intake|minerals?)\b/i,
      ],
    },

    Puppeteer: {
      ambiguousMatch: /^puppeteer$/i,
      before: [/\b(?:street|professional|traditional)\s+$/i],
      after: [/^\s+(?:performances?|puppets?|puppet\s+shows?)\b/i],
    },
  };

/** Apply contextual alias rules and reject nontechnical uses of ambiguous terms. */
export function isValidSkillContext(
  skillName: string,
  match: string,
  index: number,
  text: string,
): boolean {
  const contextualResult = validateContextualAlias(
    skillName,
    match,
    index,
    text,
  );

  if (contextualResult !== undefined) {
    return contextualResult;
  }

  const rule = SKILL_CONTEXT_RULES[skillName];

  if (!rule) {
    return true;
  }

  if (!rule.ambiguousMatch.test(match)) {
    return true;
  }

  const before = text.slice(0, index);
  const after = text.slice(index + match.length);

  const hasInvalidBefore = rule.before?.some((pattern) => pattern.test(before));

  const hasInvalidAfter = rule.after?.some((pattern) => pattern.test(after));

  return !hasInvalidBefore && !hasInvalidAfter;
}
