import { useDebouncedValue } from "@tanstack/react-pacer";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Pause, Pencil, Play, Plus, RefreshCw, Trash2 } from "pulsoicon-react";
import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import * as stylex from "@stylexjs/stylex";
import { gql } from "./api";
import {
  CLONE_MONITOR,
  CREATE_MONITOR,
  DELETE_MONITOR,
  MONITOR_GROUPS_QUERY,
  MONITOR_QUERY,
  MONITORS_PAGE_QUERY,
  PAUSE_MONITOR,
  RESUME_MONITOR,
  RUN_MONITOR_CHECK,
  TEST_EMAIL,
  UPDATE_MONITOR,
} from "./queries";
import type { HeaderDraft, Monitor, MonitorDetail, MonitorStatus, MonitorType, PageInfo, User } from "./types";
import { Button, Checkbox, Field, Gauge, Select, StatusPill, TextInput, ui } from "./ui";
import { EmptyState, ErrorState, LoadingBlock, Pager } from "./feedback";
import { NotFoundPage } from "./ErrorPages";
import { copyText, errorMessage, notify } from "./toast";
import { UI_REFETCH_MS } from "./poll";

function cardClass(extra?: string): string {
  const base = stylex.props(ui.card).className ?? "";
  return extra ? `${base} ${extra}` : base;
}

function formatWhen(value: string | null | undefined): string {
  return value ? new Date(value).toLocaleString() : "—";
}

function latencyStats(points: Array<{ latencyMs: number | null }>) {
  const values = points.map((point) => point.latencyMs).filter((value): value is number => value != null);
  if (values.length === 0) {
    return { min: null, avg: null, max: null, count: 0 };
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const avg = Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
  return { min, avg, max, count: values.length };
}

function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: async () => (await gql<{ me: User | null }>("query Me { me { id email role onboardingCompleted } }")).me,
  });
}

