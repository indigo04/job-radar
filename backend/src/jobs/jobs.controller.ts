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
    const request = context.switchToHttp().getRequest<Request>();
    if (request.headers.authorization !== undefined)
      return super.canActivate(context);
    await this.auth.owner(request.headers.cookie);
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
  sort: z.enum(['score', 'newest']).default('score'),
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

// A missing assessment remains readable. Only an explicit mismatch excludes a row.
// Apply the same condition before pagination, counts and private detail reads.
const developmentRole: Prisma.JobWhereInput = {
  matchDetails: { path: ['exclusionReason'], equals: Prisma.AnyNull },
};

/** Serve the owner's active vacancies and their stored assessments. */
@vacancies
@Controller('jobs')
@UseGuards(JobsReadGuard)
export class JobsController {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  /** Search literal text; use a unique tie-breaker and one lookahead row per page. */
  @Get()
  @listVacancies(querySchema)
  @Header('Cache-Control', 'private, no-store')
  async list(@Query() input: unknown) {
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
      sort,
    } = parsed.data;
    const where: Prisma.JobWhereInput = {
      ...developmentRole,
      isActive: true,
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
    const orderBy: Prisma.JobOrderByWithRelationInput[] = [
      { publishedAt: { sort: 'desc', nulls: 'last' } },
      { firstSeenAt: 'desc' },
      { id: 'asc' },
    ];
    if (sort === 'score')
      orderBy.unshift({ matchScore: { sort: 'desc', nulls: 'last' } });
    const [rows, total] = await this.db.$transaction(
      [
        this.db.job.findMany({
          where,
          select: summary,
          orderBy,
          skip: (page - 1) * pageSize,
          take: pageSize + 1,
        }),
        this.db.job.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return {
      total,
      items: rows.slice(0, pageSize),
      page,
      pageSize,
      hasNext: rows.length > pageSize,
    };
  }

  /** Return the description, original URL, normalized fields and saved match explanation. */
  @Get(':id')
  @vacancy
  @Header('Cache-Control', 'private, no-store')
  async detail(@Param('id', new ParseUUIDPipe()) id: string) {
    const row = await this.db.job.findFirst({
      where: { ...developmentRole, id, isActive: true },
      select: {
        ...summary,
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
    return row;
  }
}
