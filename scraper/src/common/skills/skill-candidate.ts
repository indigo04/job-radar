/** Canonical skill name, matched spelling, half-open offsets and precedence. */
export interface SkillCandidate {
  readonly name: string;
  readonly match: string;
  readonly start: number;
  readonly end: number;
  readonly priority: number;
}