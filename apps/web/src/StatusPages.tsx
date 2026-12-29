import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import * as stylex from "@stylexjs/stylex";
import { gql } from "./api";
import { EmptyState, ErrorState, LoadingBlock, Pager } from "./feedback";
import { INCIDENT_QUERY, INCIDENTS_QUERY, NOTIFICATION_QUERY, NOTIFICATIONS_QUERY } from "./queries";
import type { IncidentRecord, NotificationItem, PageInfo } from "./types";
import { Button, Select, StatusPill, TextInput, ui } from "./ui";
import { copyText } from "./toast";

function formatWhen(value: string | null | undefined): string {
  return value ? new Date(value).toLocaleString() : "—";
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
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["incidents", { status, search, page }],
    queryFn: async () =>
      (
        await gql<{ incidents: { items: IncidentRecord[]; page: PageInfo } }>(INCIDENTS_QUERY, {
          filter: { status: status || undefined, search: search || undefined },
          page,
          pageSize: 8,
        })
      ).incidents,
    refetchInterval: 8000,
  });

  return (
    <div className="page-pad mx-auto w-full">
      <div className="catalog-head flex items-end justify-between gap-4">
        <div>
          <p className="kicker">Výpadky</p>
          <h1 {...stylex.props(ui.h2)}>Incidenty</h1>
          <p {...stylex.props(ui.muted)}>Otvorené aj uzavreté výpadky s príčinou, trvaním a väzbou na monitor.</p>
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
      <div className="card-grid grid gap-4">
        {(query.data?.items ?? []).map((incident) => (
          <Link key={incident.id} to={`/app/incidents/${incident.id}`} className="ops-link">
            <article className={`ops-card ${incident.status === "OPEN" ? "tint-peach" : "tint-mint"}`} data-icon-trigger>
              <div className="monitor-card-top">
                <p className="kicker">{incident.monitorName}</p>
                <StatusPill status={incident.status} />
              </div>
              <h2>{incident.cause}</h2>
              <dl className="monitor-meta">
                <div>
                  <dt>Začiatok</dt>
                  <dd>{formatWhenShort(incident.startedAt)}</dd>
                </div>
                <div>
                  <dt>Trvanie</dt>
                  <dd>{incident.durationMs ? `${Math.round(incident.durationMs / 1000)} s` : "stále otvorený"}</dd>
                </div>
              </dl>
              <span className="monitor-open">Otvoriť detail</span>
            </article>
          </Link>
        ))}
      </div>
      {query.data?.items.length === 0 ? <EmptyState title="Žiadne incidenty" copy="Pri tomto filtri zatiaľ nič nie je." /> : null}
      {query.data ? (
        <Pager page={query.data.page.page} pageCount={query.data.page.pageCount} total={query.data.page.total} onPage={setPage} />
      ) : null}
    </div>
  );
}

export function IncidentDetailPage() {
  const { id } = useParams();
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
      <div className="page-pad mx-auto w-full">
        <EmptyState title="Incident sa nenašiel" copy="Tento výpadok neexistuje alebo patrí zmazanému monitoru." />
      </div>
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
        <article className={`${stylex.props(ui.card).className ?? ""} span-2`} {...stylex.props(ui.card)}>
          <p className="kicker">Časová os</p>
          <dl className="detail-dl">
            <dt>ID</dt>
            <dd>{incident.id}</dd>
            <dt>Začiatok</dt>
            <dd>{formatWhen(incident.startedAt)}</dd>
            <dt>Koniec</dt>
            <dd>{incident.endedAt ? formatWhen(incident.endedAt) : "ešte beží"}</dd>
            <dt>Príčina</dt>
            <dd>{incident.cause}</dd>
          </dl>
        </article>
      </div>
    </div>
  );
}

export function EmailsPage() {
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["notifications", { status, type, search, page }],
    queryFn: async () =>
      (
        await gql<{ notifications: { items: NotificationItem[]; page: PageInfo } }>(NOTIFICATIONS_QUERY, {
          filter: {
            status: status || undefined,
            type: type || undefined,
            search: search || undefined,
          },
          page,
          pageSize: 8,
        })
      ).notifications,
    refetchInterval: 8000,
  });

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
      <div className="card-grid grid gap-4">
        {(query.data?.items ?? []).map((item) => (
          <Link key={item.id} to={`/app/emails/${item.id}`} className="ops-link">
            <article
              className={`ops-card ${item.status === "SENT" ? "tint-mint" : item.status === "FAILED" || item.status === "DEAD" ? "tint-peach" : "tint-sky"}`}
              data-icon-trigger
            >
              <div className="monitor-card-top">
                <p className="kicker">{item.type}</p>
                <StatusPill status={item.status} />
              </div>
              <h2>{item.monitorName ?? "Bez monitora"}</h2>
              <dl className="monitor-meta">
                <div>
                  <dt>Pokusy</dt>
                  <dd>
                    {item.attemptCount}/{item.maxAttempts}
                  </dd>
                </div>
                <div>
                  <dt>Vytvorené</dt>
                  <dd>{formatWhenShort(item.createdAt)}</dd>
                </div>
                <div>
                  <dt>Príjemca</dt>
                  <dd>{item.deliveries[0]?.recipient ?? "—"}</dd>
                </div>
                <div>
                  <dt>Doručenie</dt>
                  <dd>{item.deliveries[0] ? item.deliveries[0].status : "čaká"}</dd>
                </div>
              </dl>
              {item.lastError ? <p className="monitor-incident">{item.lastError}</p> : null}
              <span className="monitor-open">Otvoriť detail</span>
            </article>
          </Link>
        ))}
      </div>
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
      <div className="page-pad mx-auto w-full">
        <EmptyState title="E-mail sa nenašiel" copy="Táto notifikácia v outboxe neexistuje." />
      </div>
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

