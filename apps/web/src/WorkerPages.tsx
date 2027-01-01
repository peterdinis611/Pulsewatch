import { useQuery } from "@tanstack/react-query";
import { Copy, Cpu } from "pulsoicon-react";
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import * as stylex from "@stylexjs/stylex";
import { gql } from "./api";
import { EmptyState, ErrorState, LoadingBlock } from "./feedback";
import { NotFoundPage } from "./ErrorPages";
import { WORKER_QUERY, WORKERS_QUERY } from "./queries";
import { copyText } from "./toast";
import type { WorkerCheck, WorkerNode } from "./types";
import { Button, Select, StatusPill, TextInput, ui } from "./ui";
import { UI_REFETCH_MS } from "./poll";

export function WorkersPage() {
  const [search, setSearch] = useState("");
  const [alive, setAlive] = useState("");
  const workers = useQuery({
    queryKey: ["workers"],
    queryFn: async () => (await gql<{ workers: WorkerNode[] }>(WORKERS_QUERY)).workers,
    refetchInterval: UI_REFETCH_MS,
  });
  const list = useMemo(() => {
    return (workers.data ?? []).filter((worker) => {
      const hay = `${worker.instanceId} ${worker.hostname} ${worker.version}`.toLowerCase();
      if (search.trim() && !hay.includes(search.trim().toLowerCase())) {
        return false;
      }
      if (alive === "live" && !worker.alive) {
        return false;
      }
      if (alive === "stale" && worker.alive) {
        return false;
      }
      return true;
    });
  }, [alive, search, workers.data]);

  if (workers.isLoading) {
    return <LoadingBlock label="Načítavam workery" />;
  }
  if (workers.error) {
    return <ErrorState message={workers.error.message} onRetry={() => void workers.refetch()} />;
  }

  const all = workers.data ?? [];
  const live = all.filter((worker) => worker.alive);
  const capacity = all.reduce((sum, worker) => sum + worker.maxConcurrent, 0);
  const inflight = all.reduce((sum, worker) => sum + worker.inFlight, 0);

  return (
    <div className="page-pad mx-auto w-full">
      <div className="catalog-head flex items-end justify-between gap-4">
        <div>
          <p className="kicker">Kapacita</p>
          <h1 {...stylex.props(ui.h2)}>Workery</h1>
          <p {...stylex.props(ui.muted)}>Viaceré inštancie berú kontroly z fronty, držia lease a hlásia heartbeat.</p>
        </div>
      </div>
      <div className="worker-summary">
        <article>
          <span>Živé</span>
          <strong>
            {live.length}/{all.length}
          </strong>
        </article>
        <article>
          <span>Vo fronte</span>
          <strong>
            {inflight}/{capacity || 0}
          </strong>
        </article>
        <article>
          <span>Voľné sloty</span>
          <strong>{Math.max(0, capacity - inflight)}</strong>
        </article>
      </div>
      <div className="filter-bar cols-2 grid gap-2.5">
        <TextInput placeholder="Hľadať inštanciu alebo hostname" value={search} onChange={(event) => setSearch(event.target.value)} />
        <Select aria-label="Stav workera" value={alive} onChange={(event) => setAlive(event.target.value)}>
          <option value="">Všetky</option>
          <option value="live">Živé</option>
          <option value="stale">Stíchnuté</option>
        </Select>
      </div>
      <div className="card-grid grid gap-4">
        {list.map((worker) => (
          <Link key={worker.id} to={`/app/workers/${worker.id}`} className={`ops-card ${worker.alive ? "tint-mint" : "tint-peach"}`} data-icon-trigger>
            <div className="monitor-card-top">
              <p className="kicker">{worker.hostname}</p>
              <StatusPill status={worker.alive ? "UP" : "DOWN"} />
            </div>
            <h2>{worker.instanceId}</h2>
            <dl className="monitor-meta">
              <div>
                <dt>Záťaž</dt>
                <dd>
                  {worker.inFlight}/{worker.maxConcurrent}
                </dd>
              </div>
              <div>
                <dt>Verzia</dt>
                <dd>{worker.version}</dd>
              </div>
            </dl>
            <p className="monitor-target">Heartbeat {ageLabel(worker.lastHeartbeatAt)}</p>
          </Link>
        ))}
        {all.length === 0 ? (
          <EmptyState
            title="Žiadny worker sa ešte neohlásil"
            copy="Spusti aspoň dve inštancie apps/worker. Každá dostane vlastné WORKER_INSTANCE_ID a port."
          />
        ) : null}
        {all.length > 0 && list.length === 0 ? (
          <EmptyState title="Nič nesedí filtru" copy="Skús iný názov alebo stav." />
        ) : null}
      </div>
    </div>
  );
}

