import 'dotenv/config';

import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient, JobSource } from '../generated/prisma/client.js';

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL!,
});

const prisma = new PrismaClient({ adapter });

/** Upsert source URLs and apply initial enablement only when creating rows. */
async function main() {
  const sources = [
    {
      name: JobSource.DJINNI,
      baseUrl: 'https://djinni.co',
      isEnabled: true,
    },
    {
      name: JobSource.DOU,
      baseUrl: 'https://jobs.dou.ua',
      isEnabled: true,
    },
    {
      name: JobSource.WORK_UA,
      baseUrl: 'https://www.work.ua',
      isEnabled: false,
    },
    {
      name: JobSource.ROBOTA_UA,
      baseUrl: 'https://robota.ua',
      isEnabled: false,
    },
    {
      name: JobSource.ASHBY_WEB3,
      baseUrl: 'https://jobs.ashbyhq.com',
      isEnabled: false,
    },
    {
      name: JobSource.LEVER_WEB3,
      baseUrl: 'https://jobs.lever.co',
      isEnabled: false,
    },
    {
      name: JobSource.CAREERS,
      // Representative board only. The adapter owns the full employer allowlist.
      baseUrl: 'https://webbylab.com/vacancies/',
      isEnabled: false,
    },
    {
      name: JobSource.WEB3_CAREER,
      baseUrl: 'https://web3.career',
      isEnabled: false,
    },
    {
      name: JobSource.FIND_WEB3,
      baseUrl: 'https://findweb3.com',
      isEnabled: false,
    },
    {
      name: JobSource.JOBICO,
      baseUrl: 'https://jobico.io',
      isEnabled: false,
    },
  ];

  for (const source of sources) {
    await prisma.source.upsert({
      where: {
        name: source.name,
      },
      update: {
        baseUrl: source.baseUrl,
      },
      create: source,
    });
  }

  console.log('Database seeded successfully');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
