import { withOpened } from './opened.js';
import { publicationHistory } from './publication-history.js';
import {
  publicationGroups,
  ranked,
  visible,
  archived,
  readable,
} from './publications.js';
import { vacancies, listVacancies, vacancy } from '../openapi/jobs.js';
import {
  type ExecutionContext,
  BadRequestException,
  Controller,
  Get,
  Header,
  Inject,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { OwnerAuthService } from '../auth/owner-auth.service.js';
import { z } from 'zod';
import { ConfiguredKeyGuard } from '../common/configured-key.guard.js';
import {
  JobCategory,
  JobSource,
  Seniority,
  WorkFormat,
} from '../generated/prisma/enums.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

type Viewer = Pick<Request, 'headers'> & { ownerId?: string };

/** Authorize server-side vacancy reads independently of ingestion writes. */
@Injectable()
export class JobsReadGuard extends ConfiguredKeyGuard {
  constructor(
    @Inject(ConfigService) config: ConfigService,
    @Inject(OwnerAuthService)
    private readonly auth: Pick<OwnerAuthService, 'owner'>,
  ) {
    super(config);
  }

  /** Server callers supply a bearer key. Browser callers present the owner's session cookie. */
  override async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Viewer>();
    if (request.headers.authorization !== undefined)
      return super.canActivate(context);
    request.ownerId = (await this.auth.owner(request.headers.cookie)).id;
    return true;
  }
  protected readonly setting = 'JOBS_READ_API_KEY';
  protected readonly errorMessage = 'Invalid vacancy read credentials';
}

/** Accept only bounded decimal integers in query strings. */
function integer(min: number, max: number) {
  return z
    .string()
    .regex(/^\d+$/u)
    .transform(Number)
    .pipe(z.number().int().min(min).max(max));
}

const querySchema = z.strictObject({
  q: z.string().trim().min(1).max(200).optional(),
  category: z.enum(JobCategory).optional(),
  seniority: z.enum(Seniority).optional(),
  source: z.enum(JobSource).optional(),
  workFormat: z.enum(WorkFormat).optional(),
  minScore: integer(0, 100).optional(),
  view: z.enum(['active', 'archive']).default('active'),
  sort: z.enum(['score', 'newest']).default('newest'),
  page: integer(1, 100000).default(1),
  pageSize: integer(1, 100).default(25),
});

/** List fields also form the common part of a detail response. */
const summary = {
  id: true,
  title: true,
  company: true,
  companyLogo: true,
  category: true,
  seniority: true,
  location: true,
  workFormat: true,
  salaryMin: true,
  salaryMax: true,
  currency: true,
  source: { select: { name: true } },
  publishedAt: true,
  firstSeenAt: true,
  matchScore: true,
  skills: { select: { name: true }, orderBy: { name: 'asc' } },
} as const;

/** Serve the owner's active and archived vacancies and their stored assessments. */
@vacancies
@Controller('jobs')
@UseGuards(JobsReadGuard)
export class JobsController {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  /** Search literal text; use a unique tie-breaker and one lookahead row per page. */
  @Get()
  @listVacancies(querySchema)
  @Header('Cache-Control', 'private, no-store')
  async list(@Query() input: unknown, @Req() viewer?: Viewer) {
    const parsed = querySchema.safeParse(input);
    if (!parsed.success)
      throw new BadRequestException('Invalid vacancy list query');
    const {
      q,
      category,
      seniority,
      source,
      workFormat,
      minScore,
      page,
      pageSize,
      view,
      sort,
    } = parsed.data;
    const archive = view === 'archive';
    const scope = archive ? archived : visible;
    const where: Prisma.JobWhereInput = {
      category,
      seniority,
      workFormat,
    };
    if (minScore !== undefined) where.matchScore = { gte: minScore };
    if (source) where.source = { name: source };
    if (q) {
      const term = {
        contains: q.replace(/[\\%_]/gu, '\\$&'),
        mode: 'insensitive',
      } as const;
      where.OR = [
        { title: term },
        { company: term },
        { description: term },
        { skills: { some: { name: term } } },
      ];
    }
    // Apply filters to individual postings, then count and page whole vacancies.
    return this.db.$transaction(
      async (tx) => {
        const groups = await publicationGroups(tx, scope);
        const matches = Object.values(where).some(
          (value) => value !== undefined,
        )
          ? new Set(
              (
                await tx.job.findMany({
                  where: { ...scope, ...where },
                  select: { id: true },
                })
              ).map((row) => row.id),
            )
          : undefined;
        const sorted = ranked(groups, matches, sort, archive);
        const offset = (page - 1) * pageSize;
        const selected = sorted.slice(offset, offset + pageSize);
        const rows = await tx.job.findMany({
          where: { id: { in: selected.map((item) => item.row.id) } },
          select: summary,
        });
        const postings = await withOpened(
          tx,
          viewer?.ownerId,
          selected.flatMap((s) => s.publications),
        );
        const byId = new Map(postings.map((p) => [p.id, p]));
        const details = new Map(rows.map((row) => [row.id, row]));
        return {
          total: sorted.length,
          items: selected.map(
            ({ row, activityAt, publications, closedAt }) => ({
              closedAt,
              ...details.get(row.id)!,
              activityAt,
              publications: publications.map((p) => byId.get(p.id)!),
            }),
          ),
          page,
          pageSize,
          hasNext: offset + pageSize < sorted.length,
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  /** Preserve the requested posting's evidence and include every active application link. */
  @Get(':id')
  @vacancy
  @Header('Cache-Control', 'private, no-store')
  async detail(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() viewer?: Viewer,
  ) {
    return this.db.$transaction(
      async (tx) => {
        const row = await tx.job.findFirst({
          where: { ...readable, id },
          select: {
            ...summary,
            isActive: true,
            statusCheckedAt: true,
            description: true,
            url: true,
            externalId: true,
            employmentType: true,
            englishLevel: true,
            experienceYears: true,
            lastSeenAt: true,
            matchDetails: true,
          },
        });
        if (!row) throw new NotFoundException('Vacancy not found');
        const groups = await publicationGroups(tx, readable, id);
        const { activityAt, publications, members } = groups.find((group) =>
          group.members.some((member) => member.id === id),
        )!;
        const { isActive, statusCheckedAt, ...data } = row;
        const open = new Set(
          members
            .filter((member) => member.isActive)
            .map((member) => member.id),
        );
        return {
          ...data,
          activityAt,
          closedAt: isActive ? null : statusCheckedAt,
          publications: await withOpened(
            tx,
            viewer?.ownerId,
            publications.filter((posting) => open.has(posting.id)),
          ),
          history: await publicationHistory(tx, members),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
}
