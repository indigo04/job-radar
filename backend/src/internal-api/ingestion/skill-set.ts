/** Compare membership independently of order and duplicate names. */
export function hasSkillSetChanged(
  existing: readonly string[],
  incoming: readonly string[],
): boolean {
  const existingSet = new Set(existing);
  const incomingSet = new Set(incoming);

  if (existingSet.size !== incomingSet.size) {
    return true;
  }

  return [...incomingSet].some((skill) => !existingSet.has(skill));
}
