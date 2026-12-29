# @pulsewatch/graphql

GraphQL kontrakty namiesto pôvodných `.proto` súborov.

| Súbor | Použitie |
|---|---|
| `schema/api.public.graphql` | Dashboard → api |
| `schema/api.internal.graphql` | Worker → api (`leaseJobs`, `reportCheckResult`, `workerHeartbeat`) |
| `schema/notifier.graphql` | Api → notifier (`sendNotification`, `sendTestEmail`) |

Vo Fáze 2 pribudne GraphQL Code Generator a `graphql-inspector` na kontrolu spätnej kompatibility schém.

Mapovanie pôvodných gRPC RPC:

| Pôvodné RPC | GraphQL |
|---|---|
| `MonitorJobService.LeaseJobs` | `mutation leaseJobs` |
| `MonitorJobService.ReportResult` | `mutation reportCheckResult` |
| `MonitorJobService.Heartbeat` | `mutation workerHeartbeat` |
| `NotificationService.SendNotification` | `mutation sendNotification` |
| `NotificationService.SendTestEmail` | `mutation sendTestEmail` |

Chybové kódy v `extensions.code` nahrádzajú gRPC status kódy.
