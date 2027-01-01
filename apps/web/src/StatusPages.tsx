import { useDebouncedValue } from "@tanstack/react-pacer";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import * as stylex from "@stylexjs/stylex";
import { gql } from "./api";
import { EmptyState, ErrorState, LoadingBlock, Pager } from "./feedback";
import { NotFoundPage } from "./ErrorPages";
import {
  DELETE_ALL_INCIDENTS,
  DELETE_INCIDENT,
  INCIDENT_QUERY,
  INCIDENTS_QUERY,
  ME_QUERY,
  NOTIFICATION_QUERY,
  NOTIFICATIONS_QUERY,
  ACKNOWLEDGE_INCIDENT,
  ADD_INCIDENT_NOTE,
  RESOLVE_INCIDENT,
} from "./queries";
import type { IncidentRecord, NotificationItem, PageInfo, User } from "./types";
import { DataTable, type DataColumn } from "./DataTable";
import { Button, Select, StatusPill, TextInput, ui } from "./ui";
import { copyText, errorMessage, notify } from "./toast";
import { UI_REFETCH_MS } from "./poll";

function formatWhen(value: string | null | undefined): string {
  return value ? new Date(value).toLocaleString() : "—";
}

function timelineLabel(kind: string): string {
  switch (kind) {
    case "OPENED":
      return "Výpadok začal";
    case "ACKNOWLEDGED":
      return "Potvrdené";
    case "NOTE":
      return "Poznámka";
    case "RESOLVED":
      return "Vyriešené";
    case "RECOVERED":
      return "Obnovené";
    default:
      return kind;
  }
}

function formatWhenShort(value: string | null | undefined): string {
  return value
    ? new Date(value).toLocaleString("sk-SK", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })
    : "—";
}

function parsePayload(payloadJson: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(payloadJson);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return { value: parsed };
  } catch {
    return null;
  }
}

function payloadText(value: unknown): string {
  if (value == null) {
    return "—";
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value);
}

