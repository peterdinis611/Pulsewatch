import { useQuery } from "@tanstack/react-query";
import { ShieldCheck } from "pulsoicon-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import * as stylex from "@stylexjs/stylex";
import { gql } from "./api";
import { EmptyState, ErrorState, LoadingBlock } from "./feedback";
import { SSL_CERTIFICATES_QUERY } from "./queries";
import type { SslCertificate } from "./types";
import { StatusPill, ui } from "./ui";
import { UI_REFETCH_MS } from "./poll";

type Band = "all" | "expired" | "critical" | "soon" | "ok";

function bandOf(days: number): Exclude<Band, "all"> {
  if (days < 0) {
    return "expired";
  }
  if (days < 14) {
    return "critical";
  }
  if (days < 30) {
    return "soon";
  }
  return "ok";
}

function daysLabel(days: number): string {
  if (days < 0) {
    return `vypršal pred ${Math.abs(days)} dňami`;
  }
  if (days === 0) {
    return "vyprší dnes";
  }
  if (days === 1) {
    return "1 deň";
  }
  return `${days} dní`;
}

const BANDS: Array<{ id: Band; label: string }> = [
  { id: "all", label: "Všetky" },
  { id: "expired", label: "Vypršané" },
  { id: "critical", label: "Do 14 dní" },
  { id: "soon", label: "Do 30 dní" },
  { id: "ok", label: "V poriadku" },
];

export function SslPage() {
  const query = useQuery({
    queryKey: ["ssl-certificates"],
    queryFn: async () => (await gql<{ sslCertificates: SslCertificate[] }>(SSL_CERTIFICATES_QUERY)).sslCertificates,
    refetchInterval: UI_REFETCH_MS,
  });
  const [band, setBand] = useState<Band>("all");
  const rows = useMemo(() => {
    const list = query.data ?? [];
    return band === "all" ? list : list.filter((item) => bandOf(item.daysRemaining) === band);
  }, [band, query.data]);
  const soonest = query.data?.[0] ?? null;

  if (query.isLoading) {
    return <LoadingBlock label="Načítavam certifikáty" />;
  }
  if (query.error) {
    return <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />;
  }

  return (
    <div className="page-pad mx-auto w-full">
      <div className="catalog-head flex items-end justify-between gap-4">
        <div>
          <p className="kicker">TLS</p>
          <h1 {...stylex.props(ui.h2)}>SSL certifikáty</h1>
          <p {...stylex.props(ui.muted)}>Zoradené podľa dní do expirácie. Najbližší problém je hore.</p>
        </div>
        {soonest ? (
          <article className={`ssl-soonest ssl-${bandOf(soonest.daysRemaining)}`}>
            <ShieldCheck size={18} />
            <span>
              <small>Najbližšia expirácia</small>
              <strong>
                {soonest.monitorName} · {daysLabel(soonest.daysRemaining)}
              </strong>
            </span>
          </article>
        ) : null}
      </div>
      <div className="ssl-bands" role="tablist" aria-label="Filter expirácie">
        {BANDS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={band === item.id}
            className={band === item.id ? "active" : ""}
            onClick={() => setBand(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {rows.length === 0 ? (
        <EmptyState
          title={query.data?.length ? "V tomto pásme nič nie je" : "Žiadne SSL certifikáty"}
          copy={
            query.data?.length
              ? "Skús iný filter. Zoznam berie posledné meranie každého SSL monitora."
              : "Pridaj SSL monitor. Po prvej úspešnej kontrole sa certifikát objaví tu."
          }
        />
      ) : (
        <div className="ssl-list">
          {rows.map((item, index) => (
            <Link
              key={item.monitorId}
              to={`/app/monitors/${item.monitorId}`}
              className={`ssl-row ssl-${bandOf(item.daysRemaining)}`}
              style={{ animationDelay: `${index * 0.05}s` }}
            >
              <div className="ssl-days">
                <strong>{item.daysRemaining}</strong>
                <small>dní</small>
              </div>
              <div>
                <strong>{item.monitorName}</strong>
                <small>
                  {item.target} · platí do {new Date(item.notAfter).toLocaleDateString("sk-SK")}
                </small>
                <small className="ssl-fingerprint">{item.fingerprint}</small>
              </div>
              <StatusPill status={item.status} />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
