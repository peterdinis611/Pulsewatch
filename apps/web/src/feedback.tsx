import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { Button, ui } from "./ui";

export function MissPulse({ compact = false }: { compact?: boolean }) {
  const reduce = useReducedMotion();
  return (
    <div className={`miss-pulse${compact ? " miss-pulse-compact" : ""}`} aria-hidden="true">
      <span className="miss-pulse-ring" />
      <span className="miss-pulse-ring miss-pulse-ring-late" />
      <motion.span
        className="miss-pulse-core"
        animate={reduce ? { scale: 1 } : { scale: [1, 1.08, 1] }}
        transition={reduce ? { duration: 0 } : { duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
      />
      <span className="miss-pulse-slash" />
    </div>
  );
}

export function Spinner({
  label = "Načítavam",
  size = "md",
}: {
  label?: string;
  size?: "sm" | "md" | "lg";
}) {
  return (
    <span className={`pw-spinner pw-spinner-${size}`} role="status" aria-live="polite">
      <span className="pw-spinner-ring" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  );
}

export function Skeleton({ height = 120 }: { height?: number }) {
  return <div className="skeleton" style={{ height }} aria-hidden="true" />;
}

export function LoadingBlock({
  label = "Načítavam…",
  variant = "cards",
}: {
  label?: string;
  variant?: "cards" | "detail" | "page";
}) {
  return (
    <div className={`page-pad load-block load-${variant}`} role="status" aria-live="polite">
      <div className="load-head">
        <Spinner label={label} />
        <div>
          <p className="kicker">Čakám na dáta</p>
          <strong>{label}</strong>
        </div>
      </div>
      {variant === "detail" ? (
        <div className="load-detail">
          <Skeleton height={88} />
          <Skeleton height={220} />
          <div className="card-grid grid gap-4">
            <Skeleton height={160} />
            <Skeleton height={160} />
          </div>
        </div>
      ) : (
        <div className="card-grid grid gap-4">
          <Skeleton height={180} />
          <Skeleton height={180} />
          <Skeleton height={180} />
        </div>
      )}
    </div>
  );
}

export function RouteFallback({ label = "Načítavam stránku" }: { label?: string }) {
  return (
    <div className="route-fallback" role="status" aria-live="polite">
      <Spinner label={label} size="lg" />
      <p className="kicker">Pulsewatch</p>
      <strong>{label}</strong>
    </div>
  );
}

function stateCardProps(extra: string) {
  const card = stylex.props(ui.card);
  return {
    className: [card.className, extra].filter(Boolean).join(" "),
    ...(card.style ? { style: card.style } : {}),
  };
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="page-pad mx-auto w-full">
      <article {...stateCardProps("state-card state-error")} role="alert">
        <p className="kicker">Chyba</p>
        <h1 {...stylex.props(ui.h2)} style={{ marginTop: 8 }}>
          Dáta sa nepodarilo načítať
        </h1>
        <p {...stylex.props(ui.muted)}>{message}</p>
        {onRetry ? (
          <Button tone="ghost" onClick={onRetry}>
            Skúsiť znova
          </Button>
        ) : null}
      </article>
    </div>
  );
}

export function EmptyState({
  title,
  copy,
  action,
}: {
  title: string;
  copy: string;
  action?: ReactNode;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.article
      {...stateCardProps("state-card state-empty")}
      initial={reduce ? { opacity: 1 } : { opacity: 0, y: 16, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", bounce: 0, duration: 0.46 }}
    >
      <MissPulse />
      <p className="kicker">Nenašlo sa</p>
      <h2 {...stylex.props(ui.h2)} style={{ fontSize: "1.3rem", marginTop: 8 }}>
        {title}
      </h2>
      <p {...stylex.props(ui.muted)}>{copy}</p>
      {action}
    </motion.article>
  );
}

export function Pager({
  page,
  pageCount,
  total,
  onPage,
}: {
  page: number;
  pageCount: number;
  total: number;
  onPage: (page: number) => void;
}) {
  return (
    <div className="pager">
      <span>
        {total} záznamov · strana {page} / {pageCount}
      </span>
      <div style={{ display: "flex", gap: 8 }}>
        <Button tone="ghost" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Predošlá
        </Button>
        <Button tone="ghost" disabled={page >= pageCount} onClick={() => onPage(page + 1)}>
          Ďalšia
        </Button>
      </div>
    </div>
  );
}

export function QueryGate({
  loading,
  error,
  retry,
  children,
}: {
  loading: boolean;
  error: Error | null;
  retry?: () => void;
  children: ReactNode;
}) {
  if (loading) {
    return <LoadingBlock />;
  }
  if (error) {
    return retry ? <ErrorState message={error.message} onRetry={retry} /> : <ErrorState message={error.message} />;
  }
  return children;
}