export function WorkerDetailPage() {
  const { id = "" } = useParams();
  const worker = useQuery({
    queryKey: ["worker", id],
    queryFn: async () => (await gql<{ worker: (WorkerNode & { recentResults: WorkerCheck[] }) | null }>(WORKER_QUERY, { id })).worker,
    refetchInterval: UI_REFETCH_MS,
    enabled: id.length > 0,
  });

  if (worker.isLoading) {
    return <LoadingBlock label="Načítavam worker" variant="detail" />;
  }
  if (worker.error) {
    return <ErrorState message={worker.error.message} onRetry={() => void worker.refetch()} />;
  }
  if (!worker.data) {
    return (
      <NotFoundPage
        embedded
        kicker="Worker"
        title="Tento worker tu nie je."
        copy="Táto inštancia už nie je v zozname, alebo má iné ID."
      />
    );
  }

  const item = worker.data;
  return (
    <div className="page-pad mx-auto w-full">
      <p className="kicker">
        <Link to="/app/workers">Workery</Link>
      </p>
      <div className="catalog-head flex items-end justify-between gap-4">
        <div>
          <h1 {...stylex.props(ui.h2)}>{item.instanceId}</h1>
          <p {...stylex.props(ui.muted)}>
            {item.hostname} · verzia {item.version}
          </p>
        </div>
        <StatusPill status={item.alive ? "UP" : "DOWN"} />
      </div>
      <div className="worker-summary">
        <article>
          <span>Záťaž</span>
          <strong>
            {item.inFlight}/{item.maxConcurrent}
          </strong>
        </article>
        <article>
          <span>Heartbeat</span>
          <strong>{ageLabel(item.lastHeartbeatAt)}</strong>
        </article>
        <article>
          <span>Od</span>
          <strong>{item.createdAt ? new Date(item.createdAt).toLocaleString("sk-SK") : "—"}</strong>
        </article>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "8px 0 18px" }}>
        <Button tone="ghost" onClick={() => void copyText(item.instanceId, "ID workera")}>
          <Copy size={16} /> Kopírovať ID
        </Button>
        <Button tone="ghost" onClick={() => void copyText(item.id, "Interné ID")}>
          <Cpu size={16} /> Kopírovať interné ID
        </Button>
      </div>
      <article className="ops-card">
        <p className="kicker">Posledné kontroly</p>
        {(item.recentResults ?? []).length === 0 ? (
          <p {...stylex.props(ui.muted)}>Tento worker ešte neodovzdal žiadny výsledok.</p>
        ) : (
          <div className="worker-results">
            {item.recentResults.map((result) => (
              <Link key={result.id} to={`/app/monitors/${result.monitorId}`} className="active-row">
                <span>
                  <strong>{result.monitorName}</strong>
                  <small>
                    {result.success ? "OK" : result.errorMessage ?? "Zlyhalo"} · {result.latencyMs ?? "—"} ms ·{" "}
                    {new Date(result.checkedAt).toLocaleString("sk-SK")}
                  </small>
                </span>
              </Link>
            ))}
          </div>
        )}
      </article>
    </div>
  );
}

function ageLabel(value: string): string {
  const seconds = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 5) {
    return "práve teraz";
  }
  if (seconds < 60) {
    return `pred ${seconds} s`;
  }
  return new Date(value).toLocaleString("sk-SK");
}
