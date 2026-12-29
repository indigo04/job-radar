/** Scope geography to hiring conditions, not customer lists, offices or team locations. */
const foreign = String.raw`(?:poland|polska|the (?:us|usa|united states|eu|european union|uk)|u\.?s\.?a?|united states|uk|united kingdom|canada|eu|eea|european union|germany|spain|portugal|netherlands|france|romania|italy|ireland|australia|new zealand|malaysia|mexico|brazil|india|latam|apac|north america|польщ[іаи]|польша|сша|єс|канад[аи]|німеччин[аи])`;
const foreignOnly = new RegExp(
  String.raw`(?:\b(?:only |exclusively )?(?:remote(?: work)?|work remotely|any location|anywhere|must (?:already )?(?:reside|live|be (?:based|located))|only open to (?:people|candidates|applicants) (?:based|living))\s*(?:only\s+)?(?:in|within|from|across|(?<=only )for|[-–—:(,])\s*|(?:віддалено|лише|тільки)\s+(?:(?:лише|тільки) )?(?:у |в |з |із |по |в межах )?)` +
    foreign +
    String.raw`(?![\p{L}])|(?<![\p{L}])` +
    foreign +
    String.raw`(?:[- ](?:based|remote|residents?|candidates?|applicants?))?[- ]only\b|(?:^|\n)країни єс(?:$|\n)`,
  'iu',
);
const authorization =
  /\b(?:u\.?s\.?a?|united states|eu|uk|canadian|polish)\s+(?:citizenship|citizens?|permanent residenc[ey]|work authori[sz]ation)(?: or permanent residenc[ey])?\s+(?:(?:is|are) )?(?:required|mandatory|only)|must (?:already )?be (?:legally )?authori[sz]ed to work in (?:the )?(?:u\.?s\.?a?|uk|eu|canada|poland|united states)\b|(?:not (?:available|open) (?:in|to)|except|excluding) ukraine\b/iu;
const localOnly =
  /\blocal (?:candidates|applicants) only|\b(?:candidates|applicants) (?:already )?based in [\p{L} .'-]{2,40} only\b|лише місцеві кандидати/iu;
const blocked = {
  fit: 0,
  reason: 'local-only-or-relocation-unavailable',
} as const;

/** Evaluate the Ukraine-based remote or relocation policy. Missing format remains unassessed. */
export function locationEligibility(
  formats: string[],
  location: string | null,
  description: string,
) {
  const text = (location ?? '') + '\n' + description;
  if (authorization.test(text)) return blocked;
  // Funding and permission to move are separate facts.
  const relocationText = text.replace(
    /(?:no relocation (?:assistance|package|support)|relocation (?:assistance|package|support) (?:is )?(?:not (?:offered|available|provided)|unavailable))/giu,
    '',
  );
  const relocationDenied =
    /no relocation|relocation (?:is )?(?:not (?:possible|available|offered)|unavailable)|без релокації/iu.test(
      relocationText,
    );
  const relocation =
    /relocation (?:is )?(?:package|assistance|support|available|provided|offered|to)|willing to relocate|open to relocation|relocate to|релокаці[яюї] (?:до|в|за|можлива)|допомог[ау] з релокацією|(?<!не )покрива(?:є|ємо) витрати на переїзд до|^(?:relocation|релокейт|релокація)$/imu.test(
      relocationText,
    );
  if (relocation && !relocationDenied) return { fit: 1, reason: 'relocation' };

  const limited = text
    .split(/[\n;!?]|\. (?=[A-Z])/u)
    .some(
      (clause) =>
        (foreignOnly.test(clause) || localOnly.test(clause)) &&
        !/(?:or|and|,|\/|або|та)\s*(?:in |from )?(?:ukraine|україн)|(?:based in|residents of) ukraine only/iu.test(
          clause,
        ),
    );
  if (limited) return blocked;
  const remoteDenied =
    /\b(?:no remote|not remote|remote (?:work )?(?:is )?not (?:available|allowed))\b|\b(?:on[ -]?site|in[ -]?office|office[ -]?based)[ -]only\b|без віддаленої роботи|(?:тільки|лише) (?:з офісу|[ув] офісі)/iu.test(
      text,
    );
  const explicitRemote =
    formats.includes('REMOTE') ||
    /fully remote|100% remote|work from anywhere|option to work remotely|(?:\bor|\/) (?:fully )?remote\b|remote (?:work )?(?:or|\/) (?:on[ -]?site|office)|можливість працювати віддалено|повністю віддален/iu.test(
      text,
    );
  if (explicitRemote && !remoteDenied) {
    if (
      /remote (?:within|from|in) (?:europe|emea)|remote\s*\((?!(?:worldwide|anywhere|global|ukraine)\))[^)]+\)|\beurope[- ]only\b/iu.test(
        text,
      )
    )
      return { fit: null, reason: 'remote-region-to-confirm' };
    return { fit: 1, reason: 'remote' };
  }
  // A provider can omit its structured format while explicitly requiring attendance.
  // An optional office, occasional team events and employer addresses are insufficient.
  const inPerson =
    /\b(?:on[ -]?site at (?:our |the )?office|(?:role|position|job) is (?:fully |100% )?(?:on[ -]?site|office[ -]?based)|(?:must|required to) (?:work|be) (?:on[ -]?site|in (?:our |the )?office)|(?:on[ -]?site|office[ -]?based) (?:role|position))\b|обов[’']язкова присутність в офісі/iu.test(
      text,
    );
  if (
    formats.includes('OFFICE') ||
    formats.includes('HYBRID') ||
    remoteDenied ||
    inPerson
  )
    return blocked;
  return { fit: null, reason: 'location-to-confirm' };
}
