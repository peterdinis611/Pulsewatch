# Pulsewatch — databázový model (Fáza 1)

SQLite + Prisma. Schéma: `packages/db/prisma/schema.prisma`.

SQLite nemá natívne enumy ani polia; Prisma ich mapuje na `TEXT` / JSON. Čiastočné unikátne indexy (jeden otvorený incident, jeden aktívny lease) sa v SQLite doplnia surovým SQL v migrácii, ak Prisma DSL nestačí.

## ER diagram

```mermaid
erDiagram
  User ||--o{ Session : has
  User {
    string id PK
    string email UK
    string passwordHash
    string role
    datetime onboardingCompletedAt
  }

  Workspace {
    string id PK
    string companyName
  }

  Monitor ||--o{ MonitorHeader : has
  Monitor ||--o{ MonitorRecipient : has
  Monitor ||--o{ CheckJob : has
  Monitor ||--o{ CheckResult : has
  Monitor ||--o{ Incident : has
  Monitor ||--o{ MonitorDailyStat : has
  Monitor ||--o{ SslObservation : has
  Monitor {
    string id PK
    string name
    string type
    string target
    string status
    int intervalSeconds
    int timeoutMs
    int failuresToDown
    int successesToUp
    int appliedSequence
    datetime nextCheckAt
    string heartbeatToken UK
  }

  CheckJob ||--o| CheckResult : produces
  CheckJob {
    string id PK
    string checkId UK
    string monitorId FK
    string status
    string leasedByWorkerId
    datetime leaseUntil
    int sequence
  }

  CheckResult {
    string id PK
    string checkId UK
    string monitorId FK
    boolean success
    int latencyMs
    datetime checkedAt
    boolean applied
  }

  Incident ||--o{ NotificationOutbox : triggers
  Incident {
    string id PK
    string monitorId FK
    datetime startedAt
    datetime endedAt
    int durationMs
    string cause
    string status
  }

  NotificationOutbox ||--o{ NotificationDelivery : attempts
  NotificationOutbox {
    string id PK
    string idempotencyKey UK
    string type
    string status
    int attemptCount
    datetime nextAttemptAt
  }

  Worker {
    string id PK
    string instanceId UK
    datetime lastHeartbeatAt
    int maxConcurrent
    int inFlight
  }

  NotificationDelivery {
    string id PK
    string idempotencyKey
    string status
    datetime sentAt
  }
```

## Tabuľky

### User / Session

Lokálni používatelia tímu. `role`: `ADMIN` | `VIEWER`. Heslo len ako argon2 hash. Session má `tokenHash`, `expiresAt`, voliteľne `csrfSecret`. `onboardingCompletedAt` je prázdne, kým nový účet nedokončí onboarding.

### Workspace

Jeden riadok pre tím. `companyName` sa nastaví pri onboardingu a zobrazí sa v dashboarde.

### Monitor

Konfigurácia a **odvodený stav** (denormalizovaný pre dashboard):

| Stĺpec | Význam |
|---|---|
| `type` | `HTTP` `TCP` `PING` `SSL` `HEARTBEAT` |
| `target` | URL, `host:port`, hostname, alebo prázdne pri heartbeat |
| `httpMethod`, `expectedStatus`, `searchText` | len HTTP; metódy `GET` `HEAD` `POST` `PUT` `PATCH` `DELETE` `QUERY` |
| `intervalSeconds` | default 60 |
| `timeoutMs` | default 10000 |
| `failuresToDown` / `successesToUp` | default 3 / 2 |
| `reminderIntervalSeconds` | null = bez pripomienky |
| `status` | `UP` `DOWN` `PAUSED` `UNKNOWN` |
| `consecutiveFailures` / `consecutiveSuccesses` | počítadlá automatu |
| `appliedSequence` | posledný aplikovaný výsledok |
| `nextCheckAt` | kedy je splatná ďalšia kontrola |
| `heartbeatToken` | unikátny token do URL |
| `lastHeartbeatAt` | posledné ohlásenie sledovanej aplikácie |
| `pausedAt` | nastavené pri pozastavení |