export function IncidentsPage() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const me = useQuery({
    queryKey: ["me"],
    queryFn: async () => (await gql<{ me: User | null }>(ME_QUERY)).me,
  });
  const admin = me.data?.role === "ADMIN";
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch] = useDebouncedValue(search, { wait: 280 });
  const [page, setPage] = useState(1);
  const [confirmAll, setConfirmAll] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<IncidentRecord | null>(null);
  useEffect(() => {
    setPage(1);
  }, [debouncedSearch]);
  const query = useQuery({
    queryKey: ["incidents", { status, search: debouncedSearch, page }],
    queryFn: async () =>
      (
        await gql<{ incidents: { items: IncidentRecord[]; page: PageInfo } }>(INCIDENTS_QUERY, {
          filter: { status: status || undefined, search: debouncedSearch || undefined },
          page,
          pageSize: 8,
        })
      ).incidents,
    refetchInterval: UI_REFETCH_MS,
  });
  const columns = useMemo<Array<DataColumn<IncidentRecord>>>(
    () => [
      { accessorKey: "monitorName", header: "Monitor" },
      { accessorKey: "cause", header: "Príčina" },
      {
        accessorKey: "status",
        header: "Stav",
        cell: ({ getValue }) => <StatusPill status={String(getValue())} />,
      },
      {
        accessorKey: "startedAt",
        header: "Začiatok",
        cell: ({ getValue }) => formatWhenShort(String(getValue())),
      },
      {
        accessorKey: "durationMs",
        header: "Trvanie",
        cell: ({ getValue }) => {
          const value = getValue();
          return typeof value === "number" ? `${Math.round(value / 1000)} s` : "stále otvorený";
        },
      },
      {
        id: "actions",
        header: "Akcie",
        enableSorting: false,
        cell: ({ row }: { row: { original: IncidentRecord } }) => (
          <div className="table-actions" onClick={(event) => event.stopPropagation()}>
            {row.original.status === "OPEN" && !row.original.acknowledgedAt ? (
              <Button
                tone="ghost"
                onClick={async () => {
                  try {
                    await gql(ACKNOWLEDGE_INCIDENT, { id: row.original.id });
                    notify.success("Incident potvrdený", "Pripomienky sa zastavia.");
                    await client.invalidateQueries();
                  } catch (err) {
                    notify.error("Potvrdenie zlyhalo", errorMessage(err, "Skús to znova."));
                  }
                }}
              >
                Potvrdiť
              </Button>
            ) : null}
            {admin && row.original.status === "OPEN" ? (
              <Button
                tone="ghost"
                onClick={async () => {
                  try {
                    await gql(RESOLVE_INCIDENT, { id: row.original.id });
                    notify.success("Incident vyriešený", row.original.monitorName);
                    await client.invalidateQueries();
                  } catch (err) {
                    notify.error("Vyriešenie zlyhalo", errorMessage(err, "Skús to znova."));
                  }
                }}
              >
                Vyriešiť
              </Button>
            ) : null}
            {admin ? (
              <Button tone="ghost" onClick={() => setPendingDelete(row.original)}>
                Zmazať
              </Button>
            ) : null}
          </div>
        ),
      },
    ],
    [admin, client],
  );

  return (
    <div className="page-pad mx-auto w-full">
      <div className="catalog-head flex items-end justify-between gap-4">
        <div>
          <p className="kicker">Výpadky</p>
          <h1 {...stylex.props(ui.h2)}>Incidenty</h1>
          <p {...stylex.props(ui.muted)}>Otvorené aj uzavreté výpadky s príčinou, trvaním a väzbou na monitor.</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Button
            tone="ghost"
            onClick={() => {
              window.location.href = "/export/incidents.csv";
            }}
          >
            Export incidentov
          </Button>
          {admin ? (
            <Button tone="danger" onClick={() => setConfirmAll(true)}>
              Zmazať všetky
            </Button>
          ) : null}
        </div>
      </div>
      <div className="filter-bar cols-2 grid gap-2.5">
        <TextInput
          placeholder="Hľadať príčinu alebo monitor"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <Select
          value={status}
          aria-label="Stav"
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Stav</option>
          <option>OPEN</option>
          <option>RESOLVED</option>
        </Select>
      </div>
      {query.isLoading && !query.data ? <LoadingBlock label="Načítavam incidenty" /> : null}
      {query.error ? <ErrorState message={query.error.message} onRetry={() => void query.refetch()} /> : null}
      {query.data && query.data.items.length > 0 ? (
        <DataTable
          data={query.data.items}
          columns={columns}
          empty="Žiadne incidenty"
          onRowClick={(incident) => navigate(`/app/incidents/${incident.id}`)}
        />
      ) : null}
      {query.data?.items.length === 0 ? <EmptyState title="Žiadne incidenty" copy="Pri tomto filtri zatiaľ nič nie je." /> : null}
      {query.data ? (
        <Pager page={query.data.page.page} pageCount={query.data.page.pageCount} total={query.data.page.total} onPage={setPage} />
      ) : null}
      {pendingDelete ? (
        <div {...stylex.props(ui.overlay)} role="dialog" aria-modal="true" aria-labelledby="delete-incident-title">
          <div {...stylex.props(ui.card)} style={{ width: "min(420px, 100%)" }}>
            <h2 id="delete-incident-title" {...stylex.props(ui.h2)} style={{ fontSize: "1.4rem" }}>
              Zmazať incident?
            </h2>
            <p {...stylex.props(ui.muted)}>
              {pendingDelete.monitorName}: {pendingDelete.cause}
            </p>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <Button tone="ghost" onClick={() => setPendingDelete(null)}>
                Späť
              </Button>
              <Button
                tone="danger"
                onClick={async () => {
                  try {
                    await gql(DELETE_INCIDENT, { id: pendingDelete.id });
                    notify.success("Incident zmazaný", pendingDelete.monitorName);
                    setPendingDelete(null);
                    await client.invalidateQueries();
                  } catch (err) {
                    notify.error("Zmazanie zlyhalo", errorMessage(err, "Skús to znova."));
                  }
                }}
              >
                Zmazať
              </Button>
            </div>
          </div>
        </div>
      ) : null}
      {confirmAll ? (
        <div {...stylex.props(ui.overlay)} role="dialog" aria-modal="true" aria-labelledby="delete-all-title">
          <div {...stylex.props(ui.card)} style={{ width: "min(420px, 100%)" }}>
            <h2 id="delete-all-title" {...stylex.props(ui.h2)} style={{ fontSize: "1.4rem" }}>
              Zmazať všetky incidenty?
            </h2>
            <p {...stylex.props(ui.muted)}>Odstráni otvorené aj vyriešené výpadky. Túto akciu treba potvrdiť.</p>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <Button tone="ghost" onClick={() => setConfirmAll(false)}>
                Späť
              </Button>
              <Button
                tone="danger"
                onClick={async () => {
                  try {
                    const result = await gql<{ deleteAllIncidents: number }>(DELETE_ALL_INCIDENTS);
                    notify.success("Incidenty zmazané", `${result.deleteAllIncidents} záznamov`);
                    setConfirmAll(false);
                    await client.invalidateQueries();
                  } catch (err) {
                    notify.error("Zmazanie zlyhalo", errorMessage(err, "Skús to znova."));
                  }
                }}
              >
                Zmazať všetky
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function IncidentDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const client = useQueryClient();
  const me = useQuery({
    queryKey: ["me"],
    queryFn: async () => (await gql<{ me: User | null }>(ME_QUERY)).me,
  });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [note, setNote] = useState("");
  const query = useQuery({
    queryKey: ["incident", id],
    enabled: Boolean(id),
    queryFn: async () => (await gql<{ incident: IncidentRecord | null }>(INCIDENT_QUERY, { id })).incident,
  });
  if (query.isLoading) {
    return <LoadingBlock label="Načítavam incident" />;
  }
  if (query.error) {
    return <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />;
  }
  if (!query.data) {
    return (
      <NotFoundPage
        embedded
        kicker="Incident"
        title="Tento výpadok tu nie je."
        copy="Tento výpadok neexistuje alebo patrí zmazanému monitoru."
      />
    );
  }
  const incident = query.data;
  return (
    <div className="page-pad mx-auto w-full">
      <p className="kicker">
        <Link to="/app/incidents">Incidenty</Link>
      </p>
      <h1 {...stylex.props(ui.h2)}>{incident.cause}</h1>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "16px 0 8px" }}>
        <Button tone="ghost" onClick={() => void copyText(incident.id, "ID incidentu")}>
          Kopírovať ID
        </Button>
        <Link to={`/app/monitors/${incident.monitorId}`}>
          <Button tone="ghost">Otvoriť monitor</Button>
        </Link>
        {incident.status === "OPEN" && !incident.acknowledgedAt ? (
          <Button
            tone="ghost"
            onClick={async () => {
              try {
                await gql(ACKNOWLEDGE_INCIDENT, { id: incident.id });
                notify.success("Incident potvrdený", "Pripomienky sa zastavia.");
                await client.invalidateQueries();
              } catch (err) {
                notify.error("Potvrdenie zlyhalo", errorMessage(err, "Skús to znova."));
              }
            }}
          >
            Potvrdiť
          </Button>
        ) : null}
        {me.data?.role === "ADMIN" && incident.status === "OPEN" ? (
          <Button
            onClick={async () => {
              try {
                await gql(RESOLVE_INCIDENT, { id: incident.id });
                notify.success("Incident vyriešený", incident.monitorName);
                await client.invalidateQueries();
              } catch (err) {
                notify.error("Vyriešenie zlyhalo", errorMessage(err, "Skús to znova."));
              }
            }}
          >
            Vyriešiť
          </Button>
        ) : null}
        {me.data?.role === "ADMIN" ? (
          <Button tone="danger" onClick={() => setConfirmDelete(true)}>
            Zmazať
          </Button>
        ) : null}
      </div>
      <div className="bento" style={{ padding: 0, marginTop: 16 }}>
        <article {...stylex.props(ui.card)} className="tint-peach">
          <p className="kicker">Monitor</p>
          <h2 {...stylex.props(ui.h2)} style={{ fontSize: "1.3rem", marginTop: 8 }}>
            <Link to={`/app/monitors/${incident.monitorId}`}>{incident.monitorName}</Link>
          </h2>
          <p {...stylex.props(ui.muted)}>{incident.monitorId}</p>
        </article>
        <article {...stylex.props(ui.card)} className="tint-lavender">
          <p className="kicker">Stav</p>
          <div className="metric" style={{ marginTop: 8 }}>
            {incident.status}
          </div>
        </article>
        <article {...stylex.props(ui.card)} className="tint-mint">
          <p className="kicker">Trvanie</p>
          <div className="metric" style={{ marginTop: 8 }}>
            {incident.durationMs ? `${Math.round(incident.durationMs / 1000)}s` : "—"}
          </div>
          <p {...stylex.props(ui.muted)}>
            {incident.durationMs ? `${Math.round(incident.durationMs / 60000)} min` : "Výpadok ešte beží"}
          </p>
        </article>
      </div>
      <article {...stylex.props(ui.card)} className="incident-timeline-card">
          <p className="kicker">Časová os</p>
          <ol className="incident-timeline">
            {(incident.timeline ?? []).map((item) => (
              <li key={item.id} className={`incident-timeline-item kind-${item.kind.toLowerCase()}`}>
                <span className="incident-timeline-dot" />
                <div>
                  <strong>{timelineLabel(item.kind)}</strong>
                  <p>{item.message}</p>
                  <small>
                    {item.actorEmail ? `${item.actorEmail} · ` : ""}
                    {formatWhen(item.createdAt)}
                  </small>
                </div>
              </li>
            ))}
          </ol>
          <dl className="detail-dl" style={{ marginTop: 18 }}>
            <dt>ID</dt>
            <dd>{incident.id}</dd>
            <dt>Začiatok</dt>
            <dd>{formatWhen(incident.startedAt)}</dd>
            <dt>Koniec</dt>
            <dd>{incident.endedAt ? formatWhen(incident.endedAt) : "ešte beží"}</dd>
            <dt>Potvrdenie</dt>
            <dd>
              {incident.acknowledgedAt
                ? `${incident.acknowledgedByEmail ?? "tím"} · ${formatWhen(incident.acknowledgedAt)}`
                : "ešte nepotvrdené"}
            </dd>
            <dt>Vyriešenie</dt>
            <dd>
              {incident.resolvedByEmail
                ? `${incident.resolvedByEmail} · ${formatWhen(incident.endedAt)}`
                : incident.endedAt
                  ? `obnova služby · ${formatWhen(incident.endedAt)}`
                  : "ešte beží"}
            </dd>
          </dl>
      </article>
      <form
        className="incident-note-form"
        onSubmit={async (event) => {
          event.preventDefault();
          try {
            await gql(ADD_INCIDENT_NOTE, { incidentId: incident.id, body: note });
            setNote("");
            notify.success("Poznámka uložená", incident.monitorName);
            await client.invalidateQueries({ queryKey: ["incident", id] });
          } catch (err) {
            notify.error("Poznámka sa neuložila", errorMessage(err, "Skús to znova."));
          }
        }}
      >
        <p className="kicker">Tímová poznámka</p>
        <p {...stylex.props(ui.muted)}>Napíš, čo ste skúšali. Ostane na časovej osi pre celý tím.</p>
        <textarea
          value={note}
          onChange={(event) => setNote(event.target.value)}
          minLength={2}
          maxLength={500}
          rows={3}
          placeholder="Restartovali sme gateway, čakáme na DNS."
          required
        />
        <Button type="submit">Pridať poznámku</Button>
      </form>
      {confirmDelete ? (
        <div {...stylex.props(ui.overlay)} role="dialog" aria-modal="true" aria-labelledby="delete-detail-title">
          <div {...stylex.props(ui.card)} style={{ width: "min(420px, 100%)" }}>
            <h2 id="delete-detail-title" {...stylex.props(ui.h2)} style={{ fontSize: "1.4rem" }}>
              Zmazať incident?
            </h2>
            <p {...stylex.props(ui.muted)}>{incident.monitorName} ostane v katalógu. Zmaže sa len tento výpadok.</p>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <Button tone="ghost" onClick={() => setConfirmDelete(false)}>
                Späť
              </Button>
              <Button
                tone="danger"
                onClick={async () => {
                  try {
                    await gql(DELETE_INCIDENT, { id: incident.id });
                    notify.success("Incident zmazaný", incident.monitorName);
                    navigate("/app/incidents");
                  } catch (err) {
                    notify.error("Zmazanie zlyhalo", errorMessage(err, "Skús to znova."));
                  }
                }}
              >
                Zmazať
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function EmailsPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch] = useDebouncedValue(search, { wait: 280 });
  const [page, setPage] = useState(1);
  useEffect(() => {
    setPage(1);
  }, [debouncedSearch]);
  const query = useQuery({
    queryKey: ["notifications", { status, type, search: debouncedSearch, page }],
    queryFn: async () =>
      (
        await gql<{ notifications: { items: NotificationItem[]; page: PageInfo } }>(NOTIFICATIONS_QUERY, {
          filter: {
            status: status || undefined,
            type: type || undefined,
            search: debouncedSearch || undefined,
          },
          page,
          pageSize: 8,
        })
      ).notifications,
    refetchInterval: UI_REFETCH_MS,
  });
  const columns = useMemo<Array<DataColumn<NotificationItem>>>(
    () => [
      { accessorKey: "type", header: "Typ" },
      {
        accessorKey: "monitorName",
        header: "Monitor",
        cell: ({ getValue }) => String(getValue() ?? "Bez monitora"),
      },
      {
        accessorKey: "status",
        header: "Stav",
        cell: ({ getValue }) => <StatusPill status={String(getValue())} />,
      },
      {
        id: "attempts",
        header: "Pokusy",
        accessorFn: (row) => `${row.attemptCount}/${row.maxAttempts}`,
      },
      {
        accessorKey: "createdAt",
        header: "Vytvorené",
        cell: ({ getValue }) => formatWhenShort(String(getValue())),
      },
      {
        id: "recipient",
        header: "Príjemca",
        accessorFn: (row) => row.deliveries[0]?.recipient ?? "—",
      },
      {
        accessorKey: "lastError",
        header: "Chyba",
        cell: ({ getValue }) => String(getValue() ?? "—"),
      },
    ],
    [],
  );

  return (
    <div className="page-pad mx-auto w-full">
      <div className="catalog-head flex items-end justify-between gap-4">
        <div>
          <p className="kicker">Doručovanie</p>
          <h1 {...stylex.props(ui.h2)}>E-maily</h1>
          <p {...stylex.props(ui.muted)}>Fronta, pokusy, chyby a čas odoslania ku každému príjemcovi.</p>
        </div>
      </div>
      <div className="filter-bar cols-3 grid gap-2.5">
        <TextInput
          placeholder="Monitor, príjemca alebo kľúč"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <Select
          value={status}
          aria-label="Stav"
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Stav</option>
          <option>PENDING</option>
          <option>PROCESSING</option>
          <option>SENT</option>
          <option>FAILED</option>
          <option>DEAD</option>
        </Select>
        <Select
          value={type}
          aria-label="Typ"
          onChange={(e) => {
            setType(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Typ</option>
          <option>DOWN</option>
          <option>RECOVERY</option>
          <option>REMINDER</option>
          <option>SSL_EXPIRING</option>
          <option>TEST</option>
        </Select>
      </div>
      {query.isLoading && !query.data ? <LoadingBlock label="Načítavam e-maily" /> : null}
      {query.error ? <ErrorState message={query.error.message} onRetry={() => void query.refetch()} /> : null}
      {query.data && query.data.items.length > 0 ? (
        <DataTable
          data={query.data.items}
          columns={columns}
          empty="Žiadne e-maily"
          onRowClick={(item) => navigate(`/app/emails/${item.id}`)}
        />
      ) : null}
      {query.data?.items.length === 0 ? <EmptyState title="Žiadne e-maily" copy="Fronta je pri tomto filtri prázdna." /> : null}
      {query.data ? (
        <Pager page={query.data.page.page} pageCount={query.data.page.pageCount} total={query.data.page.total} onPage={setPage} />
      ) : null}
    </div>
  );
}

export function EmailDetailPage() {
  const { id } = useParams();
  const query = useQuery({
    queryKey: ["notification", id],
    enabled: Boolean(id),
    queryFn: async () => (await gql<{ notification: NotificationItem | null }>(NOTIFICATION_QUERY, { id })).notification,
  });
  if (query.isLoading) {
    return <LoadingBlock label="Načítavam e-mail" />;
  }
  if (query.error) {
    return <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />;
  }
  if (!query.data) {
    return (
      <NotFoundPage
        embedded
        kicker="E-mail"
        title="Tento e-mail tu nie je."
        copy="Táto notifikácia v outboxe neexistuje."
      />
    );
  }
  const item = query.data;
  const payload = parsePayload(item.payloadJson);
  const sentCount = item.deliveries.filter((delivery) => delivery.status === "SENT").length;
  const failedCount = item.deliveries.filter((delivery) => delivery.status === "FAILED").length;
  const duplicateCount = item.deliveries.filter((delivery) => delivery.status === "DUPLICATE").length;
  const remainingAttempts = Math.max(0, item.maxAttempts - item.attemptCount);
  return (
    <div className="page-pad mx-auto w-full">
      <p className="kicker">
        <Link to="/app/emails">E-maily</Link>
      </p>
      <h1 {...stylex.props(ui.h2)}>
        {item.type} · {item.monitorName ?? "bez monitora"}
      </h1>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "16px 0 8px" }}>
        <Button tone="ghost" onClick={() => void copyText(item.id, "ID e-mailu")}>
          Kopírovať ID
        </Button>
        <Button tone="ghost" onClick={() => void copyText(item.idempotencyKey, "Idempotency kľúč")}>
          Kopírovať kľúč
        </Button>
        <Button tone="ghost" onClick={() => void copyText(item.payloadJson, "Payload")}>
          Kopírovať payload
        </Button>
      </div>
      <div className="bento" style={{ padding: 0, marginTop: 16 }}>
        <article {...stylex.props(ui.card)} className="tint-sky">
          <p className="kicker">Stav fronty</p>
          <div className="metric" style={{ marginTop: 8 }}>
            {item.status}
          </div>
          <p {...stylex.props(ui.muted)}>
            {item.attemptCount}/{item.maxAttempts} · ostáva {remainingAttempts} pokusov
          </p>
        </article>
        <article {...stylex.props(ui.card)}>
          <p className="kicker">Ďalší pokus</p>
          <p style={{ marginTop: 10 }}>{formatWhen(item.nextAttemptAt)}</p>
          <p {...stylex.props(ui.muted)}>
            {item.status === "SENT" ? "Už odoslané, retry sa neplánuje." : "Fronta skúsi znova v tomto čase."}
          </p>
        </article>
        <article {...stylex.props(ui.card)} className="tint-mint">
          <p className="kicker">Doručenia</p>
          <div className="metric" style={{ marginTop: 8 }}>
            {item.deliveries.length}
          </div>
          <p {...stylex.props(ui.muted)}>
            {sentCount} SENT · {failedCount} FAILED · {duplicateCount} DUPLICATE
          </p>
        </article>
        <article {...stylex.props(ui.card)}>
          <p className="kicker">Vytvorené</p>
          <p>{formatWhen(item.createdAt)}</p>
          <p {...stylex.props(ui.muted)}>Aktualizované {formatWhen(item.updatedAt)}</p>
        </article>
        <article {...stylex.props(ui.card)} className="tint-peach">
          <p className="kicker">Chyba</p>
          <p>{item.lastError ?? "Žiadna posledná chyba."}</p>
        </article>
        <article className={`${stylex.props(ui.card).className ?? ""} span-2`}>
          <p className="kicker">Väzby</p>
          <dl className="detail-dl">
            <dt>ID</dt>
            <dd>{item.id}</dd>
            <dt>Idempotency kľúč</dt>
            <dd>{item.idempotencyKey}</dd>
            <dt>Typ</dt>
            <dd>{item.type}</dd>
            <dt>Monitor</dt>
            <dd>
              {item.monitorId ? (
                <Link to={`/app/monitors/${item.monitorId}`}>{item.monitorName ?? item.monitorId}</Link>
              ) : (
                "Bez monitora"
              )}
            </dd>
            <dt>Incident</dt>
            <dd>{item.incidentId ? <Link to={`/app/incidents/${item.incidentId}`}>{item.incidentId}</Link> : "Bez incidentu"}</dd>
          </dl>
        </article>
        <article className={`${stylex.props(ui.card).className ?? ""} span-2`}>
          <p className="kicker">Payload</p>
          {payload ? (
            <dl className="detail-dl">
              {Object.entries(payload).map(([key, value]) => (
                <span key={key} style={{ display: "contents" }}>
                  <dt>{key}</dt>
                  <dd>{payloadText(value)}</dd>
                </span>
              ))}
            </dl>
          ) : (
            <p {...stylex.props(ui.muted)}>Payload nie je platný JSON.</p>
          )}
          <pre className="email-pre">{item.payloadJson}</pre>
        </article>
        <article className={`${stylex.props(ui.card).className ?? ""} span-2`}>
          <p className="kicker">Doručenia</p>
          {item.deliveries.length === 0 ? <p {...stylex.props(ui.muted)}>Ešte nebolo odoslané žiadnemu príjemcovi.</p> : null}
          {item.deliveries.map((delivery) => (
            <div className="result-row wide" key={delivery.id}>
              <strong>{delivery.recipient}</strong>
              <span>{delivery.status}</span>
              <span>{formatWhen(delivery.sentAt)}</span>
              <span {...stylex.props(ui.muted)}>
                {delivery.errorMessage ?? delivery.providerId ?? "bez provider ID"}
                {` · ${delivery.id}`}
              </span>
            </div>
          ))}
        </article>
      </div>
    </div>
  );
}

