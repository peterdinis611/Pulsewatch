import { createClient } from "graphql-ws";

const MONITOR_SUB = `subscription MonitorStatusChanged {
  monitorStatusChanged { monitorId status lastCheckedAt lastLatencyMs }
}`;
const INCIDENT_SUB = `subscription IncidentChanged {
  incidentChanged { incident { id monitorId status cause } }
}`;
const WORKER_SUB = `subscription WorkerStatusChanged {
  workerStatusChanged { id alive lastHeartbeatAt inFlight }
}`;

export type LiveEvent =
  | { kind: "status"; monitorId: string; status: string }
  | { kind: "incident"; id: string; monitorId: string; status: string; cause: string }
  | { kind: "worker"; alive: boolean };

export function subscribeLiveUpdates(onEvent: (event: LiveEvent) => void): () => void {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const client = createClient({
    url: `${protocol}//${window.location.host}/graphql`,
    retryAttempts: 8,
  });

  const unsubscribers = [
    client.subscribe(
      { query: MONITOR_SUB },
      {
        next: (payload) => {
          const data = payload.data as { monitorStatusChanged?: { monitorId: string; status: string } } | undefined;
          if (data?.monitorStatusChanged) {
            onEvent({ kind: "status", ...data.monitorStatusChanged });
          }
        },
        error: () => undefined,
        complete: () => undefined,
      },
    ),
    client.subscribe(
      { query: INCIDENT_SUB },
      {
        next: (payload) => {
          const data = payload.data as
            | { incidentChanged?: { incident: { id: string; monitorId: string; status: string; cause: string } } }
            | undefined;
          if (data?.incidentChanged?.incident) {
            onEvent({ kind: "incident", ...data.incidentChanged.incident });
          }
        },
        error: () => undefined,
        complete: () => undefined,
      },
    ),
    client.subscribe(
      { query: WORKER_SUB },
      {
        next: (payload) => {
          const data = payload.data as { workerStatusChanged?: { alive: boolean } } | undefined;
          if (data?.workerStatusChanged) {
            onEvent({ kind: "worker", alive: data.workerStatusChanged.alive });
          }
        },
        error: () => undefined,
        complete: () => undefined,
      },
    ),
  ];

  return () => {
    for (const unsubscribe of unsubscribers) {
      unsubscribe();
    }
    void client.dispose();
  };
}
