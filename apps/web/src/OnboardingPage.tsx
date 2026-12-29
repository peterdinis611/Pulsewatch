import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import * as stylex from "@stylexjs/stylex";
import { gql, setCsrfToken } from "./api";
import { ErrorState, LoadingBlock } from "./feedback";
import { COMPLETE_ONBOARDING, CREATE_MONITOR, ME_QUERY, MONITORS_QUERY, WORKSPACE_QUERY } from "./queries";
import { ThemeToggle } from "./theme";
import { errorMessage, notify } from "./toast";
import type { Monitor, MonitorType, User, Workspace } from "./types";
import { Button, Field, Select, StatusPill, TextInput, ui } from "./ui";

export function OnboardingPage() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const me = useQuery({
    queryKey: ["me"],
    queryFn: async () => (await gql<{ me: User | null }>(ME_QUERY)).me,
  });
  const workspace = useQuery({
    queryKey: ["workspace"],
    enabled: Boolean(me.data),
    queryFn: async () => (await gql<{ workspace: Workspace }>(WORKSPACE_QUERY)).workspace,
  });
  const monitors = useQuery({
    queryKey: ["monitors", {}],
    enabled: Boolean(me.data),
    queryFn: async () => (await gql<{ monitors: Monitor[] }>(MONITORS_QUERY, { filter: {} })).monitors,
  });
  const [step, setStep] = useState(1);
  const [companyName, setCompanyName] = useState("");
  const [companyReady, setCompanyReady] = useState(false);
  const [name, setName] = useState("");
  const [type, setType] = useState<MonitorType>("HTTP");
  const [target, setTarget] = useState("https://");
  const [error, setError] = useState<string | null>(null);
  const list = monitors.data ?? [];
  const recipient = me.data?.email ?? "";

  useEffect(() => {
    if (!companyReady && workspace.data) {
      setCompanyName(workspace.data.companyName);
      setCompanyReady(true);
    }
  }, [companyReady, workspace.data]);

  const createMonitor = useMutation({
    mutationFn: () =>
      gql(CREATE_MONITOR, {
        input: {
          name,
          type,
          target: type === "HEARTBEAT" ? null : target,
          recipients: [recipient],
        },
      }),
    onSuccess: async () => {
      notify.success("Monitor pridaný", name);
      setName("");
      setTarget(type === "HTTP" || type === "SSL" ? "https://" : "");
      await client.invalidateQueries({ queryKey: ["monitors"] });
    },
    onError: (err: Error) => {
      const message = errorMessage(err, "Monitor sa nepodarilo pridať.");
      setError(message);
      notify.error("Monitor sa nepodarilo pridať", message);
    },
  });

  const finish = useMutation({
    mutationFn: () => gql<{ completeOnboarding: User }>(COMPLETE_ONBOARDING, { companyName }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["me"] });
      await client.invalidateQueries({ queryKey: ["workspace"] });
      notify.success("Onboarding hotový", companyName);
      navigate("/app");
    },
    onError: (err: Error) => {
      const message = errorMessage(err, "Onboarding sa nepodarilo dokončiť.");
      setError(message);
      notify.error("Onboarding zlyhal", message);
    },
  });

  if (me.isLoading || (me.data && (workspace.isLoading || monitors.isLoading))) {
    return <LoadingBlock label="Pripravujem onboarding" />;
  }
  if (me.error) {
    return <ErrorState message={me.error.message} onRetry={() => void me.refetch()} />;
  }
  if (!me.data) {
    return <Navigate to="/login" replace />;
  }
  if (me.data.onboardingCompleted) {
    return <Navigate to="/app" replace />;
  }
  if (workspace.error || monitors.error) {
    return (
      <ErrorState
        message={(workspace.error ?? monitors.error)?.message ?? "Chyba"}
        onRetry={() => {
          void workspace.refetch();
          void monitors.refetch();
        }}
      />
    );
  }

  const savedCompany = companyName.trim();

  return (
    <div className="landing-frame min-h-screen">
      <div className="landing-wrap onboarding-wrap mx-auto w-full">
        <header className="app-nav" style={{ paddingInline: 0, background: "transparent" }}>
          <div className="brand-lockup">
            <span className="brand-mark">P</span>
            <span>
              <strong>Pulsewatch</strong>
              <span>Onboarding nového účtu</span>
            </span>
          </div>
          <div className="header-actions">
            <ThemeToggle />
          </div>
        </header>
        <p className="kicker">Krok {step} z 3</p>
        <h1 {...stylex.props(ui.h2)} style={{ marginTop: 8 }}>
          {step === 1 ? "Ako sa volá firma?" : step === 2 ? "Ktoré služby budete strážiť?" : "Môžeme otvoriť dashboard"}
        </h1>
        <ol className="onboarding-steps">
          <li className={step === 1 ? "active" : step > 1 ? "done" : ""}>Firma</li>
          <li className={step === 2 ? "active" : step > 2 ? "done" : ""}>Monitory</li>
          <li className={step === 3 ? "active" : ""}>Hotovo</li>
        </ol>
        {error ? (
          <div {...stylex.props(ui.error)} role="alert" style={{ marginTop: 12 }}>
            {error}
          </div>
        ) : null}
        {step === 1 ? (
          <form
            {...stylex.props(ui.card, ui.grid)}
            style={{ marginTop: 18 }}
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              setError(null);
              if (savedCompany.length < 2) {
                setError("Zadaj názov firmy, aspoň 2 znaky.");
                return;
              }
              setStep(2);
            }}
          >
            <p {...stylex.props(ui.muted)}>Názov uvidí celý tím v prehľade. Dá sa neskôr zmeniť len cez ďalší onboarding nového admina.</p>
            <Field label="Názov firmy">
              <TextInput
                value={companyName}
                onChange={(event) => setCompanyName(event.target.value)}
                required
                minLength={2}
                maxLength={80}
                placeholder="Napríklad Severka Studio"
              />
            </Field>
            <Button type="submit">Pokračovať na monitory</Button>
          </form>
        ) : null}
        {step === 2 ? (
          <div className="onboarding-grid">
            <article {...stylex.props(ui.card)}>
              <p className="kicker">Už v tíme</p>
              {list.length === 0 ? <p {...stylex.props(ui.muted)}>Zatiaľ tu nie je žiadny monitor. Pridaj aspoň jeden.</p> : null}
              {list.map((monitor) => (
                <div key={monitor.id} className="onboarding-monitor">
                  <span>
                    <strong>{monitor.name}</strong>
                    <div {...stylex.props(ui.muted)}>
                      {monitor.type} · {monitor.target || "heartbeat"}
                    </div>
                  </span>
                  <StatusPill status={monitor.status} />
                </div>
              ))}
            </article>
            {me.data.role === "ADMIN" ? (
              <form
                {...stylex.props(ui.card, ui.grid)}
                onSubmit={(event: FormEvent) => {
                  event.preventDefault();
                  setError(null);
                  createMonitor.mutate();
                }}
              >
                <p className="kicker">Nový monitor</p>
                <Field label="Názov">
                  <TextInput value={name} onChange={(event) => setName(event.target.value)} required />
                </Field>
                <Field label="Typ">
                  <Select value={type} onChange={(event) => setType(event.target.value as MonitorType)}>
                    <option>HTTP</option>
                    <option>TCP</option>
                    <option>PING</option>
                    <option>SSL</option>
                    <option>HEARTBEAT</option>
                  </Select>
                </Field>
                {type !== "HEARTBEAT" ? (
                  <Field label="Cieľ">
                    <TextInput value={target} onChange={(event) => setTarget(event.target.value)} required />
                  </Field>
                ) : (
                  <p {...stylex.props(ui.muted)}>Heartbeat dostane unikátnu URL po vytvorení.</p>
                )}
                <p {...stylex.props(ui.muted)} style={{ margin: 0 }}>
                  E-maily pôjdu na {recipient}.
                </p>
                <Button type="submit" disabled={createMonitor.isPending}>
                  {createMonitor.isPending ? "Pridávam…" : "Pridať monitor"}
                </Button>
              </form>
            ) : (
              <article {...stylex.props(ui.card)}>
                <p {...stylex.props(ui.muted)}>Viewer monitory nepridáva. Ak už v tíme nejaké sú, môžeš pokračovať.</p>
              </article>
            )}
            <div className="onboarding-nav">
              <Button tone="ghost" type="button" onClick={() => setStep(1)}>
                Späť
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setError(null);
                  if (list.length === 0) {
                    setError("Pridaj aspoň jeden monitor.");
                    return;
                  }
                  setStep(3);
                }}
              >
                Pokračovať
              </Button>
            </div>
          </div>
        ) : null}
        {step === 3 ? (
          <article {...stylex.props(ui.card)} style={{ marginTop: 18 }}>
            <p className="kicker">Súhrn</p>
            <dl className="detail-dl">
              <dt>Firma</dt>
              <dd>{savedCompany}</dd>
              <dt>Účet</dt>
              <dd>{me.data.email}</dd>
              <dt>Monitory</dt>
              <dd>{list.length}</dd>
            </dl>
            <div className="onboarding-nav">
              <Button tone="ghost" type="button" onClick={() => setStep(2)}>
                Späť
              </Button>
              <Button type="button" disabled={finish.isPending} onClick={() => finish.mutate()}>
                {finish.isPending ? "Ukladám…" : "Otvoriť dashboard"}
              </Button>
            </div>
          </article>
        ) : null}
        <button
          type="button"
          className="onboarding-logout"
          onClick={async () => {
            await gql("mutation Logout { logout }");
            setCsrfToken(null);
            await client.clear();
            navigate("/login");
          }}
        >
          Odhlásiť sa
        </button>
      </div>
    </div>
  );
}
