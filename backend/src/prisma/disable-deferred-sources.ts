import 'dotenv/config';

import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient, JobSource } from '../generated/prisma/client.js';

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error('DATABASE_URL is not configured');
}

const adapter = new PrismaPg({
  connectionString,
});

const prisma = new PrismaClient({ adapter });

/** Disable only active deferred sources and print the resulting registry. */
async function main(): Promise<void> {
  const result = await prisma.source.updateMany({
    where: {
      name: {
        in: [JobSource.WORK_UA, JobSource.ROBOTA_UA, JobSource.JOBICO],
      },
      isEnabled: true,
    },
    data: {
      isEnabled: false,
    },
  });

  console.log(`Disabled sources: ${result.count}`);

  const sources = await prisma.source.findMany({
    select: {
      name: true,
      baseUrl: true,
      isEnabled: true,
    },
    orderBy: {
      name: 'asc',
    },
  });

  console.table(sources);
}

main()
  .catch((error: unknown) => {
    console.error(error);

    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
