/** Evaluate an advertised remote or relocation option without assuming residence or sponsorship. */
export function locationEligibility(
  formats: string[],
  location: string | null,
  description: string,
) {
  const text = (location ?? '') + '\n' + description;
  const remoteDenied =
    /\b(?:no remote|not remote|remote (?:work )?(?:is )?not (?:available|allowed))\b|без віддаленої роботи/iu.test(
      text,
    );
  // Explicit residency requirements outweigh generic workplace benefits in the footer.
  const localOnly =
    /local (?:candidates|applicants) only|must (?:already )?(?:reside|live|be based) in|\b(?:candidates|applicants) (?:already )?based in [\p{L}.'-]+(?: [\p{L}.'-]+){0,3} only\b|лише місцеві кандидати/iu.test(
      text,
    );
  const explicitRemote =
    formats.includes('REMOTE') ||
    /fully remote|100% remote|work from anywhere|повністю віддален/iu.test(
      text,
    );
  const remoteRestricted =
    /remote\s*\((?!(?:worldwide|anywhere|global)\))[^)]+\)|віддалено (?:тільки |лише )?(?:з|у межах) |remote\s+(?:only (?:in|from)|within|from|in)\s+(?!anywhere)|(?:EU|US|UK|Ukraine|Europe|Україна)\s*[-(,: ]+\s*remote|remote\s*[-(,: ]+\s*(?:EU|US|UK|Ukraine|Europe|Україна)\b|(?:EU|US|UK|Ukraine|Europe)[- ]only/iu.test(
      text,
    );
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
  if (relocation && !relocationDenied && !localOnly)
    return { fit: 1, reason: 'relocation' };
  if (explicitRemote && !remoteDenied) {
    if (localOnly || remoteRestricted)
      return { fit: null, reason: 'remote-region-to-confirm' };
    return { fit: 1, reason: 'remote' };
  }
  if (localOnly || (relocationDenied && (remoteDenied || formats.length > 0)))
    return { fit: 0, reason: 'local-only-or-relocation-unavailable' };
  return { fit: null, reason: 'location-to-confirm' };
}
