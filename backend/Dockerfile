# syntax=docker/dockerfile:1
FROM node:26-bookworm-slim AS base
WORKDIR /app
# Prisma CLI uses the platform OpenSSL libraries to deploy migrations.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

FROM base AS build
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY prisma ./prisma
COPY prisma7.config.ts ./
# Prisma detects NodeNext from tsconfig to emit .js imports for the compiled client.
COPY nest-cli.json tsconfig.json tsconfig.build.json ./
RUN DATABASE_URL=postgresql://build@localhost/build ./node_modules/.bin/prisma generate --config prisma7.config.ts
COPY src ./src
RUN npm run build

# Use the same compiled seed and schema as the backend. Compose runs this target before the local API.
FROM build AS migrate
USER node
CMD ["sh", "-ec", "./node_modules/.bin/prisma migrate deploy --config prisma7.config.ts && node dist/prisma/seed.js"]

FROM build AS production-deps
RUN npm prune --omit=dev --no-audit --no-fund

FROM base AS server
ENV NODE_ENV=production
COPY package.json ./
COPY --from=production-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist

FROM server AS runtime
ENV PORT=4000
# Docker populates an empty named volume once. Atomic profile updates need a writable directory.
RUN install -d -m 0700 -o node -g node /app/profile
COPY --chown=node:node --chmod=0600 matching-profile.example.json ./profile/matching-profile.local.json
ENV MATCHING_PROFILE_PATH=profile/matching-profile.local.json
USER node
EXPOSE 4000
CMD ["node", "dist/main.js"]

# Railway runs migrations in a separate pre-deploy container from this same image.
# A normal wake-up only starts NestJS. The platform supplies PORT at runtime.
FROM server AS railway
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/prisma7.config.ts ./
USER node
CMD ["node", "dist/main.js"]
