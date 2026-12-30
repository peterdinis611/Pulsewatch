import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import * as stylex from "@stylexjs/stylex";
import { gql } from "./api";
import { EmptyState, ErrorState, LoadingBlock } from "./feedback";
import { PUBLIC_STATUS_QUERY } from "./queries";
import { StatusPill, ui } from "./ui";
import type { MonitorStatus } from "./types";

interface PublicStatus {
  companyName: string;
  updatedAt: string;
  overall: MonitorStatus;
  monitors: Array<{
    name: string;
    status: MonitorStatus;
    lastCheckedAt: string | null;
    maintenance: boolean;
  }>;
}

const OVERALL: Record<MonitorStatus, string> = {
  UP: "Všetky služby bežia",
  DOWN: "Niektorá služba nebeží",
  PAUSED: "Sledovanie je pozastavené",
  UNKNOWN: "Stav sa ešte overuje",
};

export function PublicStatusPage() {
  const query = useQuery({
    queryKey: ["public-status"],
    queryFn: async () => (await gql<{ publicStatus: PublicStatus | null }>(PUBLIC_STATUS_QUERY)).publicStatus,
    refetchInterval: 15_000,
  });

  return (
    <div className="public-board">
      <header className="public-board-head">
        <Link to="/" className="brand-lockup">
          <span className="brand-mark">P</span>
          <span>
            <strong>Pulsewatch</strong>
            <span>Verejný stav</span>
          </span>
        </Link>
        <Link to="/login">Prihlásenie tímu</Link>
      </header>
      {query.isLoading ? <LoadingBlock label="Načítavam stav služieb" /> : null}
      {query.error ? <ErrorState message={query.error.message} onRetry={() => void query.refetch()} /> : null}
      {query.data === null ? (
        <EmptyState title="Status stránka je vypnutá" copy="Tím ju zapol alebo vypol v nastaveniach. Verejne ostáva skrytá." />
      ) : null}
      {query.data ? (
        <>
          <section className={`public-hero public-${query.data.overall.toLowerCase()}`}>
            <p className="kicker">{query.data.companyName}</p>
            <h1 {...stylex.props(ui.h1)}>{OVERALL[query.data.overall]}</h1>
            <p {...stylex.props(ui.muted)}>
              Obnovené {new Date(query.data.updatedAt).toLocaleString("sk-SK")} · bez prihlásenia, len názov a stav
            </p>
          </section>
          <div className="public-grid">
            {query.data.monitors.map((monitor) => (
              <article key={monitor.name} className="public-row">
                <div>
                  <strong>{monitor.name}</strong>
                  <small>
                    {monitor.maintenance
                      ? "Údržba"
                      : monitor.lastCheckedAt
                        ? `Posledná kontrola ${new Date(monitor.lastCheckedAt).toLocaleString("sk-SK")}`
                        : "Ešte bez kontroly"}
                  </small>
                </div>
                <StatusPill status={monitor.maintenance ? "PAUSED" : monitor.status} />
              </article>
            ))}
          </div>
          {query.data.monitors.length === 0 ? (
            <EmptyState title="Žiadne verejné služby" copy="Na status stránke zatiaľ nie je žiadny monitor." />
          ) : null}
        </>
      ) : null}
    </div>
  );
}
