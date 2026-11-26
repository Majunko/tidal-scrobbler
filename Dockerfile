FROM node:22-alpine AS build
WORKDIR /app

RUN corepack enable && corepack prepare pnpm@12.18.0 --activate

# Dependency manifests first, so the install layer is cached.
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/core/package.json packages/core/
COPY apps/cli/package.json apps/cli/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile

COPY tsconfig.base.json vite.config.ts ./
COPY packages ./packages
COPY apps/web ./apps/web
RUN pnpm --filter @tidal/core build \
 && pnpm --filter @tidal/web build \
 && pnpm --filter @tidal/web deploy --prod /deploy

FROM node:22-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    PORT=3000 \
    DATA_DIR=/data

RUN addgroup -S app && adduser -S app -G app && mkdir -p /data && chown app:app /data

# Self-contained: build output + production dependencies, no workspace symlinks.
COPY --from=build --chown=app:app /deploy ./

USER app
VOLUME ["/data"]
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1

CMD ["node", "build/index.js"]
