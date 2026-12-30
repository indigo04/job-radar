import { archive, historySchema } from './history.js';
import { ConflictException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { Prisma } from '../generated/prisma/client.js';
import { profileSchema, type MatchingProfile } from './profile.js';

type Storage = Pick<Prisma.TransactionClient, 'ownerProfile'>;
const id = 'owner';
const revision = () => randomBytes(32).toString('hex');

/** Keep the bootstrap secret and malformed JSON out of logs. */
export function parseInitialProfile(raw: string): MatchingProfile {
  try {
    return profileSchema.parse(JSON.parse(raw));
  } catch {
    throw new Error('Invalid MATCHING_PROFILE_JSON');
  }
}

/** PostgreSQL is authoritative across cold starts and overlapping releases. */
export class DatabaseProfile {
  constructor(private readonly db: Storage) {}

  /** A restart must never undo a skill edit, even when the bootstrap secret changes. */
  async initialize(profile: MatchingProfile) {
    await this.db.ownerProfile.createMany({
      data: [{ id, version: revision(), profile }],
      skipDuplicates: true,
    });
  }

  /** Read within the source lock during scoring so an old instance cannot reuse stale skills. */
  async read(client: Storage = this.db) {
    const row = await client.ownerProfile.findUniqueOrThrow({
      where: { id },
      select: { version: true, profile: true },
    });
    return { version: row.version, profile: profileSchema.parse(row.profile) };
  }

  /** Read prior states only for an authenticated history request. */
  async history() {
    const row = await this.db.ownerProfile.findUniqueOrThrow({
      where: { id },
      select: { history: true },
    });
    return historySchema.parse(row.history);
  }

  /** Compare and swap in a single statement, including when the same draft is saved twice. */
  async save(version: string, profile: MatchingProfile) {
    const row = await this.db.ownerProfile.findUniqueOrThrow({
      where: { id },
      select: { profile: true, history: true },
    });
    const history = archive(
      row.history,
      profileSchema.parse(row.profile),
      profile,
    );
    const data = { profile, version: revision() };
    const result = await this.db.ownerProfile.updateMany({
      where: { id, version },
      data: { ...data, history },
    });
    if (!result.count)
      throw new ConflictException('Reload the profile before saving');
    return data;
  }
}
