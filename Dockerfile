# syntax=docker/dockerfile:1
# This image runs the application only. Provide Postgres, Redis, and the
# variables declared in .env.schema at runtime; apply database migrations separately.

FROM node:24-bookworm-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
WORKDIR /app
RUN npm install --global pnpm@12.27.0

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile
COPY . .
# Varlock validates these at build time. Real values are supplied at runtime.
RUN DATABASE_URL=postgresql://localhost/vgclaw \
    REDIS_URL=redis://localhost:6379 \
    BETTER_AUTH_SECRET=build-only-placeholder-not-a-production-secret \
    BETTER_AUTH_URL=http://localhost:3000 \
    DISCORD_CLIENT_ID=build-only-placeholder \
    DISCORD_CLIENT_SECRET=build-only-placeholder \
    pnpm build

FROM base AS production-dependencies
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --prod --frozen-lockfile

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000
COPY --from=production-dependencies --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/package.json /app/.env.schema ./
COPY --from=build --chown=node:node /app/dist ./dist
USER node
EXPOSE 3000
CMD ["node", "--import", "varlock/auto-load", "node_modules/srvx/bin/srvx.mjs", "--prod", "--dir", ".", "--static", "dist/client", "--entry", "dist/server/server.js"]
