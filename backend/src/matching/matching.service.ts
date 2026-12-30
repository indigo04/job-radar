import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { archive, localHistory, replaceFile } from './history.js';
import { ConfigService } from '@nestjs/config';
import { isDeepStrictEqual } from 'node:util';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { readProfile, type MatchingProfile } from './profile.js';
import { DatabaseProfile, parseInitialProfile } from './database-profile.js';
import { scoreVacancy } from './score.js';

const select = {
  id: true,
  title: true,
  description: true,
  category: true,
  seniority: true,
  location: true,
  workFormat: true,
  englishLevel: true,
  experienceYears: true,
  skills: { select: { name: true } },
  matchScore: true,
  matchDetails: true,
} as const;

/** Score under the ingestion source lock so a concurrent rescore cannot publish stale evidence. */
@Injectable()
export class MatchingService {
  private readonly path: string | undefined;
  private readonly database?: DatabaseProfile;
  private saving = false;
  private profile: MatchingProfile | undefined;

  constructor(
    @Inject(ConfigService) config: Pick<ConfigService, 'get'>,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {
    this.path = config.get<string>('MATCHING_PROFILE_PATH');
    const initial = config.get<string>('MATCHING_PROFILE_JSON');
    if (initial) {
      this.database = new DatabaseProfile(prisma);
      this.profile = parseInitialProfile(initial);
    } else {
      this.profile = readProfile(this.path);
    }
  }

  /** Seed durable storage once before accepting requests. */
  async onModuleInit() {
    if (this.database) await this.database.initialize(this.profile!);
  }

  /** Resolve the authoritative snapshot for either deployment mode. */
  async currentProfile() {
    return this.database ? this.database.read() : this.localSnapshot();
  }

  /** Return previous versions separately so scoring and ordinary reads stay lightweight. */
  async history() {
    if (this.database) return this.database.history();
    this.localSnapshot();
    return localHistory(resolve(import.meta.dirname, '../..', this.path!));
  }

  /** Detect external edits and protect the checked-in example from browser writes. */
  private localSnapshot() {
    const profile = readProfile(this.path);
    if (!profile) throw new NotFoundException('No matching profile configured');
    const version = createHash('sha256')
      .update(JSON.stringify(profile))
      .digest('hex');
    return { profile, version };
  }

  /** Replace the owner profile before rescoring. A failed rescore can be retried with the saved version. */
  async saveProfile(version: string, profile: MatchingProfile) {
    if (this.saving)
      throw new ConflictException('Reload the profile before saving');
    this.saving = true;
    try {
      const saved = this.database
        ? await this.database.save(version, profile)
        : this.saveLocal(version, profile);
      try {
        await this.rescore();
        return { ...saved, rescored: true };
      } catch {
        return { ...saved, rescored: false };
      }
    } finally {
      this.saving = false;
    }
  }

  /** Use a same-directory rename so local readers never see a partial write. */
  private saveLocal(version: string, profile: MatchingProfile) {
    if (!this.path?.endsWith('.local.json'))
      throw new ConflictException('Configure a local profile for editing');
    const current = this.localSnapshot();
    if (current.version !== version)
      throw new ConflictException('Reload the profile before saving');
    const path = resolve(import.meta.dirname, '../..', this.path);
    // Archive first so an interrupted save can never lose the original profile.
    const history = archive(localHistory(path), current.profile, profile);
    replaceFile(path + '.history.local.json', history);
    replaceFile(path, profile);
    this.profile = profile;
    return this.localSnapshot();
  }

  /** Rank just the jobs observed in this transaction after their skill relations have been written. */
  async scoreObserved(
    tx: Prisma.TransactionClient,
    sourceId: string,
    externalIds: string[],
  ) {
    if (!this.profile || !externalIds.length) return;
    const rows = await tx.job.findMany({
      where: { sourceId, externalId: { in: externalIds } },
      select,
    });
    await this.writeScores(tx, rows, this.profile);
  }

  /** Only write changed assessments, preserving observation timestamps and source counters. */
  private async writeScores(
    tx: Prisma.TransactionClient,
    jobs: Prisma.JobGetPayload<{ select: typeof select }>[],
    profile: MatchingProfile,
  ) {
    // Re-read after acquiring the source lock for each batch, including manual rescoring.
    const active = this.database
      ? (await this.database.read(tx)).profile
      : profile;
    let changed = 0;
    for (const job of jobs) {
      const data = scoreVacancy(job, active);
      if (
        job.matchScore === data.matchScore &&
        isDeepStrictEqual(job.matchDetails, data.matchDetails)
      )
        continue;
      await tx.job.update({ where: { id: job.id }, data });
      changed++;
    }
    return changed;
  }

  /** Re-evaluate stored jobs in bounded transactions. Repeating after interruption is safe. */
  async rescore() {
    const profile = this.profile;
    if (!profile)
      throw new Error(
        'Set MATCHING_PROFILE_PATH or MATCHING_PROFILE_JSON before rescoring.',
      );
    const sources = await this.prisma.source.findMany({
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    let examined = 0;
    let updated = 0;
    for (const source of sources) {
      let after = '';
      for (;;) {
        const page = await this.prisma.$transaction(
          async (tx) => {
            await tx.$queryRaw`SELECT id FROM public.sources WHERE id = ${source.id} FOR UPDATE`;
            const rows = await tx.job.findMany({
              where: { sourceId: source.id, id: { gt: after } },
              orderBy: { id: 'asc' },
              take: 100,
              select,
            });
            return { rows, changed: await this.writeScores(tx, rows, profile) };
          },
          { timeout: 60_000 },
        );
        examined += page.rows.length;
        updated += page.changed;
        if (page.rows.length < 100) break;
        after = page.rows[page.rows.length - 1].id;
      }
    }
    return { examined, updated };
  }
}
