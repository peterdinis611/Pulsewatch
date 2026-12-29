FROM node:22-alpine AS base
RUN apk add --no-cache libc6-compat openssl
RUN corepack enable
WORKDIR /app

FROM base AS prepare
ARG TURBO_VERSION=2.11.17
RUN npm install -g turbo@${TURBO_VERSION}
COPY . .
RUN turbo prune @pulsewatch/notifier --docker

FROM base AS builder
COPY --from=prepare /app/out/json/ .
COPY --from=prepare /app/out/pnpm-lock.yaml ./pnpm-lock.yaml
RUN pnpm install --frozen-lockfile
COPY --from=prepare /app/out/full/ .
RUN pnpm turbo run build --filter=@pulsewatch/notifier

FROM base AS runner
ENV NODE_ENV=production
WORKDIR /app
COPY --from=builder /app .
EXPOSE 3002
CMD ["node", "apps/notifier/dist/main.js"]
