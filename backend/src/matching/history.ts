import {
  existsSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { profileSchema, type MatchingProfile } from './profile.js';

/** Each timestamp records when a saved profile was replaced. Never archive a pending draft. */
export const historySchema = z
  .array(
    z.strictObject({
      replacedAt: z.iso.datetime(),
      profile: profileSchema,
    }),
  )
  .max(20);

/** Keep identical saves (including rescore retries) out of the timeline. */
export function archive(
  history: unknown,
  current: MatchingProfile,
  next: MatchingProfile,
) {
  const previous = historySchema.parse(history);
  if (isDeepStrictEqual(current, next)) return previous;
  return [
    { replacedAt: new Date().toISOString(), profile: current },
    ...previous,
  ].slice(0, 20);
}

/** The companion file uses the same private suffix and volume as the editable profile. */
export function localHistory(path: string) {
  const file = path + '.history.local.json';
  return existsSync(file)
    ? historySchema.parse(JSON.parse(readFileSync(file, 'utf8')))
    : [];
}

/** Commit a private file using a same-directory rename, without following temporary symlinks. */
export function replaceFile(path: string, value: unknown) {
  const temp = path + '.' + randomUUID();
  try {
    writeFileSync(temp, JSON.stringify(value, null, 2) + '\n', {
      mode: 0o600,
      flag: 'wx',
    });
    renameSync(temp, path);
  } finally {
    rmSync(temp, { force: true });
  }
}