Zmazanie je mäkké (`deletedAt`), história ostane. Worker lease berie len `deletedAt IS NULL` a `status != PAUSED`.

### MonitorHeader

`name`, `valueEncrypted` (AES-256-GCM, base64), `sensitive`. Aj nesenzitívne hodnoty môžu byť šifrované jednotne; `sensitive` riadi redakciu v UI a logoch.

### MonitorRecipient

E-mail príjemcu na monitor. Unikátne `(monitorId, email)`.

### CheckJob

Splatná kontrola so zámkom.

| Stĺpec | Význam |
|---|---|
| `checkId` | UUID, idempotenčný kľúč výsledku |
| `sequence` | monotónne číslo na monitore |
| `status` | `PENDING` `LEASED` `COMPLETED` `EXPIRED` `CANCELLED` |
| `leasedByWorkerId` | worker, ktorý drží zámok |
| `leaseUntil` | koniec zámku |
| `scheduledAt` | plánovaný čas kontroly |

Index: `(status, leaseUntil)`, `(monitorId, status)`.

Pravidlo súbehu: pre daný `monitorId` smie existovať najviac jeden riadok so `status = LEASED` a `leaseUntil > now`. Vynúti to transakcia `BEGIN IMMEDIATE` v `leaseJobs`.

### CheckResult

Surový výsledok. `checkId` unikátne. `applied = true` len ak výsledok zmenil alebo potvrdil automat v správnom poradí. `ignoredReason`: `DUPLICATE` | `STALE` | `PAUSED` | `LEASE_MISMATCH`.

Ukladá `latencyMs`, `statusCode`, `errorCode`, `errorMessage`, `sslDaysRemaining`, `sslFingerprint`.

### Incident

`status`: `OPEN` | `RESOLVED`. Najviac jeden `OPEN` na monitor. `cause` je ľudsky čitateľný dôvod (timeout, HTTP 503, chýbajúci text, SSL handshake, heartbeat miss). `durationMs` sa doplní pri zatvorení; pri otvorenom incidente ho API počíta za behu.

### Worker

Registrácia podľa `instanceId`. `lastHeartbeatAt`, `maxConcurrent`, `inFlight`, `version`, `hostname`. API z toho počíta `alive`.

### NotificationOutbox

| Stĺpec | Význam |
|---|---|
| `idempotencyKey` | unikátny |
| `type` | `DOWN` `RECOVERY` `REMINDER` `SSL_EXPIRING` `TEST` |
| `payloadJson` | snapshot pre šablónu |
| `status` | `PENDING` `PROCESSING` `SENT` `FAILED` `DEAD` |
| `attemptCount`, `nextAttemptAt`, `lastError` | retry |

Vznik v tej istej transakcii ako zmena stavu.

### NotificationDelivery

História pokusov notifiera. Unikátne `idempotencyKey` pre úspešné odoslanie; duplicitné volanie vráti pôvodný výsledok bez druhého SMTP.

### SslObservation

Posledný videný certifikát: `fingerprint`, `notAfter`, `daysRemaining`, `expiryNotifiedAt`. Umožní poslať 14-dňové varovanie raz na fingerprint.

### MonitorDailyStat

Agregát za deň po 90-dňovej retencii: `checksTotal`, `checksFailed`, `availabilityRatio`, `latencyP50Ms`, `latencyP95Ms`. Unikátne `(monitorId, day)`.

### AuditLog (voliteľné, ale v schéme)

`actorUserId`, `action`, `entity`, `entityId`, `metadataJson`. CRUD monitorov a login zlyhania.

## Integrita, ktorú aplikácia vynucuje

1. Jeden otvorený incident na monitor.
2. Jeden aktívny lease na monitor.
3. `checkId` výsledku je idempotentný.
4. Outbox a zmena stavu sú atomické.
5. Soft-delete monitora zruší `PENDING`/`LEASED` joby (`CANCELLED`).

## SQLite prevádzka

- `PRAGMA journal_mode=WAL`
- `PRAGMA busy_timeout=5000`
- `PRAGMA foreign_keys=ON`
- Súbor na volume, zapisuje len `api`
- Záloha: kopírovať DB súbor pri krátkom `wal_checkpoint`
