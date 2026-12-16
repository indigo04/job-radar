import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';

/** Provide a shared Prisma client to database-backed services. */
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
