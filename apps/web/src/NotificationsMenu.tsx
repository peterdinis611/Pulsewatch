import { useQuery } from "@tanstack/react-query";
import { Bell } from "pulsoicon-react";
import { useEffect, useId, useRef } from "react";
import { Link } from "react-router-dom";
import { gql } from "./api";
import { MissPulse, Spinner } from "./feedback";
import { NOTIFICATIONS_QUERY } from "./queries";
import type { NotificationItem, PageInfo } from "./types";
import { StatusPill } from "./ui";
import { UI_REFETCH_MS } from "./poll";

const TYPE_LABEL: Record<NotificationItem["type"], string> = {
  DOWN: "Výpadok",
  RECOVERY: "Obnova",
  REMINDER: "Pripomienka",
  SSL_EXPIRING: "SSL",
  TEST: "Test",
};

export function NotificationsMenu({
  open,
  onOpenChange,
  attention,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  attention: number;
}) {
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const query = useQuery({
    queryKey: ["notifications", { dropdown: true }],
    queryFn: async () =>
      (
        await gql<{ notifications: { items: NotificationItem[]; page: PageInfo } }>(NOTIFICATIONS_QUERY, {
          filter: {},
          page: 1,
          pageSize: 8,
        })
      ).notifications,
    refetchInterval: UI_REFETCH_MS,
  });

  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointer = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (rootRef.current?.contains(target)) {
        return;
      }
      if (target instanceof Element && target.closest(".side-inbox")) {
        return;
      }
      onOpenChange(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onOpenChange(false);
      }
    };
    window.addEventListener("mousedown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onOpenChange]);

  const items = query.data?.items ?? [];

  return (
    <div className="notify-wrap" ref={rootRef}>
      <button
        type="button"
        className={`notify-bell${open ? " open" : ""}`}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label="Notifikácie"
        title="Notifikácie"
        onClick={() => onOpenChange(!open)}
      >
        <Bell size={18} />
        {attention > 0 ? <i>{attention > 9 ? "9+" : attention}</i> : null}
      </button>
      {open ? (
        <div className="notify-panel" id={panelId} role="dialog" aria-label="Notifikácie">
          <header className="notify-head">
            <div>
              <p className="kicker">Inbox</p>
              <strong>Notifikácie</strong>
            </div>
            <Link to="/app/emails" onClick={() => onOpenChange(false)}>
              Všetky e-maily
            </Link>
          </header>
          {query.isLoading ? (
            <div className="notify-loading">
              <Spinner size="sm" label="Načítavam notifikácie" />
              <span>Načítavam frontu</span>
            </div>
          ) : null}
          {query.isError ? <p className="notify-error">Frontu sa nepodarilo načítať.</p> : null}
          {!query.isLoading && !query.isError && items.length === 0 ? (
            <div className="notify-empty">
              <MissPulse compact />
              <p>Zatiaľ žiadne e-maily.</p>
            </div>
          ) : null}
          <ul className="notify-list">
            {items.map((item) => (
              <li key={item.id}>
                <Link
                  to={`/app/emails/${item.id}`}
                  className={`notify-item status-${item.status.toLowerCase()}`}
                  onClick={() => onOpenChange(false)}
                >
                  <span className="notify-item-top">
                    <strong>{TYPE_LABEL[item.type]}</strong>
                    <StatusPill status={item.status} />
                  </span>
                  <span className="notify-item-name">{item.monitorName ?? "Bez monitora"}</span>
                  <small>
                    {new Date(item.createdAt).toLocaleString("sk-SK", {
                      day: "numeric",
                      month: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                    {item.lastError ? ` · ${item.lastError}` : ""}
                  </small>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
