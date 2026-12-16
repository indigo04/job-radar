import {
  Inject,
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

/** Connect Prisma through the PostgreSQL adapter using the required database URL. */
@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor(
    @Inject(ConfigService) configService: Pick<ConfigService, 'getOrThrow'>,
  ) {
    const adapter = new PrismaPg({
      connectionString: configService.getOrThrow<string>('DATABASE_URL'),
    });

    super({ adapter });
  }

  /** Open the Prisma connection when Nest initializes the module. */
  async onModuleInit() {
    await this.$connect();
  }

  /** Disconnect the database client as Nest shuts down. */
  async onModuleDestroy() {
    await this.$disconnect();
  }
}
