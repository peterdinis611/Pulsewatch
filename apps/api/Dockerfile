FROM node:22-alpine AS base
RUN apk add --no-cache libc6-compat openssl
RUN corepack enable
WORKDIR /app

FROM base AS prepare
RUN apk add --no-cache curl
ARG TURBO_VERSION=2.11.17
RUN npm install -g turbo@${TURBO_VERSION}
COPY . .
RUN turbo prune @pulsewatch/api --docker

FROM base AS builder
COPY --from=prepare /app/out/json/ .
COPY --from=prepare /app/out/pnpm-lock.yaml ./pnpm-lock.yaml
RUN pnpm install --frozen-lockfile
COPY --from=prepare /app/out/full/ .
ENV DATABASE_URL="file:./dev.db"
RUN pnpm turbo run build --filter=@pulsewatch/api

FROM base AS runner
ENV NODE_ENV=production
WORKDIR /app
COPY --from=builder /app .
RUN mkdir -p /data
ENV DATABASE_URL="file:/data/pulsewatch.db"
EXPOSE 3000
CMD ["sh", "-c", "pnpm --filter @pulsewatch/db migrate:deploy && node apps/api/dist/main.js"]
