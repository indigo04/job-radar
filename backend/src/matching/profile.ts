import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

const name = z.string().trim().min(1);
const role = z.enum(['FRONTEND', 'FULLSTACK', 'BLOCKCHAIN', 'BACKEND']);
export const levels = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
export const seniorities = [
  'TRAINEE',
  'JUNIOR',
  'STRONG_JUNIOR',
  'MIDDLE',
  'SENIOR',
  'LEAD',
] as const;
export const proficiencyLevels = [
  'basic',
  'intermediate',
  'advanced',
  'expert',
] as const;
const skill = z.union([
  name,
  z.strictObject({ name, level: z.enum(proficiencyLevels) }),
]);
const track = z.strictObject({
  role,
  skills: z.array(skill).min(1),
  seniority: z.enum(seniorities).optional(),
  experienceMonths: z.number().int().nonnegative().optional(),
});

/** Only explicit candidate preferences participate in ranking. Roles are ordered for ties. */
export const profileSchema = z.strictObject({
  tracks: z
    .array(track)
    .min(1)
    .refine(
      (tracks) =>
        new Set(tracks.map((item) => item.role)).size === tracks.length,
      'Each role must occur once',
    ),
  // Current editors store one level per name. Inline levels remain valid for older profiles.
  skillLevels: z.record(name, z.enum(proficiencyLevels)).optional(),
  sharedSkills: z.array(skill),
  locationPolicy: z.literal('REMOTE_OR_RELOCATION').optional(),
  english: z.enum(levels).optional(),
  workFormats: z
    .array(z.enum(['REMOTE', 'HYBRID', 'OFFICE']))
    .min(1)
    .optional(),
});

// The editor sends a complete, versioned replacement. The GET endpoint returns the same shape.
export const profileUpdateSchema = z.strictObject({
  version: z.string().length(64),
  profile: profileSchema,
});

export type MatchingProfile = z.infer<typeof profileSchema>;

/** Resolve relative paths from the backend package in source and compiled builds. */
export function readProfile(
  path: string | undefined,
): MatchingProfile | undefined {
  if (!path) return undefined;
  const file = resolve(import.meta.dirname, '../..', path);
  return profileSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
}
