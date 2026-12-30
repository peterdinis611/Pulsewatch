# Pulsewatch — architektúra (Fáza 1)

Nástroj na monitorovanie dostupnosti pre **jeden tím**. Nie je multi-tenant SaaS.

Komunikácia:

- Prehliadač ↔ `api`: **GraphQL** (HTTP) + **GraphQL subscriptions** (živé stavy).
- `worker` → `api`: interné GraphQL API.
- `api` → `notifier`: interné GraphQL API.
- Heartbeat monitorov: **HTTP** na unikátnu URL v `api` (externé aplikácie nepoužívajú GraphQL).

gRPC, Protocol Buffers a `packages/proto` sa nepoužívajú. Kontrakty sú v `packages/graphql`.

## 1. Kontext a hranice

```mermaid
flowchart LR
  Browser["Prehliadač\nReact dashboard"]
  Target["Sledované služby"]
  ExtApp["Aplikácia s heartbeat"]
  Mailpit["SMTP / Mailpit"]

  subgraph compose["Docker Compose — Pulsewatch"]
    Web["web"]
    Api["api\njediný prístup k DB"]
    Worker["worker × N"]
    Notifier["notifier"]
    Db[("SQLite WAL")]
  end

  Browser -->|"GraphQL + subscriptions"| Api
  Browser -->|"statické assety"| Web
  Worker -->|"GraphQL internal"| Api
  Worker -->|"HTTP/TCP/ICMP/TLS"| Target
  ExtApp -->|"POST /heartbeat/:token"| Api
  Api --> Db
  Api -->|"GraphQL notifier"| Notifier
  Notifier --> Mailpit
```

Pravidlá:

| Pravidlo | Dôvod |
|---|---|
| Len `api` číta a zapisuje SQLite | Jedna autorita stavu, transakcie, outbox |
| Worker nikdy neposiela e-mail | Oddelenie kontroly a doručenia |
| Notifier nikdy nemení stav monitora | Idempotentné doručenie |
| `packages/core` nemá NestJS ani Prisma | Testovateľná stavová logika |

## 2. Monorepo

```
apps/
  web/        React + Vite dashboard (GraphQL klient)
  api/        GraphQL pre web, interné GraphQL pre worker, heartbeat HTTP, DB
  worker/     kontroly, GraphQL klient na api
  notifier/   GraphQL server, SMTP
packages/
  graphql/    SDL schémy, codegen, graphql-inspector
  db/         Prisma schéma, migrácie, klient
  core/       stavy, incidenty, prahy — čistý TypeScript
  shared/     DTO, Zod schémy, konštanty, correlation ID
  config/     ESLint, tsconfig, Jest
```

`turbo.json` (Fáza 2): úlohy `generate`, `build`, `dev`, `lint`, `typecheck`, `test`. `build` a `test` závisia od `generate`. Cache zapnutá, `outputs` definované. Dockerfile každej appky používa `turbo prune --docker`.

## 3. GraphQL povrchy

Tri oddelené schémy, jedna knižnica kontraktov.

| Schéma | Server | Klient | Endpoint | Auth |
|---|---|---|---|---|
| `api.public` | api | web | `POST /graphql`, `WS /graphql` | session cookie + CSRF |
| `api.internal` | api | worker | `POST /internal/graphql` | `x-service-token` (prípadne mTLS) |
| `notifier` | notifier | api | `POST /graphql` | `x-service-token` (prípadne mTLS) |

Verzovanie: polia a typy sú aditívne. Breaking zmeny kontroluje `graphql-inspector` (`packages/graphql` snapshot + CI). Ekvivalent pôvodného `buf breaking`.

Na každom internom volaní:

- **deadline** — HTTP timeout na klientovi (`GRAPHQL_DEADLINE_MS`, default 5 s; `sendNotification` 15 s kvôli SMTP)
- **retry** — exponenciálny backoff s jitterom, max 5 pokusov, len sieť/timeout/5xx
- **chyby** — `extensions.code`: `UNAUTHENTICATED`, `FORBIDDEN`, `BAD_USER_INPUT`, `NOT_FOUND`, `CONFLICT`, `FAILED_PRECONDITION`, `UNAVAILABLE`
- **correlation ID** — hlavička `x-correlation-id` sa prenáša web → api → worker/notifier a do logov
- **health** — GraphQL pole `health` na interných schémach plus HTTP `/health` a `/ready`

Mutácie `reportCheckResult` a `sendNotification` sú idempotentné (`checkId`, `idempotencyKey`).

## 4. Tok kontroly

