/** Half-open text span of a compound alias embedded in another word. */
export interface MalformedCompoundRange {
  readonly start: number;
  readonly end: number;
}

const COMPOUND_ALIAS_PATTERN =
  /(?:node|nest|next|pixi|three|react|vue|express|nuxt|solid|alpine|rx|d3|astro|koa|hono|web3)[.-]js|(?:ethers|phaser|babel|mocha|chai)\.js|tailwind-css|svelte-kit|react-select|shadcn[/-]ui|asp[.-]net-core|entity-framework-core|spring-boot|ruby-on-rails|gin-gonic\/gin|gofiber\/fiber|(?:microsoft-)?sql-server|ms-sql|oracle-(?:database|db)|apache-kafka|nats\.io|nats-(?:streaming|jetstream)|docker-compose|gitlab-ci(?:\/cd)?|github-(?:actions|copilot)|react-testing-library|testing-library|xunit\.net|openai-codex/giu;

const WORD_CHARACTER = /^[\p{L}\p{M}\p{N}_]$/u;

/** Read the preceding Unicode code point without splitting a surrogate pair. */
function getPreviousCharacter(text: string, index: number): string {
  return Array.from(text.slice(Math.max(0, index - 2), index)).at(-1) ?? '';
}

/** Read the next Unicode code point at the supplied UTF-16 offset. */
function getNextCharacter(text: string, index: number): string {
  return Array.from(text.slice(index, index + 2))[0] ?? '';
}

/** Locate embedded compound aliases to prevent partial skill matches inside them. */
export function findMalformedCompoundRanges(
  text: string,
): MalformedCompoundRange[] {
  const ranges: MalformedCompoundRange[] = [];

  for (const result of text.matchAll(COMPOUND_ALIAS_PATTERN)) {
    const match = result[0];
    const start = result.index;

    const end = start + match.length;

    const previousCharacter = getPreviousCharacter(text, start);

    const nextCharacter = getNextCharacter(text, end);

    const hasInvalidLeftBoundary = WORD_CHARACTER.test(previousCharacter);

    const hasInvalidRightBoundary = WORD_CHARACTER.test(nextCharacter);

    if (hasInvalidLeftBoundary || hasInvalidRightBoundary) {
      ranges.push({
        start,
        end,
      });
    }
  }

  return ranges;
}
