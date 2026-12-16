import 'dotenv/config';
import { defineConfig, env } from 'prisma/config';

// Keep schema operations and the source seed on the same configured database.
export default defineConfig({
  schema: 'prisma/schema.prisma',

  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx src/prisma/seed.ts',
  },

  datasource: {
    url: env('DATABASE_URL'),
  },
});