```mermaid
sequenceDiagram
  participant W as worker
  participant A as api
  participant C as packages/core
  participant D as SQLite
  participant N as notifier
  participant M as SMTP

  W->>A: mutation workerHeartbeat
  W->>A: mutation leaseJobs(capacity)
  A->>D: BEGIN IMMEDIATE, vyber splatné joby, zámok lease
  A-->>W: joby + checkId + leaseUntil
  W->>W: SSRF kontrola, DNS, redirecty, timeout
  W->>A: mutation reportCheckResult(checkId, ...)
  A->>D: ak checkId už existuje → vráť uložený výsledok
  A->>C: applyCheckResult(stav, prahy, poradie)
  C-->>A: nový stav, incident open/close, notifikácie
  A->>D: jedna transakcia: výsledok, stav, incident, outbox
  A-->>W: accepted / ignored (oneskorené)
  A->>N: mutation sendNotification(idempotencyKey)
  N->>M: SMTP
  N-->>A: sent / duplicate
  A-->>A: subscription monitorStatusChanged
```

### Lease a súbeh workerov

1. Worker hlási kapacitu (`inFlight`, `maxConcurrent`) heartbeat-om každých 10 s. Worker je stale po 30 s bez heartbeat-u.
2. Voľný worker žiada `leaseJobs` každých 5 s. Keď drží joby, pýta si ďalšie každú 1 s a hneď po dokončení kontroly.
3. `leaseJobs` v `BEGIN IMMEDIATE` transakcii:
   - vytvorí `CheckJob` pre monitory s `nextCheckAt <= now`, ktoré nie sú `PAUSED` a nemajú aktívny lease;
   - pridelí najviac `capacity` jobov volajúcemu workeru;
   - nastaví `leaseUntil = now + leaseTtl` (default 30 s).
4. Unikátny čiastočný zámok: jeden monitor má najviac jeden job v stave `LEASED` s `leaseUntil > now`.
5. Po expirácii lease môže job prevziať iný worker. Starý výsledok s pôvodným `checkId` sa prijme idempotentne, ale **neaplikuje sa**, ak už existuje novší aplikovaný výsledok (`appliedSequence`).
6. Heartbeat monitory worker nekontroluje. `api` ich vyhodnotí interne, keď vyprší interval bez ohlásenia.

Viac inštancií workera nesmie vykonať tú istú kontrolu naraz — to zabezpečuje lease v SQLite, nie koordinácia medzi workermi.

### Worker vypadol → UNKNOWN

`api` považuje workera za živého, ak `lastHeartbeatAt` je mladšie ako `WORKER_STALE_MS` (default 30 s).

- Ak **žiadny** worker nie je živý, aktívne monitory (`HTTP`, `TCP`, `PING`, `SSL`) prejdú do `UNKNOWN`, nie `DOWN`.
- `HEARTBEAT` monitory ostávajú v réžii `api` (prijímajú ohlásenia).
- `UNKNOWN` neotvára incident ako výpadok cieľa. Incident vzniká len pri `DOWN`.
- Keď sa worker vráti, ďalšie výsledky vrátia monitor do `UP`/`DOWN` podľa prahov.

## 5. Stavový automat (`packages/core`)

Stavy: `UP`, `DOWN`, `PAUSED`, `UNKNOWN`.

Vstupy: výsledok kontroly `success | failure`, prahy `failuresToDown` (default 3), `successesToUp` (default 2), príznak `paused`, príznak `workersAvailable`.

Pravidlá:

1. `PAUSED` ignoruje výsledky pre prechody; ukladá sa história, stav ostáva `PAUSED`.
2. Ak `workersAvailable = false` a typ nie je `HEARTBEAT` → `UNKNOWN`.
3. `DOWN` po `failuresToDown` neúspechoch po sebe.
4. `UP` po `successesToUp` úspechoch po sebe (z `DOWN` aj z `UNKNOWN`).
5. Jeden monitor má najviac jeden otvorený incident. Otvorenie pri vstupe do `DOWN`, zatvorenie pri návrate do `UP`.
6. Oneskorený výsledok: ak `checkedAt` / `sequence` je starší ako posledný aplikovaný, výsledok sa uloží, stav sa nemení.
7. Duplicitný `checkId`: žiadna zmena stavu, žiadny nový outbox záznam.

## 6. Typy kontrol (`apps/worker`)

Spoločné rozhranie:

```ts
interface CheckExecutor {
  readonly type: MonitorType;
  execute(job: LeasedJob, signal: AbortSignal): Promise<CheckOutcome>;
}
```

Implementácie: `HttpCheck`, `TcpCheck`, `PingCheck`, `SslCheck`. `HeartbeatCheck` žije v `api`.

