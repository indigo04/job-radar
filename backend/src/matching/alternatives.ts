/** Explicit alternatives count as one requirement. A list joined with "and" stays cumulative. */
const frameworks = /\b(?:react|angular|vue|svelte)(?:\.?js)?\b/giu;
const frontendChoice =
  /(?:\b(?:modern |a |one |any )?(?:front[ -]?end |javascript |js |ui )?framework\s*(?:such as|like|[:(])|\b(?:one|any) of\b)[^;\n•]{0,100}|\b(?:react|angular|vue|svelte)(?:\.?js)?(?:\s*(?:,|\/|\bor\b|або)\s*(?:or\s+)?(?:react|angular|vue|svelte)(?:\.?js)?)+\b/giu;

type Tag = { skill: string; priority: string; weight: number };

/** Select the applicable framework for each track, preserving one gap when none match. */
export function alternatives<T extends Tag>(
  description: string,
  tags: T[],
  known: Set<string>,
) {
  let items = tags;
  for (const phrase of description.match(frontendChoice) ?? []) {
    if (
      !/framework|\b(?:one|any) of\b|\/|\bor\b|або/iu.test(phrase) ||
      /\band\b| та /iu.test(phrase.split(')')[0])
    )
      continue;
    const names = new Set(
      (phrase.match(frameworks) ?? []).map((s) =>
        s.toLowerCase().replace(/\.?js$/u, ''),
      ),
    );
    const choices = items.filter((t) =>
      names.has(t.skill.replace(/\.js$/u, '')),
    );
    if (choices.length < 2) continue;
    const choice = choices.find((t) => known.has(t.skill)) ?? choices[0];
    items = items.filter((t) => !choices.includes(t) || t === choice);
  }
  return items;
}

/** A requirement for experience with a relational or document database accepts concrete engines. */
export function databaseMatch(
  skill: string,
  description: string,
  known: Set<string>,
) {
  if (skill !== 'sql' && skill !== 'nosql') return false;
  const either = /\bsql\s*(?:\/|or|або)\s*nosql\b/iu.test(description);
  return (
    ((either || skill === 'sql') &&
      ['postgresql', 'mysql', 'sqlite', 'sql server'].some((db) =>
        known.has(db),
      )) ||
    ((either || skill === 'nosql') &&
      ['mongodb', 'dynamodb', 'cassandra'].some((db) => known.has(db)))
  );
}

/** A long wish list must not outweigh the core duties. Cap bonus skills at 20% of the total. */
export function preferredWeight(tags: Tag[]) {
  const extra = tags.filter((t) => t.priority === 'preferred').length;
  const core = tags.reduce(
    (n, t) => n + (t.priority === 'preferred' ? 0 : t.weight),
    0,
  );
  return extra && core ? Math.min(1, core / (4 * extra)) : 1;
}
