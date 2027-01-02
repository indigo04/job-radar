import {
  BadRequestException,
  Body,
  Controller,
  Header,
  Headers,
  Inject,
  NotFoundException,
  Put,
} from '@nestjs/common';
import { OwnerAuthService } from '../auth/owner-auth.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { markOpened } from '../openapi/owner.js';
import { openedInput } from './opened.js';
import { visible } from './publications.js';

/** Record a source click only for the signed-in owner, independent of profile edits. */
@Controller('profile')
export class OpenedController {
  constructor(
    @Inject(OwnerAuthService) private readonly auth: OwnerAuthService,
    @Inject(PrismaService) private readonly db: PrismaService,
  ) {}

  /** Idempotent across tabs. The destination itself is always a direct external link. */
  @Put('opened')
  @markOpened
  @Header('Cache-Control', 'private, no-store')
  async record(
    @Headers('cookie') cookie: string | undefined,
    @Headers('origin') origin: string | undefined,
    @Body() body: unknown,
  ) {
    const owner = await this.auth.owner(cookie);
    this.auth.checkOrigin(origin);
    const input = openedInput.safeParse(body);
    if (!input.success) throw new BadRequestException('Invalid publication');
    const { jobId, publishedAt } = input.data;
    return this.db.$transaction(async (tx) => {
      // Serialize with renewal writes before checking that the link is still current.
      await tx.$queryRaw`SELECT id FROM jobs WHERE id = ${jobId} FOR UPDATE`;
      const job = await tx.job.findFirst({
        where: { ...visible, id: jobId, publishedAt },
        select: { id: true },
      });
      if (!job) throw new NotFoundException('Publication no longer available');
      await tx.openedPublication.createMany({
        data: [{ userId: owner.id, jobId }],
        skipDuplicates: true,
      });
      return { opened: true };
    });
  }
}
