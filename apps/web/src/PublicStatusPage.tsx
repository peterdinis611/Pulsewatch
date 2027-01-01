import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import * as stylex from "@stylexjs/stylex";
import { gql } from "./api";
import { EmptyState, ErrorState, LoadingBlock } from "./feedback";
import { PUBLIC_STATUS_QUERY } from "./queries";
import { copyText } from "./toast";
import { Button, StatusPill, ui } from "./ui";
import type { MonitorStatus } from "./types";
import { UI_REFETCH_MS } from "./poll";

interface PublicStatus {
  companyName: string;
  headline: string;
  message: string;
  logoUrl: string | null;
  updatedAt: string;
  overall: MonitorStatus;
  monitors: Array<{
    name: string;
    status: MonitorStatus;
    lastCheckedAt: string | null;
    maintenance: boolean;
  }>;
}

function badgeSnippet(): string {
  const origin = window.location.origin;
  return `<a href="${origin}/status"><img src="${origin}/public/status-badge.svg" alt="Stav služieb" width="248" height="28"></a>`;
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
    refetchInterval: UI_REFETCH_MS,
  });

  return (
    <div className="public-board">
      <header className="public-board-head">
        <Link to="/" className="brand-lockup">
          {query.data?.logoUrl ? (
            <img className="public-logo" src={query.data.logoUrl} alt="" />
          ) : (
            <span className="brand-mark">P</span>
          )}
          <span>
            <strong>{query.data?.companyName || "Pulsewatch"}</strong>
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
            <h1 {...stylex.props(ui.h1)}>{query.data.headline || OVERALL[query.data.overall]}</h1>
            <p {...stylex.props(ui.muted)}>
              {query.data.message ||
                `Obnovené ${new Date(query.data.updatedAt).toLocaleString("sk-SK")} · bez prihlásenia, len názov a stav`}
            </p>
            {query.data.headline ? (
              <p className="public-overall-line">{OVERALL[query.data.overall]}</p>
            ) : null}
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
          <section className="status-badge-embed">
            <p className="kicker">Badge pre firemný web</p>
            <h2>Vložiteľný stav služieb</h2>
            <p>
              Obrázok sa obnoví pri každom načítaní. Na firemný web stačí vložiť tento kód, bez prihlásenia a bez iframe.
            </p>
            <img src="/public/status-badge.svg" alt="Aktuálny verejný stav" width={248} height={28} />
            <pre>{badgeSnippet()}</pre>
            <Button tone="ghost" onClick={() => void copyText(badgeSnippet(), "Kód badge")}>
              Kopírovať kód
            </Button>
          </section>
        </>
      ) : null}
    </div>
  );
}