SSRF (worker aj HTTP klient):

1. Parsovanie URL, len `http:`/`https:` podľa typu.
2. DNS resolve **pred** spojením.
3. Odmietnutie loopback, link-local, multicast, metadata IP, privátnych rozsahov.
4. Výnimky len z `SSRF_ALLOWED_CIDRS`.
5. Pri redirecte sa celá kontrola zopakuje na novej URL (max `HTTP_MAX_REDIRECTS`).
6. Timeout z monitora, AbortSignal.

## 7. E-maily a outbox

Udalosti: výpadok, obnovenie, voliteľná pripomienka kým je `DOWN`, SSL expirácia 14 dní vopred, testovací e-mail.

Transactional outbox:

- Zmena stavu / incidentu a riadok `NotificationOutbox` vzniknú v **jednej** Prisma transakcii.
- Dispatcher v `api` číta `PENDING` riadky, volá `sendNotification`.
- Notifier deduplikuje podľa `idempotencyKey` (unikátny index v histórii odoslaní).
- Pri chybe: `attemptCount++`, `nextAttemptAt` s backoffom, po `maxAttempts` stav `DEAD`.
- Šablóny HTML aj text.

`idempotencyKey` príklady:

- `incident:{incidentId}:opened`
- `incident:{incidentId}:resolved`
- `incident:{incidentId}:reminder:{n}`
- `ssl:{monitorId}:{fingerprint}:expiry14`

## 8. Bezpečnosť

- Prihlásenie e-mail + heslo, argon2id.
- Role `ADMIN` (CRUD monitorov, test e-mail, worker stav) a `VIEWER` (čítanie).
- Session: httpOnly cookie + CSRF token pre browser GraphQL; interné služby `x-service-token`.
- Verejná registrácia je otvorená len keď ešte nie je žiadny účet, alebo keď je `ALLOW_OPEN_REGISTER=true`. Ďalších ľudí pridáva admin.
- CSRF a service token sa porovnávajú v konštantnom čase. Mutácie vrátane logout vyžadujú CSRF.
- Rate limit: `login`, `register`, `changePassword`, `POST /heartbeat/:token`. GraphQL aliasy citlivých mutácií sú zakázané, limity počítajú každé volanie resolvera.
- Rate limit používa socket adresu. `X-Forwarded-For` sa berie len keď je `TRUST_PROXY` nastavené na dôveryhodný hop.
- E-maily sa NFKC-normalizujú a musia byť ASCII. Podobne vyzerajúce Unicode mená sa nesmú zliať do jedného účtu.
- GraphQL WebSocket kontroluje `Origin` a vyžaduje prihlásenú session.
- API beží na HTTP/1.1 s limitmi hlavičiek a času požiadavky. Cache-Control je `no-store`.
- API posiela bezpečnostné hlavičky (`nosniff`, `DENY` frame, `no-referrer`). V produkcii musia byť nastavené unikátne `SERVICE_TOKEN` a `ENCRYPTION_KEY`.
- Citlivé HTTP hlavičky: AES-256-GCM, kľúč `ENCRYPTION_KEY`. V GraphQL sa hodnoty citlivých hlavičiek nevracajú v plaintext, len názov a príznak `sensitive`.
- Štruktúrované logy (JSON), `correlationId` naprieč službami.
- Graceful shutdown: prestať prijímať lease, dokončiť in-flight, uvoľniť zámky, zavrieť DB.
- `/health` liveness, `/ready` kontrola DB (api) alebo SMTP (notifier) alebo posledný úspešný kontakt s api (worker).

## 9. Retencia

Surové `CheckResult` staršie ako 90 dní sa agregujú do `MonitorDailyStat` (počty, dostupnosť, p50/p95 latency) a zmažú. Agregáciu spúšťa `api` (cron v procese). Incidenty a história notifikácií ostávajú.

## 10. Prevádzka v Compose

Služby: `web`, `api`, `worker` (škálovateľný), `notifier`, `mailpit`. SQLite súbor na volume pripojenom len k `api`. `DATABASE_URL=file:/data/pulsewatch.db`. WAL režim.

Jedna zapisujúca inštancia `api` (SQLite). Workery môžu bežať vo viacerých replikách.

## 11. Testy (neskoršie fázy)

- Unit: `packages/core`
- Integrácia: GraphQL interné API + Prisma + SQLite (Testcontainers podľa potreby; SQLite môže bežať aj ako súbor v teste)
- E2E: cieľ spadne → incident → e-mail v Mailpit → cieľ sa obnoví → druhý e-mail
- CI: lint, typecheck, test, build
