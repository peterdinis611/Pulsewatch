import { useQuery } from "@tanstack/react-query";
import { useHotkeys } from "@tanstack/react-hotkeys";
import { useDebouncedValue } from "@tanstack/react-pacer";
import { useEffect, useMemo, useRef, useState } from "react";
import { gql } from "./api";
import { MissPulse } from "./feedback";
import { INCIDENTS_QUERY, NOTIFICATIONS_QUERY } from "./queries";
import { fuzzySearch } from "./search";
import { useTheme } from "./theme";
import type { IncidentRecord, Monitor, NotificationItem, PageInfo } from "./types";

type CommandItem = {
  id: string;
  group: string;
  label: string;
  hint: string;
  keywords: string;
  run: () => void;
};

export function CommandPalette({
  monitors,
  onClose,
  onGo,
  onLogout,
  onOpenInbox,
  onToggleSidebar,
}: {
  monitors: Monitor[];
  onClose: () => void;
  onGo: (to: string) => void;
  onLogout: () => void;
  onOpenInbox: () => void;
  onToggleSidebar: () => void;
}) {
  const { theme, toggle } = useTheme();
  const [query, setQuery] = useState("");
  const [debouncedQuery] = useDebouncedValue(query, { wait: 180 });
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const incidents = useQuery({
    queryKey: ["incidents", { command: true }],
    queryFn: async () =>
      (
        await gql<{ incidents: { items: IncidentRecord[]; page: PageInfo } }>(INCIDENTS_QUERY, {
          filter: {},
          page: 1,
          pageSize: 8,
        })
      ).incidents.items,
  });
  const emails = useQuery({
    queryKey: ["notifications", { command: true }],
    queryFn: async () =>
      (
        await gql<{ notifications: { items: NotificationItem[]; page: PageInfo } }>(NOTIFICATIONS_QUERY, {
          filter: {},
          page: 1,
          pageSize: 8,
        })
      ).notifications.items,
  });

  const catalog = useMemo<CommandItem[]>(() => {
    const pages: CommandItem[] = [
      { id: "page-overview", group: "Navigácia", label: "Prehľad", hint: "1", keywords: "dashboard pulse mapa overview", run: () => onGo("/app") },
      { id: "page-monitors", group: "Navigácia", label: "Monitory", hint: "2", keywords: "katalóg zoznam http ssl", run: () => onGo("/app/monitors") },
      { id: "page-new", group: "Navigácia", label: "Nový monitor", hint: "CRUD", keywords: "pridať vytvoriť", run: () => onGo("/app/monitors/new") },
      { id: "page-incidents", group: "Navigácia", label: "Výpadky", hint: "3", keywords: "incidenty downtime", run: () => onGo("/app/incidents") },
      { id: "page-maintenance", group: "Navigácia", label: "Údržba", hint: "0", keywords: "okno plánovaný výpadok", run: () => onGo("/app/maintenance") },
      { id: "page-ssl", group: "Navigácia", label: "SSL certifikáty", hint: "TLS", keywords: "certifikát expiracia tls https", run: () => onGo("/app/ssl") },
      { id: "page-status", group: "Navigácia", label: "Verejný stav", hint: "Stav", keywords: "status page verejná", run: () => onGo("/status") },
      { id: "page-emails", group: "Navigácia", label: "E-maily", hint: "4", keywords: "notifikácie inbox", run: () => onGo("/app/emails") },
      { id: "page-workers", group: "Navigácia", label: "Workery", hint: "5", keywords: "checker heartbeat", run: () => onGo("/app/workers") },
      { id: "page-docs", group: "Navigácia", label: "Dokumentácia", hint: "6", keywords: "docs návod", run: () => onGo("/docs") },
      { id: "page-team", group: "Navigácia", label: "Tím", hint: "7", keywords: "ľudia členovia role", run: () => onGo("/app/team") },
      { id: "page-audit", group: "Navigácia", label: "Audit", hint: "8", keywords: "log zmeny kto kedy", run: () => onGo("/app/audit") },
      { id: "page-settings", group: "Navigácia", label: "Nastavenia", hint: "9", keywords: "profil heslo firma téma", run: () => onGo("/app/settings") },
    ];
    const actions: CommandItem[] = [
      {
        id: "action-theme",
        group: "Akcie",
        label: theme === "dark" ? "Prepnúť na svetlý režim" : "Prepnúť na tmavý režim",
        hint: "Téma",
        keywords: "dark light theme vzhľad",
        run: () => {
          toggle();
          onClose();
        },
      },
      {
        id: "action-inbox",
        group: "Akcie",
        label: "Otvoriť notifikácie",
        hint: "Inbox",
        keywords: "zvonček e-maily fronta",
        run: () => {
          onOpenInbox();
          onClose();
        },
      },
      {
        id: "action-side",
        group: "Akcie",
        label: "Prepnúť ľavé menu",
        hint: "[",
        keywords: "sidebar collapse menu",
        run: () => {
          onToggleSidebar();
          onClose();
        },
      },
      {
        id: "action-logout",
        group: "Akcie",
        label: "Odhlásiť",
        hint: "Relácia",
        keywords: "logout odísť účet",
        run: () => {
          onLogout();
          onClose();
        },
      },
    ];
    const monitorItems = monitors.map((monitor) => ({
      id: `monitor-${monitor.id}`,
      group: "Monitory",
      label: monitor.name,
      hint: monitor.status,
      keywords: `${monitor.type} ${monitor.target} ${monitor.status}`,
      run: () => onGo(`/app/monitors/${monitor.id}`),
    }));
    const incidentItems = (incidents.data ?? []).map((incident) => ({
      id: `incident-${incident.id}`,
      group: "Výpadky",
      label: incident.monitorName,
      hint: incident.status,
      keywords: `${incident.cause} ${incident.status}`,
      run: () => onGo(`/app/incidents/${incident.id}`),
    }));
    const emailItems = (emails.data ?? []).map((item) => ({
      id: `email-${item.id}`,
      group: "E-maily",
      label: item.monitorName ?? "Bez monitora",
      hint: item.status,
      keywords: `${item.type} ${item.status} ${item.lastError ?? ""}`,
      run: () => onGo(`/app/emails/${item.id}`),
    }));
    return [...pages, ...actions, ...monitorItems, ...incidentItems, ...emailItems];
  }, [emails.data, incidents.data, monitors, onClose, onGo, onLogout, onOpenInbox, onToggleSidebar, theme, toggle]);

  const items = useMemo(() => {
    if (!debouncedQuery.trim()) {
      return catalog.slice(0, 16);
    }
    return fuzzySearch(catalog, debouncedQuery, ["label", "hint", "keywords", "group"], 16);
  }, [catalog, debouncedQuery]);

  useEffect(() => {
    setActive(0);
  }, [debouncedQuery, items.length]);

  useEffect(() => {
    const node = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    node?.scrollIntoView({ block: "nearest" });
  }, [active]);

  useHotkeys(
    [
      {
        hotkey: "ArrowDown",
        callback: () => setActive((index) => (items.length === 0 ? 0 : (index + 1) % items.length)),
        options: { ignoreInputs: false },
      },
      {
        hotkey: "ArrowUp",
        callback: () => setActive((index) => (items.length === 0 ? 0 : (index - 1 + items.length) % items.length)),
        options: { ignoreInputs: false },
      },
      {
        hotkey: "Enter",
        callback: () => items[active]?.run(),
        options: { ignoreInputs: false },
      },
      {
        hotkey: "Escape",
        callback: onClose,
        options: { ignoreInputs: false },
      },
    ],
    { preventDefault: true },
  );

  const groups = items.reduce<Array<{ name: string; rows: Array<{ item: CommandItem; index: number }> }>>((acc, item, index) => {
    const last = acc[acc.length - 1];
    if (!last || last.name !== item.group) {
      acc.push({ name: item.group, rows: [{ item, index }] });
      return acc;
    }
    last.rows.push({ item, index });
    return acc;
  }, []);

  return (
    <div className="command-overlay" role="presentation" onClick={onClose}>
      <div
        className="command-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Príkazy"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="command-search">
          <input
            className="w-full appearance-none"
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Kam ísť, čo otvoriť alebo ktorú akciu spustiť"
            aria-label="Hľadať príkaz"
            aria-controls="command-results"
            aria-activedescendant={items[active] ? `command-${items[active].id}` : undefined}
          />
        </div>
        <div className="command-list" id="command-results" ref={listRef} role="listbox">
          {items.length === 0 ? (
            <p className="miss-inline">
              <MissPulse compact />
              Nič sa nenašlo.
            </p>
          ) : null}
          {groups.map((group) => (
            <section key={group.name} className="command-group">
              <p>{group.name}</p>
              {group.rows.map(({ item, index }) => (
                <button
                  key={item.id}
                  id={`command-${item.id}`}
                  type="button"
                  role="option"
                  data-index={index}
                  aria-selected={index === active}
                  className={index === active ? "active" : undefined}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => item.run()}
                >
                  <span>{item.label}</span>
                  <small>{item.hint}</small>
                </button>
              ))}
            </section>
          ))}
        </div>
        <footer className="command-foot">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd>
            pohyb
          </span>
          <span>
            <kbd>Enter</kbd>
            otvoriť
          </span>
          <span>
            <kbd>Esc</kbd>
            zavrieť
          </span>
        </footer>
      </div>
    </div>
  );
}
