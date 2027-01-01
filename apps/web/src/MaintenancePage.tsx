import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import * as stylex from "@stylexjs/stylex";
import { gql } from "./api";
import { EmptyState, ErrorState, LoadingBlock } from "./feedback";
import {
  CREATE_MAINTENANCE,
  DELETE_MAINTENANCE,
  MAINTENANCE_QUERY,
  ME_QUERY,
  MONITORS_QUERY,
} from "./queries";
import { errorMessage, notify } from "./toast";
import type { Monitor, User } from "./types";
import { Button, Field, Select, TextInput, ui } from "./ui";
import { UI_REFETCH_MS } from "./poll";

interface WindowRow {
  id: string;
  monitorId: string | null;
  monitorName: string | null;
  title: string;
  startsAt: string;
  endsAt: string;
  active: boolean;
}

function localValue(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function MaintenancePage() {
  const client = useQueryClient();
  const me = useQuery({
    queryKey: ["me"],
    queryFn: async () => (await gql<{ me: User | null }>(ME_QUERY)).me,
  });
  const windows = useQuery({
    queryKey: ["maintenance"],
    queryFn: async () => (await gql<{ maintenanceWindows: WindowRow[] }>(MAINTENANCE_QUERY)).maintenanceWindows,
    refetchInterval: UI_REFETCH_MS,
  });
  const monitors = useQuery({
    queryKey: ["monitors", {}],
    queryFn: async () => (await gql<{ monitors: Monitor[] }>(MONITORS_QUERY, { filter: {} })).monitors,
  });
  const [title, setTitle] = useState("Plánovaná údržba");
  const [monitorId, setMonitorId] = useState("");
  const now = new Date();
  const later = new Date(now.getTime() + 2 * 60 * 60 * 1000);
  const [startsAt, setStartsAt] = useState(localValue(now));
  const [endsAt, setEndsAt] = useState(localValue(later));
  const admin = me.data?.role === "ADMIN";

  const create = useMutation({
    mutationFn: async () =>
      gql(CREATE_MAINTENANCE, {
        title,
        startsAt: new Date(startsAt).toISOString(),
        endsAt: new Date(endsAt).toISOString(),
        monitorId: monitorId || null,
      }),
    onSuccess: async () => {
      notify.success("Údržba je naplánovaná", "Počas okna sa neotvorí incident ani nepošle mail.");
      await client.invalidateQueries({ queryKey: ["maintenance"] });
    },
    onError: (error) => notify.error("Údržbu sa nepodarilo uložiť", errorMessage(error, "Skús to znova.")),
  });

  if (windows.isLoading) {
    return <LoadingBlock label="Načítavam údržbu" />;
  }
  if (windows.error) {
    return <ErrorState message={windows.error.message} onRetry={() => void windows.refetch()} />;
  }

  return (
    <div className="page-pad mx-auto w-full">
      <div className="catalog-head flex items-end justify-between gap-4">
        <div>
          <p className="kicker">Prevádzka</p>
          <h1 {...stylex.props(ui.h2)}>Údržbové okná</h1>
          <p {...stylex.props(ui.muted)}>
            Počas naplánovaného okna kontroly bežia ďalej. Incident sa neotvorí a tím nedostane mail.
          </p>
        </div>
      </div>
      {admin ? (
        <form
          className="settings-card maint-form"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            create.mutate();
          }}
        >
          <Field label="Názov">
            <TextInput value={title} onChange={(event) => setTitle(event.target.value)} minLength={2} maxLength={80} required />
          </Field>
          <Field label="Monitor">
            <Select value={monitorId} onChange={(event) => setMonitorId(event.target.value)} aria-label="Monitor">
              <option value="">Všetky monitory</option>
              {(monitors.data ?? []).map((monitor) => (
                <option key={monitor.id} value={monitor.id}>
                  {monitor.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Začiatok">
            <TextInput type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} required />
          </Field>
          <Field label="Koniec">
            <TextInput type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} required />
          </Field>
          <Button type="submit" busy={create.isPending}>
            Naplánovať okno
          </Button>
        </form>
      ) : null}
      <div className="maint-list">
        {(windows.data ?? []).map((row) => (
          <article key={row.id} className={row.active ? "maint-row active" : "maint-row"}>
            <div>
              <p className="kicker">{row.active ? "Práve beží" : "Naplánované"}</p>
              <h2>{row.title}</h2>
              <p {...stylex.props(ui.muted)}>
                {row.monitorName ?? "Všetky monitory"} · {new Date(row.startsAt).toLocaleString("sk-SK")} –{" "}
                {new Date(row.endsAt).toLocaleString("sk-SK")}
              </p>
            </div>
            {admin ? (
              <Button
                tone="ghost"
                onClick={async () => {
                  try {
                    await gql(DELETE_MAINTENANCE, { id: row.id });
                    notify.success("Údržba zrušená", row.title);
                    await client.invalidateQueries({ queryKey: ["maintenance"] });
                  } catch (error) {
                    notify.error("Zrušenie zlyhalo", errorMessage(error, "Skús to znova."));
                  }
                }}
              >
                Zrušiť
              </Button>
            ) : null}
          </article>
        ))}
        {(windows.data ?? []).length === 0 ? (
          <EmptyState title="Žiadne okná" copy="Keď naplánuješ údržbu, plánovaný výpadok neotvorí incident." />
        ) : null}
      </div>
    </div>
  );
}
