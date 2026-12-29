# Fáza 1 — výstupy na schválenie

- Architektúra: `docs/architecture.md`
- Databáza: `docs/database.md` a `packages/db/prisma/schema.prisma`
- GraphQL: `packages/graphql/schema/*.graphql`

Zmeny oproti zadaniu:

- gRPC → GraphQL všade (web, worker, notifier)
- SSE → GraphQL subscriptions
- `packages/proto` → `packages/graphql`
- `buf breaking` → `graphql-inspector`
- Heartbeat ostáva HTTP URL, nie GraphQL

Ďalší krok po schválení: Fáza 2 — kostra Turborepa a Docker Compose.