export function MonitorsPage() {
  const me = useMe();
  const client = useQueryClient();
  const [status, setStatus] = useState<MonitorStatus | "">("");
  const [type, setType] = useState<MonitorType | "">("");
  const [groupName, setGroupName] = useState("");
  const [tag, setTag] = useState("");
  const [search, setSearch] = useState("");
  const taxonomy = useQuery({
    queryKey: ["monitor-taxonomy"],
    queryFn: async () => gql<{ monitorGroups: string[]; monitorTags: string[] }>(MONITOR_GROUPS_QUERY),
  });
  const [debouncedSearch] = useDebouncedValue(search, { wait: 280 });
  const [page, setPage] = useState(1);
  useEffect(() => {
    setPage(1);
  }, [debouncedSearch]);
  const monitors = useQuery({
    queryKey: ["monitors", { status, type, groupName, tag, search: debouncedSearch, page }],
    queryFn: async () =>
      (
        await gql<{ monitorsPage: { items: Monitor[]; page: PageInfo } }>(MONITORS_PAGE_QUERY, {
          filter: {
            status: status || undefined,
            type: type || undefined,
            groupName: groupName || undefined,
            tag: tag || undefined,
            search: debouncedSearch || undefined,
          },
          page,
          pageSize: 8,
        })
      ).monitorsPage,
    refetchInterval: UI_REFETCH_MS,
  });

  return (
    <div className="page-pad mx-auto w-full">
      <div className="catalog-head flex items-end justify-between gap-4">
        <div>
          <p className="kicker">Katalóg</p>
          <h1 {...stylex.props(ui.h2)}>Monitory</h1>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Button
            tone="ghost"
            onClick={() => {
              window.location.href = "/export/checks.csv";
            }}
          >
            Export kontrol
          </Button>
          {me.data?.role === "ADMIN" ? (
            <Link to="/app/monitors/new">
              <Button>
                <Plus size={16} /> Nový monitor
              </Button>
            </Link>
          ) : null}
        </div>
      </div>
      <div className="filter-bar cols-5 grid gap-2.5">
        <TextInput
          placeholder="Hľadať podľa názvu"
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
            setStatus(e.target.value as MonitorStatus | "");
            setPage(1);
          }}
        >
          <option value="">Stav</option>
          <option>UP</option>
          <option>DOWN</option>
          <option>PAUSED</option>
          <option>UNKNOWN</option>
        </Select>
        <Select
          value={type}
          aria-label="Typ"
          onChange={(e) => {
            setType(e.target.value as MonitorType | "");
            setPage(1);
          }}
        >
          <option value="">Typ</option>
          <option>HTTP</option>
          <option>TCP</option>
          <option>PING</option>
          <option>SSL</option>
          <option>HEARTBEAT</option>
        </Select>
        <Select
          value={groupName}
          aria-label="Skupina"
          onChange={(e) => {
            setGroupName(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Skupina</option>
          {(taxonomy.data?.monitorGroups ?? []).map((group) => (
            <option key={group}>{group}</option>
          ))}
        </Select>
        <Select
          value={tag}
          aria-label="Štítok"
          onChange={(e) => {
            setTag(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Štítok</option>
          {(taxonomy.data?.monitorTags ?? []).map((item) => (
            <option key={item}>{item}</option>
          ))}
        </Select>
      </div>
      {monitors.isLoading && !monitors.data ? <LoadingBlock label="Načítavam monitory" /> : null}
      <div className="card-grid grid gap-4">
        {(monitors.data?.items ?? []).map((monitor) => (
          <article
            key={monitor.id}
            className={`monitor-card ${monitor.status === "UP" ? "tint-mint" : monitor.status === "DOWN" ? "tint-peach" : monitor.status === "PAUSED" ? "tint-paused" : "tint-sky"}`}
            data-icon-trigger
          >
            <div className="monitor-card-top">
              <p className="kicker">{monitor.type}</p>
              <StatusPill status={monitor.status} />
            </div>
            <h2>
              <Link to={`/app/monitors/${monitor.id}`}>{monitor.name}</Link>
            </h2>
            <p className="monitor-target">{monitor.target || "heartbeat"}</p>
            {monitor.groupName || (monitor.tags && monitor.tags.length > 0) ? (
              <div className="chip-row monitor-tags">
                {monitor.groupName ? <span className="chip">{monitor.groupName}</span> : null}
                {(monitor.tags ?? []).map((item) => (
                  <span className="chip" key={item}>
                    {item}
                  </span>
                ))}
              </div>
            ) : null}
            <dl className="monitor-meta">
              <div>
                <dt>Interval</dt>
                <dd>{monitor.intervalSeconds}s</dd>
              </div>
              <div>
                <dt>Timeout</dt>
                <dd>{monitor.timeoutMs} ms</dd>
              </div>
              <div>
                <dt>Príjemcovia</dt>
                <dd>{monitor.recipients.length}</dd>
              </div>
              <div>
                <dt>Odozva</dt>
                <dd>{monitor.lastLatencyMs != null ? `${monitor.lastLatencyMs} ms` : "—"}</dd>
              </div>
            </dl>
            {monitor.openIncident ? <p className="monitor-incident">Otvorený incident: {monitor.openIncident.cause}</p> : null}
            {me.data?.role === "ADMIN" ? (
              <div className="monitor-actions">
                <Link to={`/app/monitors/${monitor.id}/edit`}>
                  <Button tone="ghost">
                    <Pencil size={16} /> Upraviť
                  </Button>
                </Link>
                {monitor.type !== "HEARTBEAT" && monitor.status !== "PAUSED" ? (
                  <Button
                    tone="ghost"
                    onClick={async () => {
                      try {
                        await gql(RUN_MONITOR_CHECK, { id: monitor.id });
                        notify.info("Kontrola zaradená", monitor.name);
                        await client.invalidateQueries();
                      } catch (err) {
                        notify.error("Kontrola sa nespustila", errorMessage(err, "Skús to znova."));
                      }
                    }}
                  >
                    <RefreshCw size={16} /> Overiť
                  </Button>
                ) : null}
                <Button
                  tone="ghost"
                  onClick={async () => {
                    try {
                      const cloned = await gql<{ cloneMonitor: { id: string; name: string } }>(CLONE_MONITOR, {
                        id: monitor.id,
                      });
                      notify.success("Monitor skopírovaný", cloned.cloneMonitor.name);
                      await client.invalidateQueries();
                    } catch (err) {
                      notify.error("Kópia zlyhala", errorMessage(err, "Skús to znova."));
                    }
                  }}
                >
                  <Copy size={16} /> Kópia
                </Button>
                <Button
                  tone="ghost"
                  onClick={async () => {
                    try {
                      if (monitor.status === "PAUSED") {
                        await gql(RESUME_MONITOR, { id: monitor.id });
                        notify.success("Monitor obnovený", monitor.name);
                      } else {
                        await gql(PAUSE_MONITOR, { id: monitor.id });
                        notify.warning("Monitor pozastavený", monitor.name);
                      }
                      await client.invalidateQueries();
                    } catch (err) {
                      notify.error("Akcia zlyhala", errorMessage(err, "Skús to znova."));
                    }
                  }}
                >
                  {monitor.status === "PAUSED" ? <Play size={16} /> : <Pause size={16} />}
                  {monitor.status === "PAUSED" ? "Obnoviť" : "Pauza"}
                </Button>
              </div>
            ) : (
              <Link to={`/app/monitors/${monitor.id}`} className="monitor-open">
                Otvoriť detail
              </Link>
            )}
          </article>
        ))}
      </div>
      {monitors.error ? <ErrorState message={monitors.error.message} onRetry={() => void monitors.refetch()} /> : null}
      {monitors.data?.items.length === 0 ? <EmptyState title="Žiadne monitory" copy="Skús iný filter alebo pridaj nový monitor." /> : null}
      {monitors.data ? (
        <Pager
          page={monitors.data.page.page}
          pageCount={monitors.data.page.pageCount}
          total={monitors.data.page.total}
          onPage={setPage}
        />
      ) : null}
    </div>
  );
}

export function MonitorDetailPage() {
  const { id } = useParams();
  const me = useMe();
  const client = useQueryClient();
  const navigate = useNavigate();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const monitor = useQuery({
    queryKey: ["monitor", id],
    enabled: Boolean(id),
    queryFn: async () => (await gql<{ monitor: MonitorDetail | null }>(MONITOR_QUERY, { id })).monitor,
    refetchInterval: UI_REFETCH_MS,
  });
  const data = monitor.data;
  if (monitor.isLoading) {
    return <LoadingBlock label="Načítavam monitor" />;
  }
  if (monitor.error) {
    return <ErrorState message={monitor.error.message} onRetry={() => void monitor.refetch()} />;
  }
  if (!data) {
    return (
      <NotFoundPage
        embedded
        kicker="Monitor"
        title="Tento monitor tu nie je."
        copy="Tento monitor neexistuje alebo bol zmazaný."
      />
    );
  }
  const points = data.latencySeries.filter((point) => point.latencyMs !== null);
  const max = Math.max(1, ...points.map((point) => point.latencyMs ?? 0));
  const checks = data.availability24.checksTotal;
  const failed = data.availability24.checksFailed;
  const latency = latencyStats(data.latencySeries);

  return (
    <div className="page-pad mx-auto w-full">
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <p className="kicker">
            <Link to="/app/monitors">Monitory</Link>
          </p>
          <h1 {...stylex.props(ui.h2)}>{data.name}</h1>
          <p {...stylex.props(ui.muted)}>
            {data.type} · {data.target || data.heartbeatUrl}
            {data.lastCheckedAt ? ` · ${formatWhen(data.lastCheckedAt)}` : ""}
          </p>
        </div>
        <StatusPill status={data.status} />
      </div>
      {me.data?.role === "ADMIN" ? (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "16px 0" }}>
          <Link to={`/app/monitors/${data.id}/edit`}>
            <Button tone="ghost">Upraviť</Button>
          </Link>
          {data.type !== "HEARTBEAT" && data.status !== "PAUSED" ? (
            <Button
              onClick={async () => {
                try {
                  await gql(RUN_MONITOR_CHECK, { id: data.id });
                  notify.info("Kontrola zaradená", "Worker ju vezme hneď.");
                  await client.invalidateQueries();
                } catch (err) {
                  notify.error("Kontrola sa nespustila", errorMessage(err, "Skús to znova."));
                }
              }}
            >
              <RefreshCw size={16} /> Spustiť kontrolu
            </Button>
          ) : null}
          <Button
            tone="ghost"
            onClick={async () => {
              try {
                const cloned = await gql<{ cloneMonitor: { id: string; name: string } }>(CLONE_MONITOR, { id: data.id });
                notify.success("Monitor skopírovaný", cloned.cloneMonitor.name);
                navigate(`/app/monitors/${cloned.cloneMonitor.id}/edit`);
              } catch (err) {
                notify.error("Kópia zlyhala", errorMessage(err, "Skús to znova."));
              }
            }}
          >
            <Copy size={16} /> Skopírovať
          </Button>
          <Button
            tone="ghost"
            onClick={async () => {
              try {
                if (data.status === "PAUSED") {
                  await gql(RESUME_MONITOR, { id: data.id });
                  notify.success("Monitor obnovený", data.name);
                } else {
                  await gql(PAUSE_MONITOR, { id: data.id });
                  notify.warning("Monitor pozastavený", data.name);
                }
                await client.invalidateQueries();
              } catch (err) {
                notify.error("Akcia zlyhala", errorMessage(err, "Skús to znova."));
              }
            }}
          >
            {data.status === "PAUSED" ? "Obnoviť" : "Pozastaviť"}
          </Button>
          <Button
            tone="ghost"
            onClick={async () => {
              try {
                await gql(TEST_EMAIL, { monitorId: data.id });
                notify.info("Testovací e-mail je vo fronte", data.name);
              } catch (err) {
                notify.error("E-mail sa nepodarilo zaradiť", errorMessage(err, "Skús to znova."));
              }
            }}
          >
            Testovací e-mail
          </Button>
          <Button tone="danger" onClick={() => setConfirmDelete(true)}>
            Zmazať
          </Button>
        </div>
      ) : null}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <Button tone="ghost" onClick={() => void copyText(data.target || data.heartbeatUrl || data.id, "Cieľ")}>
          Kopírovať cieľ
        </Button>
        <Button tone="ghost" onClick={() => void copyText(data.id, "ID monitora")}>
          Kopírovať ID
        </Button>
        {data.heartbeatUrl ? (
          <Button tone="ghost" onClick={() => void copyText(data.heartbeatUrl ?? "", "Heartbeat URL")}>
            Kopírovať heartbeat
          </Button>
        ) : null}
      </div>
      {data.openIncident ? (
        <article {...stylex.props(ui.card)} className="tint-peach" style={{ marginBottom: 16 }}>
          <p className="kicker">Otvorený incident</p>
          <h2 {...stylex.props(ui.h2)} style={{ fontSize: "1.3rem", marginTop: 8 }}>
            <Link to={`/app/incidents/${data.openIncident.id}`}>{data.openIncident.cause}</Link>
          </h2>
          <p {...stylex.props(ui.muted)}>
            {data.openIncident.status} · od {formatWhen(data.openIncident.startedAt)}
          </p>
        </article>
      ) : null}
      <div className="bento" style={{ padding: 0, marginTop: 8 }}>
        <article {...stylex.props(ui.card)}>
          <Gauge
            value={data.lastLatencyMs ?? 0}
            max={Math.max(data.timeoutMs, 1)}
            label="Posledná odozva"
            caption={data.lastLatencyMs == null ? "Zatiaľ bez merania" : `${data.lastLatencyMs} ms z ${data.timeoutMs} ms`}
          />
        </article>
        {[
          ["24 h", data.availability24],
          ["7 dní", data.availability7],
          ["30 dní", data.availability30],
        ].map(([label, window]) => {
          const stats = window as { ratio: number; checksTotal: number; checksFailed: number };
          return (
            <article key={String(label)} {...stylex.props(ui.card)}>
              <p className="kicker">{label as string}</p>
              <div className="metric" style={{ marginTop: 8 }}>
                {stats.checksTotal === 0 ? "—" : `${Math.round(stats.ratio * 1000) / 10}%`}
              </div>
              <p {...stylex.props(ui.muted)}>
                {stats.checksTotal} kontrol · {stats.checksFailed} chýb
              </p>
            </article>
          );
        })}
        <article className={cardClass("span-2")}>
          <p className="kicker">Odozva za 24 h</p>
          {points.length === 0 ? (
            <p {...stylex.props(ui.muted)}>Zatiaľ nie sú merania. Worker ešte nemusel stihnúť prvú kontrolu.</p>
          ) : (
            <svg viewBox="0 0 600 160" width="100%" height="160" role="img" aria-label="Graf odozvy">
              <polyline
                fill="none"
                stroke="#e8752a"
                strokeWidth="3"
                points={points
                  .map((point, index) => {
                    const x = points.length === 1 ? 0 : (index / (points.length - 1)) * 600;
                    const y = 150 - ((point.latencyMs ?? 0) / max) * 140;
                    return `${x},${y}`;
                  })
                  .join(" ")}
              />
            </svg>
          )}
        </article>
        <article {...stylex.props(ui.card)}>
          <p className="kicker">Dnes / 24 h</p>
          <div className="metric" style={{ marginTop: 8 }}>
            {checks}
          </div>
          <p {...stylex.props(ui.muted)}>{failed} neúspešných kontrol</p>
        </article>
        <article {...stylex.props(ui.card)} className="tint-sky">
          <p className="kicker">Odozva 24 h</p>
          <div className="chip-row" style={{ marginTop: 12 }}>
            <span className="chip">Min {latency.min != null ? `${latency.min} ms` : "—"}</span>
            <span className="chip">Priemer {latency.avg != null ? `${latency.avg} ms` : "—"}</span>
            <span className="chip">Max {latency.max != null ? `${latency.max} ms` : "—"}</span>
          </div>
          <p {...stylex.props(ui.muted)}>{latency.count} meraní s číslom odozvy</p>
        </article>
        <article {...stylex.props(ui.card)}>
          <p className="kicker">Ďalšia kontrola</p>
          <p style={{ marginTop: 10 }}>{formatWhen(data.nextCheckAt)}</p>
          <p {...stylex.props(ui.muted)}>
            Interval {data.intervalSeconds}s · timeout {data.timeoutMs} ms
          </p>
        </article>
        <article {...stylex.props(ui.card)} className="tint-mint">
          <p className="kicker">Séria</p>
          <div className="metric" style={{ marginTop: 8 }}>
            {data.consecutiveFailures}
          </div>
          <p {...stylex.props(ui.muted)}>
            po sebe chýb · {data.consecutiveSuccesses} úspechov · DOWN po {data.failuresToDown} · UP po {data.successesToUp}
          </p>
        </article>
        <article className={cardClass("span-2")}>
          <p className="kicker">Prevádzka</p>
          <dl className="detail-dl">
            <dt>ID</dt>
            <dd>{data.id}</dd>
            <dt>Stav</dt>
            <dd>{data.status}</dd>
            <dt>Posledná kontrola</dt>
            <dd>{formatWhen(data.lastCheckedAt)}</dd>
            <dt>Posledný heartbeat</dt>
            <dd>{formatWhen(data.lastHeartbeatAt)}</dd>
            <dt>Pauza</dt>
            <dd>{formatWhen(data.pausedAt)}</dd>
            <dt>Aplikovaná sekvencia</dt>
            <dd>{data.appliedSequence}</dd>
            <dt>Vytvorené</dt>
            <dd>{formatWhen(data.createdAt)}</dd>
            <dt>Upravené</dt>
            <dd>{formatWhen(data.updatedAt)}</dd>
          </dl>
        </article>
        <article className={cardClass("span-2")}>
          <p className="kicker">Konfigurácia</p>
          <div className="chip-row" style={{ marginTop: 12 }}>
            <span className="chip">Interval {data.intervalSeconds}s</span>
            <span className="chip">Timeout {data.timeoutMs} ms</span>
            <span className="chip">Down po {data.failuresToDown}</span>
            <span className="chip">Up po {data.successesToUp}</span>
            {data.httpMethod ? <span className="chip">{data.httpMethod}</span> : null}
            {data.expectedStatus != null ? <span className="chip">HTTP {data.expectedStatus}</span> : null}
            {data.searchText ? <span className="chip">Hľadá „{data.searchText}“</span> : null}
            {data.reminderIntervalSeconds ? <span className="chip">Pripomienka {data.reminderIntervalSeconds}s</span> : null}
            {data.groupName ? <span className="chip">{data.groupName}</span> : null}
            {(data.tags ?? []).map((item) => (
              <span className="chip" key={item}>
                {item}
              </span>
            ))}
          </div>
          {data.heartbeatUrl ? (
            <p {...stylex.props(ui.muted)} style={{ marginBottom: 0 }}>
              Heartbeat URL: {data.heartbeatUrl}
            </p>
          ) : null}
        </article>
        <article {...stylex.props(ui.card)}>
          <p className="kicker">Príjemcovia</p>
          <div className="chip-row" style={{ marginTop: 12 }}>
            {data.recipients.map((recipient) => (
              <span className="chip" key={recipient.email}>
                {recipient.email}
              </span>
            ))}
          </div>
        </article>
        <article className={cardClass("span-2")}>
          <p className="kicker">SSL</p>
          {data.sslObservation ? (
            <dl className="detail-dl">
              <dt>Zostáva dní</dt>
              <dd>{data.sslObservation.daysRemaining}</dd>
              <dt>Platí do</dt>
              <dd>{formatWhen(data.sslObservation.notAfter)}</dd>
              <dt>Odtlačok</dt>
              <dd>{data.sslObservation.fingerprint}</dd>
              <dt>Pozorované</dt>
              <dd>{formatWhen(data.sslObservation.observedAt)}</dd>
            </dl>
          ) : (
            <p {...stylex.props(ui.muted)}>
              {data.type === "SSL" ? "Certifikát ešte nebol pozorovaný." : "Tento monitor SSL meranie nesleduje."}
            </p>
          )}
          {data.sslObservation ? (
            <div style={{ marginTop: 12 }}>
              <Button tone="ghost" onClick={() => void copyText(data.sslObservation?.fingerprint ?? "", "Odtlačok")}>
                Kopírovať odtlačok
              </Button>
            </div>
          ) : null}
        </article>
        <article className={cardClass("span-2")}>
          <p className="kicker">HTTP hlavičky</p>
          {data.headers.length === 0 ? <p {...stylex.props(ui.muted)}>Žiadne vlastné hlavičky.</p> : null}
          {data.headers.map((header) => (
            <div className="result-row" key={header.name}>
              <strong>{header.name}</strong>
              <span>{header.sensitive ? "citlivá" : "verejná"}</span>
              <span {...stylex.props(ui.muted)}>{header.sensitive ? "skrytá" : (header.value ?? "—")}</span>
              <span />
            </div>
          ))}
        </article>
        <article className={cardClass("span-2")}>
          <p className="kicker">Posledné kontroly</p>
          {data.recentResults.length === 0 ? <p {...stylex.props(ui.muted)}>Zatiaľ žiadne výsledky.</p> : null}
          {data.recentResults.map((result) => (
            <div className="result-row wide" key={result.id}>
              <span>{formatWhen(result.checkedAt)}</span>
              <StatusPill status={result.success ? "UP" : "DOWN"} />
              <span>{result.latencyMs != null ? `${result.latencyMs} ms` : "—"}</span>
              <span {...stylex.props(ui.muted)}>
                {result.statusCode ?? result.errorCode ?? (result.applied ? "aplikované" : "oneskorené")}
                {result.sslDaysRemaining != null ? ` · SSL ${result.sslDaysRemaining} dní` : ""}
                {result.errorMessage ? ` · ${result.errorMessage}` : ""}
                {result.applied ? "" : " · neaplikované"}
                {` · ${result.checkId}`}
              </span>
            </div>
          ))}
        </article>
        <article className={cardClass("span-2")}>
          <p className="kicker">Incidenty</p>
          {data.incidents.length === 0 ? <p {...stylex.props(ui.muted)}>Žiadne incidenty.</p> : null}
          {data.incidents.map((incident) => (
            <div key={incident.id} style={{ padding: "0.7rem 0", borderTop: "1px solid var(--line)" }}>
              <strong>
                <Link to={`/app/incidents/${incident.id}`}>{incident.cause}</Link>
              </strong>
              <div {...stylex.props(ui.muted)}>
                {incident.status} · {formatWhen(incident.startedAt)}
                {incident.endedAt ? ` → ${formatWhen(incident.endedAt)}` : " · stále otvorený"}
                {incident.durationMs ? ` · ${Math.round(incident.durationMs / 1000)} s` : ""}
              </div>
            </div>
          ))}
        </article>
        <article className={cardClass("span-2")}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
            <p className="kicker">Súvisiace e-maily</p>
            <Link to="/app/emails">Všetky e-maily</Link>
          </div>
          {data.notifications.length === 0 ? <p {...stylex.props(ui.muted)}>K tomuto monitoru zatiaľ nie je e-mail.</p> : null}
          {data.notifications.map((item) => (
            <div key={item.id} style={{ padding: "0.7rem 0", borderTop: "1px solid var(--line)" }}>
              <strong>
                <Link to={`/app/emails/${item.id}`}>
                  {item.type} · {item.status}
                </Link>
              </strong>
              <div {...stylex.props(ui.muted)}>
                {item.attemptCount}/{item.maxAttempts} pokusov · {formatWhen(item.createdAt)}
                {item.deliveries[0]
                  ? ` · ${item.deliveries[0].recipient} ${item.deliveries[0].status}`
                  : " · zatiaľ bez doručenia"}
                {item.lastError ? ` · ${item.lastError}` : ""}
              </div>
            </div>
          ))}
        </article>
      </div>
      {confirmDelete ? (
        <div {...stylex.props(ui.overlay)} role="dialog" aria-modal="true" aria-labelledby="delete-title">
          <div {...stylex.props(ui.card)} style={{ width: "min(420px, 100%)" }}>
            <h2 id="delete-title" {...stylex.props(ui.h2)} style={{ fontSize: "1.4rem" }}>
              Zmazať monitor?
            </h2>
            <p {...stylex.props(ui.muted)}>{data.name} prestane byť kontrolovaný. Túto akciu treba potvrdiť.</p>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <Button tone="ghost" onClick={() => setConfirmDelete(false)}>
                Späť
              </Button>
              <Button
                tone="danger"
                onClick={async () => {
                  try {
                    await gql(DELETE_MONITOR, { id: data.id });
                    notify.success("Monitor zmazaný", data.name);
                    navigate("/app/monitors");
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

export function MonitorFormPage() {
  const { id } = useParams();
  const me = useMe();
  const navigate = useNavigate();
  const client = useQueryClient();
  const existing = useQuery({
    queryKey: ["monitor", id],
    enabled: Boolean(id),
    queryFn: async () => (await gql<{ monitor: MonitorDetail | null }>(MONITOR_QUERY, { id })).monitor,
  });
  const [name, setName] = useState("");
  const [type, setType] = useState<MonitorType>("HTTP");
  const [target, setTarget] = useState("https://");
  const [recipientDraft, setRecipientDraft] = useState("");
  const [recipients, setRecipients] = useState<string[]>(["tina.r@example.net"]);
  const [headers, setHeaders] = useState<HeaderDraft[]>([]);
  const [intervalSeconds, setIntervalSeconds] = useState(60);
  const [timeoutMs, setTimeoutMs] = useState(10000);
  const [httpMethod, setHttpMethod] = useState("GET");
  const [expectedStatus, setExpectedStatus] = useState(200);
  const [searchText, setSearchText] = useState("");
  const [failuresToDown, setFailuresToDown] = useState(3);
  const [successesToUp, setSuccessesToUp] = useState(2);
  const [reminderIntervalSeconds, setReminderIntervalSeconds] = useState<number | "">("");
  const [showOnStatusPage, setShowOnStatusPage] = useState(true);
  const [groupName, setGroupName] = useState("");
  const [tagDraft, setTagDraft] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loaded = existing.data;
    if (!loaded) {
      return;
    }
    setName(loaded.name);
    setType(loaded.type);
    setTarget(loaded.target);
    setRecipients(loaded.recipients.map((item) => item.email));
    setHeaders(
      loaded.headers.map((header) => ({
        name: header.name,
        value: header.value ?? "",
        sensitive: header.sensitive,
      })),
    );
    setIntervalSeconds(loaded.intervalSeconds);
    setTimeoutMs(loaded.timeoutMs);
    setHttpMethod(loaded.httpMethod ?? "GET");
    setExpectedStatus(loaded.expectedStatus ?? 200);
    setSearchText(loaded.searchText ?? "");
    setFailuresToDown(loaded.failuresToDown);
    setSuccessesToUp(loaded.successesToUp);
    setReminderIntervalSeconds(loaded.reminderIntervalSeconds ?? "");
    setShowOnStatusPage(loaded.showOnStatusPage);
    setGroupName(loaded.groupName ?? "");
    setTags(loaded.tags ?? []);
  }, [existing.data]);

  if (me.isLoading) {
    return <LoadingBlock label="Načítavam formulár" variant="detail" />;
  }
  if (me.data?.role !== "ADMIN") {
    return <Navigate to="/app/monitors" replace />;
  }
  if (id && existing.isLoading) {
    return <LoadingBlock label="Načítavam monitor" variant="detail" />;
  }
  if (id && existing.error) {
    return <ErrorState message={existing.error.message} onRetry={() => void existing.refetch()} />;
  }
  if (id && !existing.data) {
    return (
      <NotFoundPage
        embedded
        kicker="Monitor"
        title="Tento monitor tu nie je."
        copy="Tento monitor neexistuje alebo bol zmazaný."
      />
    );
  }

  const payload = {
    name,
    target: type === "HEARTBEAT" ? null : target,
    recipients,
    intervalSeconds,
    timeoutMs,
    httpMethod: type === "HTTP" ? httpMethod : undefined,
    headers: type === "HTTP" ? headers.filter((header) => header.name.trim()) : [],
    expectedStatus: type === "HTTP" ? expectedStatus : null,
    searchText: searchText.trim() ? searchText.trim() : null,
    failuresToDown,
    successesToUp,
    reminderIntervalSeconds: reminderIntervalSeconds === "" ? null : Number(reminderIntervalSeconds),
    showOnStatusPage,
    groupName: groupName.trim() ? groupName.trim() : null,
    tags,
  };

  return (
    <div className="page-pad mx-auto w-full">
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setError(null);
          if (recipients.length === 0) {
            setError("Pridaj aspoň jedného príjemcu.");
            return;
          }
          try {
            if (id) {
              await gql(UPDATE_MONITOR, { id, input: payload });
              notify.success("Monitor uložený", name);
              await client.invalidateQueries();
              navigate(`/app/monitors/${id}`);
            } else {
              const created = await gql<{ createMonitor: { id: string } }>(CREATE_MONITOR, {
                input: { ...payload, type },
              });
              notify.success("Monitor vytvorený", name);
              await client.invalidateQueries();
              navigate(`/app/monitors/${created.createMonitor.id}`);
            }
          } catch (err) {
            const message = errorMessage(err, "Uloženie zlyhalo");
            setError(message);
            notify.error("Uloženie zlyhalo", message);
          }
        }}
      >
        <p className="kicker">
          <Link to="/app/monitors">Monitory</Link>
        </p>
        <h1 {...stylex.props(ui.h2)}>{id ? "Upraviť monitor" : "Nový monitor"}</h1>
        <div className="form-grid grid gap-4" style={{ marginTop: 18 }}>
          <article {...stylex.props(ui.card)}>
            <div {...stylex.props(ui.grid)}>
              <p className="kicker">Základ</p>
              <Field label="Názov">
                <TextInput value={name} onChange={(e) => setName(e.target.value)} required />
              </Field>
              <Field label="Typ">
                <Select value={type} onChange={(e) => setType(e.target.value as MonitorType)} disabled={Boolean(id)}>
                  <option>HTTP</option>
                  <option>TCP</option>
                  <option>PING</option>
                  <option>SSL</option>
                  <option>HEARTBEAT</option>
                </Select>
              </Field>
              {type !== "HEARTBEAT" ? (
                <Field label="Cieľ">
                  <TextInput value={target} onChange={(e) => setTarget(e.target.value)} required />
                </Field>
              ) : (
                <p {...stylex.props(ui.muted)}>Heartbeat dostane unikátnu URL po uložení.</p>
              )}
              <Field label="Skupina">
                <TextInput value={groupName} onChange={(e) => setGroupName(e.target.value)} placeholder="napr. Platby" />
              </Field>
              <Field label="Štítky">
                <div className="chip-row" style={{ marginBottom: 8 }}>
                  {tags.map((item) => (
                    <span className="chip" key={item}>
                      {item}
                      <button type="button" onClick={() => setTags(tags.filter((tag) => tag !== item))}>
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <TextInput
                    value={tagDraft}
                    placeholder="produkcia"
                    onChange={(e) => setTagDraft(e.target.value)}
                  />
                  <Button
                    type="button"
                    tone="ghost"
                    onClick={() => {
                      const next = tagDraft.trim();
                      if (!next || tags.includes(next) || tags.length >= 8) {
                        return;
                      }
                      setTags([...tags, next]);
                      setTagDraft("");
                    }}
                  >
                    Pridať
                  </Button>
                </div>
              </Field>
              {type === "HTTP" ? (
                <>
                  <Field label="HTTP metóda">
                    <Select value={httpMethod} onChange={(e) => setHttpMethod(e.target.value)}>
                      <option>GET</option>
                      <option>HEAD</option>
                      <option>POST</option>
                      <option>PUT</option>
                      <option>PATCH</option>
                      <option>DELETE</option>
                      <option>QUERY</option>
                    </Select>
                  </Field>
                  <Field label="Očakávaný status">
                    <TextInput
                      type="number"
                      value={expectedStatus}
                      onChange={(e) => setExpectedStatus(Number(e.target.value))}
                    />
                  </Field>
                  <Field label="Hľadaný text v odpovedi">
                    <TextInput value={searchText} onChange={(e) => setSearchText(e.target.value)} />
                  </Field>
                </>
              ) : null}
            </div>
          </article>
          <article {...stylex.props(ui.card)}>
            <div {...stylex.props(ui.grid)}>
              <p className="kicker">Prahy a timing</p>
              <Field label="Interval (s)">
                <TextInput
                  type="number"
                  min={30}
                  value={intervalSeconds}
                  onChange={(e) => setIntervalSeconds(Number(e.target.value))}
                />
              </Field>
              <Field label="Timeout (ms)">
                <TextInput
                  type="number"
                  min={1000}
                  value={timeoutMs}
                  onChange={(e) => setTimeoutMs(Number(e.target.value))}
                />
              </Field>
              <Field label="Neúspechy do DOWN">
                <TextInput
                  type="number"
                  min={1}
                  value={failuresToDown}
                  onChange={(e) => setFailuresToDown(Number(e.target.value))}
                />
              </Field>
              <Field label="Úspechy do UP">
                <TextInput
                  type="number"
                  min={1}
                  value={successesToUp}
                  onChange={(e) => setSuccessesToUp(Number(e.target.value))}
                />
              </Field>
              <Field label="Pripomienka (s)">
                <TextInput
                  type="number"
                  min={60}
                  value={reminderIntervalSeconds}
                  onChange={(e) => setReminderIntervalSeconds(e.target.value === "" ? "" : Number(e.target.value))}
                />
              </Field>
              <Checkbox
                label="Zobraziť na verejnej status stránke"
                checked={showOnStatusPage}
                onChange={(event) => setShowOnStatusPage(event.target.checked)}
              />
            </div>
          </article>
          <article className={cardClass("span-2")}>
            <p className="kicker">Príjemcovia</p>
            <div className="chip-row" style={{ margin: "12px 0" }}>
              {recipients.map((email) => (
                <span className="chip" key={email}>
                  {email}
                  <button type="button" onClick={() => setRecipients(recipients.filter((item) => item !== email))}>
                    ×
                  </button>
                </span>
              ))}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <TextInput
                placeholder="alice@example.com"
                value={recipientDraft}
                onChange={(e) => setRecipientDraft(e.target.value)}
              />
              <Button
                type="button"
                tone="ghost"
                onClick={() => {
                  const email = recipientDraft.trim().toLowerCase();
                  if (!email || recipients.includes(email)) {
                    return;
                  }
                  setRecipients([...recipients, email]);
                  setRecipientDraft("");
                }}
              >
                Pridať
              </Button>
            </div>
          </article>
          {type === "HTTP" ? (
            <article className={cardClass("span-2")}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                <p className="kicker">HTTP hlavičky</p>
                <Button
                  type="button"
                  tone="ghost"
                  onClick={() => setHeaders([...headers, { name: "", value: "", sensitive: false }])}
                >
                  <Plus size={16} /> Hlavička
                </Button>
              </div>
              {headers.map((header, index) => (
                <div className="header-row" key={`${header.name}-${index}`} style={{ marginTop: 10 }}>
                  <TextInput
                    placeholder="Názov"
                    value={header.name}
                    onChange={(e) =>
                      setHeaders(headers.map((item, itemIndex) => (itemIndex === index ? { ...item, name: e.target.value } : item)))
                    }
                  />
                  <TextInput
                    placeholder={header.sensitive && id ? "Nechaj prázdne pre zachovanie" : "Hodnota"}
                    value={header.value}
                    onChange={(e) =>
                      setHeaders(headers.map((item, itemIndex) => (itemIndex === index ? { ...item, value: e.target.value } : item)))
                    }
                  />
                  <Checkbox
                    label="citlivá"
                    checked={header.sensitive}
                    onChange={(e) =>
                      setHeaders(
                        headers.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, sensitive: e.target.checked } : item,
                        ),
                      )
                    }
                  />
                  <Button type="button" tone="ghost" onClick={() => setHeaders(headers.filter((_, itemIndex) => itemIndex !== index))}>
                    <Trash2 size={16} />
                  </Button>
                </div>
              ))}
            </article>
          ) : null}
        </div>
        {error ? (
          <div {...stylex.props(ui.error)} role="alert" style={{ marginTop: 14 }}>
            {error}
          </div>
        ) : null}
        <div style={{ marginTop: 16 }}>
          <Button type="submit">Uložiť</Button>
        </div>
      </form>
    </div>
  );
}
