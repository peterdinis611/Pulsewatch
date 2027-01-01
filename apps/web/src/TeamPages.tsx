import { useDebouncedValue } from "@tanstack/react-pacer";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import * as stylex from "@stylexjs/stylex";
import { gql } from "./api";
import { EmptyState, ErrorState, LoadingBlock, Pager } from "./feedback";
import {
  ADD_TEAM_MEMBER,
  AUDIT_LOGS_QUERY,
  ME_QUERY,
  REMOVE_TEAM_MEMBER,
  TEAM_MEMBERS_QUERY,
  UPDATE_TEAM_MEMBER_ROLE,
} from "./queries";
import { errorMessage, notify } from "./toast";
import type { AuditLogEntry, PageInfo, TeamMember, User, UserRole } from "./types";
import { DataTable, type DataColumn } from "./DataTable";
import { Button, Field, Select, TextInput, ui } from "./ui";
import { UI_REFETCH_MS } from "./poll";

function formatWhen(value: string): string {
  return new Date(value).toLocaleString("sk-SK", {
    day: "numeric",
    month: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const ACTION_LABELS: Record<string, string> = {
  "monitor.create": "Monitor",
  "monitor.update": "Monitor",
  "monitor.pause": "Monitor",
  "monitor.resume": "Monitor",
  "monitor.delete": "Monitor",
  "incident.resolve": "Výpadok",
  "incident.acknowledge": "Výpadok",
  "maintenance.create": "Údržba",
  "maintenance.delete": "Údržba",
  "workspace.alerts": "Firma",
  "incident.delete": "Výpadok",
  "incident.delete_all": "Výpadok",
  "email.test": "E-mail",
  "team.add": "Tím",
  "team.role": "Tím",
  "team.remove": "Tím",
  "auth.login": "Prihlásenie",
  "auth.register": "Registrácia",
  "auth.onboarding": "Onboarding",
  "auth.password": "Heslo",
  "profile.update": "Profil",
  "session.revoke": "Relácia",
  "session.revoke_others": "Relácia",
  "workspace.update": "Firma",
};

export function TeamPage() {
  const client = useQueryClient();
  const me = useQuery({
    queryKey: ["me"],
    queryFn: async () => (await gql<{ me: User | null }>(ME_QUERY)).me,
  });
  const team = useQuery({
    queryKey: ["team"],
    queryFn: async () => (await gql<{ teamMembers: TeamMember[] }>(TEAM_MEMBERS_QUERY)).teamMembers,
  });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("VIEWER");
  const [pendingRemove, setPendingRemove] = useState<string | null>(null);
  const isAdmin = me.data?.role === "ADMIN";

  const add = useMutation({
    mutationFn: () => gql(ADD_TEAM_MEMBER, { email, password, role }),
    onSuccess: async () => {
      notify.success("Člen pridaný", email);
      setEmail("");
      setPassword("");
      setRole("VIEWER");
      await client.invalidateQueries({ queryKey: ["team"] });
      await client.invalidateQueries({ queryKey: ["audit"] });
    },
    onError: (error) => notify.error("Člena sa nepodarilo pridať", errorMessage(error, "Skús to znova.")),
  });

  const changeRole = useMutation({
    mutationFn: (input: { id: string; role: UserRole }) => gql(UPDATE_TEAM_MEMBER_ROLE, input),
    onSuccess: async () => {
      notify.success("Rola zmenená");
      await client.invalidateQueries({ queryKey: ["team"] });
      await client.invalidateQueries({ queryKey: ["audit"] });
      await client.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (error) => notify.error("Rolu sa nepodarilo zmeniť", errorMessage(error, "Skús to znova.")),
  });

  const remove = useMutation({
    mutationFn: (id: string) => gql(REMOVE_TEAM_MEMBER, { id }),
    onSuccess: async () => {
      notify.success("Člen odobraný");
      setPendingRemove(null);
      await client.invalidateQueries({ queryKey: ["team"] });
      await client.invalidateQueries({ queryKey: ["audit"] });
    },
    onError: (error) => notify.error("Člena sa nepodarilo odobrať", errorMessage(error, "Skús to znova.")),
  });

  function onAdd(event: FormEvent) {
    event.preventDefault();
    add.mutate();
  }

  if (team.isLoading && !team.data) {
    return <LoadingBlock label="Načítavam tím" />;
  }
  if (team.error) {
    return <ErrorState message={team.error.message} onRetry={() => void team.refetch()} />;
  }

  const members = team.data ?? [];
  const admins = members.filter((member) => member.role === "ADMIN").length;

  return (
    <div className="page-pad mx-auto w-full">
      <div className="catalog-head flex items-end justify-between gap-4">
        <div>
          <p className="kicker">Tím</p>
          <h1 {...stylex.props(ui.h2)}>Ľudia v tíme</h1>
          <p {...stylex.props(ui.muted)}>
            Admin pridá ďalšieho človeka s vlastným heslom. Viewer vidí zoznam, meniť ho nemôže.
          </p>
        </div>
      </div>
      {isAdmin ? (
        <form className="form-grid grid gap-4" style={{ margin: "18px 0" }} onSubmit={onAdd}>
          <article {...stylex.props(ui.card)} className="span-2">
            <div {...stylex.props(ui.grid)}>
              <p className="kicker">Nový člen</p>
              <div className="team-add">
                <Field label="E-mail">
                  <TextInput
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                    autoComplete="off"
                  />
                </Field>
                <Field label="Heslo">
                  <TextInput
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    minLength={10}
                    autoComplete="new-password"
                  />
                </Field>
                <Field label="Rola">
                  <Select value={role} onChange={(event) => setRole(event.target.value as UserRole)}>
                    <option value="VIEWER">VIEWER</option>
                    <option value="ADMIN">ADMIN</option>
                  </Select>
                </Field>
                <Button type="submit" disabled={add.isPending}>
                  {add.isPending ? "Pridávam…" : "Pridať do tímu"}
                </Button>
              </div>
              <p {...stylex.props(ui.muted)} style={{ margin: 0 }}>
                Heslo musí mať aspoň 10 znakov, písmeno aj číslo. Nový účet je hneď onboardovaný do tejto firmy.
              </p>
            </div>
          </article>
        </form>
      ) : (
        <p {...stylex.props(ui.muted)} style={{ marginTop: 16 }}>
          Pridávať ľudí a meniť role môže len admin.
        </p>
      )}
      <div className="card-grid grid gap-4">
        {members.map((member) => {
          const mine = member.id === me.data?.id;
          return (
            <article
              key={member.id}
              className={`ops-card ${member.role === "ADMIN" ? "tint-peach" : "tint-sky"}`}
              data-icon-trigger
            >
              <div className="monitor-card-top">
                <span className="team-avatar" aria-hidden="true">
                  {(member.displayName ?? member.email).slice(0, 1).toUpperCase()}
                </span>
                <span className={`role-pill ${member.role === "ADMIN" ? "admin" : "viewer"}`}>{member.role}</span>
              </div>
              <h2>{member.displayName?.trim() || member.email}</h2>
              {member.displayName ? <p className="monitor-target">{member.email}</p> : null}
              <p className="monitor-target">{mine ? "Toto si ty" : member.onboardingCompleted ? "Onboarding hotový" : "Čaká na onboarding"}</p>
              <dl className="monitor-meta">
                <div>
                  <dt>Pridaný</dt>
                  <dd>{formatWhen(member.createdAt)}</dd>
                </div>
                <div>
                  <dt>Rola</dt>
                  <dd>{member.role === "ADMIN" ? "Správa tímu" : "Len čítanie"}</dd>
                </div>
              </dl>
              {isAdmin ? (
                <div className="monitor-actions">
                  <Select
                    aria-label={`Rola ${member.email}`}
                    value={member.role}
                    disabled={changeRole.isPending || (member.role === "ADMIN" && admins <= 1)}
                    onChange={(event) =>
                      changeRole.mutate({ id: member.id, role: event.target.value as UserRole })
                    }
                  >
                    <option value="ADMIN">ADMIN</option>
                    <option value="VIEWER">VIEWER</option>
                  </Select>
                  {mine ? null : pendingRemove === member.id ? (
                    <>
                      <Button
                        tone="danger"
                        disabled={remove.isPending}
                        onClick={() => remove.mutate(member.id)}
                      >
                        Potvrdiť odobratie
                      </Button>
                      <Button tone="ghost" onClick={() => setPendingRemove(null)}>
                        Zrušiť
                      </Button>
                    </>
                  ) : (
                    <Button
                      tone="ghost"
                      disabled={member.role === "ADMIN" && admins <= 1}
                      onClick={() => setPendingRemove(member.id)}
                    >
                      Odobrať
                    </Button>
                  )}
                </div>
              ) : null}
            </article>
          );
        })}
      </div>
      {members.length === 0 ? <EmptyState title="Tím je prázdny" copy="Zatiaľ tu nie je žiadny účet." /> : null}
    </div>
  );
}

export function AuditPage() {
  const [search, setSearch] = useState("");
  const [debouncedSearch] = useDebouncedValue(search, { wait: 280 });
  const [action, setAction] = useState("");
  const [entity, setEntity] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => {
    setPage(1);
  }, [debouncedSearch]);
  const query = useQuery({
    queryKey: ["audit", { search: debouncedSearch, action, entity, page }],
    queryFn: async () =>
      (
        await gql<{ auditLogs: { items: AuditLogEntry[]; page: PageInfo } }>(AUDIT_LOGS_QUERY, {
          filter: {
            search: debouncedSearch || undefined,
            action: action || undefined,
            entity: entity || undefined,
          },
          page,
          pageSize: 12,
        })
      ).auditLogs,
    refetchInterval: UI_REFETCH_MS,
  });
  const columns = useMemo<Array<DataColumn<AuditLogEntry>>>(
    () => [
      {
        accessorKey: "createdAt",
        header: "Kedy",
        cell: ({ getValue }) => formatWhen(String(getValue())),
      },
      {
        accessorKey: "actorEmail",
        header: "Kto",
        cell: ({ getValue }) => String(getValue() ?? "Neznámy účet"),
      },
      {
        accessorKey: "action",
        header: "Akcia",
        cell: ({ getValue }) => ACTION_LABELS[String(getValue())] ?? String(getValue()),
      },
      { accessorKey: "summary", header: "Zhrnutie" },
      {
        accessorKey: "actorRole",
        header: "Rola",
        cell: ({ getValue }) => String(getValue() ?? "—"),
      },
    ],
    [],
  );

  return (
    <div className="page-pad mx-auto w-full">
      <div className="catalog-head flex items-end justify-between gap-4">
        <div>
          <p className="kicker">Audit</p>
          <h1 {...stylex.props(ui.h2)}>Kto čo zmenil</h1>
          <p {...stylex.props(ui.muted)}>Čas, človek a akcia pri monitoroch, tíme, prihlásení a testovacích e-mailoch.</p>
        </div>
      </div>
      <div className="filter-bar cols-3 grid gap-2.5">
        <TextInput
          placeholder="Hľadať e-mail, akciu alebo monitor"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
        />
        <Select
          aria-label="Akcia"
          value={action}
          onChange={(event) => {
            setAction(event.target.value);
            setPage(1);
          }}
        >
          <option value="">Akcia</option>
          <option value="monitor.create">Vytvorenie monitora</option>
          <option value="monitor.update">Úprava monitora</option>
          <option value="monitor.pause">Pauza</option>
          <option value="monitor.resume">Obnovenie</option>
          <option value="monitor.delete">Zmazanie</option>
          <option value="team.add">Pridanie člena</option>
          <option value="team.role">Zmena role</option>
          <option value="team.remove">Odobratie člena</option>
          <option value="email.test">Testovací e-mail</option>
          <option value="auth.login">Prihlásenie</option>
        </Select>
        <Select
          aria-label="Oblasť"
          value={entity}
          onChange={(event) => {
            setEntity(event.target.value);
            setPage(1);
          }}
        >
          <option value="">Oblasť</option>
          <option value="monitor">Monitor</option>
          <option value="user">Účet</option>
          <option value="workspace">Firma</option>
        </Select>
      </div>
      {query.isLoading && !query.data ? <LoadingBlock label="Načítavam audit" /> : null}
      {query.error ? <ErrorState message={query.error.message} onRetry={() => void query.refetch()} /> : null}
      {query.data && query.data.items.length > 0 ? (
        <DataTable data={query.data.items} columns={columns} empty="Žiadne záznamy" />
      ) : null}
      {query.data?.items.length === 0 ? <EmptyState title="Žiadne záznamy" copy="Pri tomto filtri zatiaľ nič nie je." /> : null}
      {query.data ? (
        <Pager page={query.data.page.page} pageCount={query.data.page.pageCount} total={query.data.page.total} onPage={setPage} />
      ) : null}
    </div>
  );
}
