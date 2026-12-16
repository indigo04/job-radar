# syntax=docker/dockerfile:1
FROM node:26-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY next.config.ts tsconfig.json ./
COPY public ./public
COPY src ./src
# Only this public origin belongs in the static Google sign-in link.
ARG JOBRADAR_API_URL=http://localhost:4000/api/v1
ENV JOBRADAR_API_URL=${JOBRADAR_API_URL} NEXT_TELEMETRY_DISABLED=1 JOBRADAR_STANDALONE=true
RUN npm run build

FROM node:26-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
CMD ["node","server.js"]
