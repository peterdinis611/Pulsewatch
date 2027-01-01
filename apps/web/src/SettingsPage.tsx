import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LogOut, Moon, PanelLeftClose, PanelLeftOpen, Shield, Sun } from "pulsoicon-react";
import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import * as stylex from "@stylexjs/stylex";
import { getCsrfToken, gql, setCsrfToken } from "./api";
import { EmptyState, ErrorState, LoadingBlock } from "./feedback";
import { profileInitials, profileLabel } from "./Profile";
import {
  CHANGE_PASSWORD,
  LOGOUT_MUTATION,
  ME_QUERY,
  MY_ACTIVITY_QUERY,
  MY_SESSIONS_QUERY,
  REVOKE_OTHER_SESSIONS,
  REVOKE_SESSION,
  UPDATE_ALERT_POLICY,
  UPDATE_PROFILE,
  UPDATE_PUBLIC_PAGE,
  UPDATE_WORKSPACE,
  WORKSPACE_QUERY,
} from "./queries";
import { useTheme } from "./theme";
import { copyText, errorMessage, notify } from "./toast";
import type { AuditLogEntry, SessionInfo, User, Workspace } from "./types";
import { Button, Checkbox, Field, TextArea, TextInput, ui } from "./ui";

function formatWhen(value: string | null | undefined): string {
  if (!value) {
    return "—";
  }
  return new Date(value).toLocaleString("sk-SK", {
    day: "numeric",
    month: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function agentLabel(value: string | null): string {
  if (!value) {
    return "Neznáme zariadenie";
  }
  if (/Edg\//.test(value)) {
    return "Edge";
  }
  if (/Chrome\//.test(value)) {
    return "Chrome";
  }
  if (/Firefox\//.test(value)) {
    return "Firefox";
  }
  if (/Safari\//.test(value)) {
    return "Safari";
  }
  return value.slice(0, 42);
}

export function SettingsPage({ user }: { user: User }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { theme, choose } = useTheme();
  const workspace = useQuery({
    queryKey: ["workspace"],
    queryFn: async () => (await gql<{ workspace: Workspace }>(WORKSPACE_QUERY)).workspace,
  });
  const me = useQuery({
    queryKey: ["me"],
    queryFn: async () => (await gql<{ me: User | null }>(ME_QUERY)).me,
  });
  const sessions = useQuery({
    queryKey: ["sessions"],
    queryFn: async () => (await gql<{ mySessions: SessionInfo[] }>(MY_SESSIONS_QUERY)).mySessions,
  });
  const activity = useQuery({
    queryKey: ["my-activity"],
    queryFn: async () => (await gql<{ myActivity: Array<Pick<AuditLogEntry, "id" | "action" | "summary" | "createdAt">> }>(MY_ACTIVITY_QUERY)).myActivity,
  });
  const [companyName, setCompanyName] = useState("");
  const [companyReady, setCompanyReady] = useState(false);
  const [quietHoursEnabled, setQuietHoursEnabled] = useState(false);
  const [quietHoursStart, setQuietHoursStart] = useState("22:00");
  const [quietHoursEnd, setQuietHoursEnd] = useState("07:00");
  const [publicStatusEnabled, setPublicStatusEnabled] = useState(true);
  const [alertsReady, setAlertsReady] = useState(false);
  const [publicHeadline, setPublicHeadline] = useState("");
  const [publicMessage, setPublicMessage] = useState("");
  const [publicReady, setPublicReady] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const [logoStamp, setLogoStamp] = useState(() => Date.now());
  const [displayName, setDisplayName] = useState("");
  const [nameReady, setNameReady] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [sideCollapsed, setSideCollapsed] = useState(() => window.localStorage.getItem("pw_side") === "collapsed");

  useEffect(() => {
    if (workspace.data && !companyReady) {
      setCompanyName(workspace.data.companyName);
      setCompanyReady(true);
    }
    if (workspace.data && !alertsReady) {
      setQuietHoursEnabled(workspace.data.quietHoursEnabled);
      setQuietHoursStart(workspace.data.quietHoursStart);
      setQuietHoursEnd(workspace.data.quietHoursEnd);
      setPublicStatusEnabled(workspace.data.publicStatusEnabled);
      setAlertsReady(true);
    }
    if (workspace.data && !publicReady) {
      setPublicHeadline(workspace.data.publicHeadline);
      setPublicMessage(workspace.data.publicMessage);
      setPublicReady(true);
    }
  }, [alertsReady, companyReady, publicReady, workspace.data]);

  useEffect(() => {
    if (me.data && !nameReady) {
      setDisplayName(me.data.displayName ?? "");
      setNameReady(true);
    }
  }, [me.data, nameReady]);

  const saveProfile = useMutation({
    mutationFn: async () => gql(UPDATE_PROFILE, { displayName }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["me"] });
      await client.invalidateQueries({ queryKey: ["team"] });
      await client.invalidateQueries({ queryKey: ["my-activity"] });
      notify.success("Meno je uložené");
    },
    onError: (error) => notify.error("Meno sa nepodarilo uložiť", errorMessage(error, "Skús to znova.")),
  });

  const saveCompany = useMutation({
    mutationFn: async () => gql(UPDATE_WORKSPACE, { companyName }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["workspace"] });
      await client.invalidateQueries({ queryKey: ["my-activity"] });
      notify.success("Názov firmy je uložený");
    },
    onError: (error) => notify.error("Firmu sa nepodarilo uložiť", errorMessage(error, "Skús to znova.")),
  });

  const saveAlerts = useMutation({
    mutationFn: async () =>
      gql(UPDATE_ALERT_POLICY, {
        quietHoursEnabled,
        quietHoursStart,
        quietHoursEnd,
        publicStatusEnabled,
      }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["workspace"] });
      await client.invalidateQueries({ queryKey: ["my-activity"] });
      notify.success("Prevádzkové pravidlá sú uložené");
    },
    onError: (error) => notify.error("Pravidlá sa nepodarilo uložiť", errorMessage(error, "Skús to znova.")),
  });

  const savePublicPage = useMutation({
    mutationFn: async () => gql(UPDATE_PUBLIC_PAGE, { headline: publicHeadline, message: publicMessage }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["workspace"] });
      await client.invalidateQueries({ queryKey: ["public-status"] });
      await client.invalidateQueries({ queryKey: ["my-activity"] });
      notify.success("Verejná stránka je uložená");
    },
    onError: (error) => notify.error("Status stránku sa nepodarilo uložiť", errorMessage(error, "Skús to znova.")),
  });

  const savePassword = useMutation({
    mutationFn: async () => gql(CHANGE_PASSWORD, { currentPassword, newPassword }),
    onSuccess: async () => {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      await client.invalidateQueries({ queryKey: ["sessions"] });
      await client.invalidateQueries({ queryKey: ["my-activity"] });
      notify.success("Heslo je zmenené");
    },
    onError: (error) => notify.error("Heslo sa nepodarilo zmeniť", errorMessage(error, "Skús to znova.")),
  });

  const revokeOne = useMutation({
    mutationFn: async (id: string) => gql(REVOKE_SESSION, { id }),
    onSuccess: async (_data, id) => {
      const current = sessions.data?.find((item) => item.id === id)?.current;
      await client.invalidateQueries({ queryKey: ["sessions"] });
      await client.invalidateQueries({ queryKey: ["my-activity"] });
      if (current) {
        setCsrfToken(null);
        await client.clear();
        notify.info("Relácia skončila");
        navigate("/login");
        return;
      }
      notify.success("Relácia je ukončená");
    },
    onError: (error) => notify.error("Reláciu sa nepodarilo ukončiť", errorMessage(error, "Skús to znova.")),
  });

  const revokeOthers = useMutation({
    mutationFn: async () => gql(REVOKE_OTHER_SESSIONS),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["sessions"] });
      await client.invalidateQueries({ queryKey: ["my-activity"] });
      notify.success("Ostatné relácie sú ukončené");
    },
    onError: (error) => notify.error("Relácie sa nepodarilo ukončiť", errorMessage(error, "Skús to znova.")),
  });

  if (workspace.isLoading || me.isLoading || sessions.isLoading || activity.isLoading) {
    return <LoadingBlock label="Načítavam profil" variant="detail" />;
  }
  if (workspace.error || me.error || sessions.error || activity.error) {
    return (
      <ErrorState
        message={(workspace.error ?? me.error ?? sessions.error ?? activity.error)?.message ?? "Chyba"}
        onRetry={() => {
          void workspace.refetch();
          void me.refetch();
          void sessions.refetch();
          void activity.refetch();
        }}
      />
    );
  }

  const profile = me.data ?? user;
  const createdAt = profile.createdAt ?? user.createdAt;
  const others = (sessions.data ?? []).filter((item) => !item.current).length;

  function submitProfile(event: FormEvent) {
    event.preventDefault();
    saveProfile.mutate();
  }

  function submitCompany(event: FormEvent) {
    event.preventDefault();
    saveCompany.mutate();
  }

  function submitPassword(event: FormEvent) {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      notify.error("Heslá sa nezhodujú", "Zopakuj nové heslo ešte raz.");
      return;
    }
    savePassword.mutate();
  }

  function setSidebar(collapsed: boolean) {
    setSideCollapsed(collapsed);
    window.localStorage.setItem("pw_side", collapsed ? "collapsed" : "open");
    window.dispatchEvent(new Event("pw-side"));
  }

  async function uploadLogo(file: File) {
    if (profile.role !== "ADMIN") {
      return;
    }
    setLogoBusy(true);
    try {
      const csrf = getCsrfToken();
      const response = await fetch("/workspace/logo", {
        method: "POST",
        credentials: "include",
        headers: {
          "content-type": file.type || "application/octet-stream",
          ...(csrf ? { "x-csrf-token": csrf } : {}),
        },
        body: file,
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Logo sa nepodarilo nahrať.");
      }
      setLogoStamp(Date.now());
      await client.invalidateQueries({ queryKey: ["workspace"] });
      await client.invalidateQueries({ queryKey: ["public-status"] });
      notify.success("Logo je nahraté");
    } catch (error) {
      notify.error("Logo sa nepodarilo nahrať", errorMessage(error, "Použi PNG, JPEG alebo WebP do 256 kB."));
    } finally {
      setLogoBusy(false);
    }
  }

  async function removeLogo() {
    setLogoBusy(true);
    try {
      const csrf = getCsrfToken();
      const response = await fetch("/workspace/logo", {
        method: "DELETE",
        credentials: "include",
        headers: csrf ? { "x-csrf-token": csrf } : {},
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Logo sa nepodarilo zmazať.");
      }
      setLogoStamp(Date.now());
      await client.invalidateQueries({ queryKey: ["workspace"] });
      await client.invalidateQueries({ queryKey: ["public-status"] });
      notify.success("Logo je zmazané");
    } catch (error) {
      notify.error("Logo sa nepodarilo zmazať", errorMessage(error, "Skús to znova."));
    } finally {
      setLogoBusy(false);
    }
  }

  async function logout() {
    try {
      await gql(LOGOUT_MUTATION);
      setCsrfToken(null);
      await client.clear();
      notify.info("Odhlásené");
      navigate("/login");
    } catch (error) {
      notify.error("Odhlásenie zlyhalo", errorMessage(error, "Skús to znova."));
    }
  }

  return (
    <div className="page-pad settings-page mx-auto w-full">
      <div className="catalog-head flex items-end justify-between gap-4">
        <div>
          <p className="kicker">Profil</p>
          <h1 {...stylex.props(ui.h2)}>Nastavenia</h1>
          <p {...stylex.props(ui.muted)}>Meno, firma, relácie, vzhľad a heslo na jednom mieste.</p>
        </div>
      </div>

      <section className="settings-hero">
        <div className="settings-avatar">{profileInitials(profile)}</div>
        <div>
          <p className="kicker">{profile.role === "ADMIN" ? "Admin" : "Viewer"}</p>
          <h2>{profileLabel(profile)}</h2>
          <p {...stylex.props(ui.muted)}>
            {profile.email}
            {workspace.data?.companyName ? ` · ${workspace.data.companyName}` : ""}
            {createdAt ? ` · účet od ${new Date(createdAt).toLocaleDateString("sk-SK")}` : ""}
          </p>
        </div>
        <dl className="settings-hero-meta">
          <div>
            <dt>Posledné prihlásenie</dt>
            <dd>{formatWhen(profile.lastLoginAt)}</dd>
          </div>
          <div>
            <dt>Aktívne relácie</dt>
            <dd>{sessions.data?.length ?? 0}</dd>
          </div>
        </dl>
      </section>

      <div className="settings-grid">
        <form className="settings-card" onSubmit={submitProfile}>
          <p className="kicker">Identita</p>
          <h2>Meno v tíme</h2>
          <p {...stylex.props(ui.muted)}>Zobrazí sa v menu, tíme a audite namiesto samotného e-mailu.</p>
          <Field label="Zobrazované meno">
            <TextInput
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              minLength={2}
              maxLength={80}
              required
            />
          </Field>
          <Field label="E-mail">
            <TextInput value={profile.email} disabled />
          </Field>
          <Button type="submit" busy={saveProfile.isPending}>
            Uložiť meno
          </Button>
        </form>

        <form className="settings-card" onSubmit={submitCompany}>
          <p className="kicker">Firma</p>
          <h2>Názov tímu</h2>
          <p {...stylex.props(ui.muted)}>
            {profile.role === "ADMIN" ? "Zobrazí sa v dashboarde a v onboardingu." : "Názov firmy mení len admin."}
          </p>
          <Field label="Názov firmy">
            <TextInput
              value={companyName}
              onChange={(event) => setCompanyName(event.target.value)}
              minLength={2}
              maxLength={80}
              disabled={profile.role !== "ADMIN"}
              required
            />
          </Field>
          {profile.role === "ADMIN" ? (
            <Button type="submit" busy={saveCompany.isPending}>
              Uložiť firmu
            </Button>
          ) : null}
        </form>

        <form
          className="settings-card"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            if (profile.role === "ADMIN") {
              saveAlerts.mutate();
            }
          }}
        >
          <p className="kicker">Prevádzka</p>
          <h2>Tichý režim a status</h2>
          <p {...stylex.props(ui.muted)}>
            V tichých hodinách DOWN a pripomienky počkajú do rána. Verejná stránka ukáže len názov a stav.
          </p>
          <Checkbox
            label="Tichý režim"
            checked={quietHoursEnabled}
            disabled={profile.role !== "ADMIN"}
            onChange={(event) => setQuietHoursEnabled(event.target.checked)}
          />
          <Field label="Od">
            <TextInput
              type="time"
              value={quietHoursStart}
              disabled={profile.role !== "ADMIN"}
              onChange={(event) => setQuietHoursStart(event.target.value)}
            />
          </Field>
          <Field label="Do">
            <TextInput
              type="time"
              value={quietHoursEnd}
              disabled={profile.role !== "ADMIN"}
              onChange={(event) => setQuietHoursEnd(event.target.value)}
            />
          </Field>
          <Checkbox
            label="Verejná status stránka"
            checked={publicStatusEnabled}
            disabled={profile.role !== "ADMIN"}
            onChange={(event) => setPublicStatusEnabled(event.target.checked)}
          />
          {publicStatusEnabled ? (
            <div className="status-badge-embed compact">
              <p className="kicker">Badge na firemný web</p>
              <img src="/public/status-badge.svg" alt="Aktuálny verejný stav" width={248} height={28} />
              <pre>{`<a href="${window.location.origin}/status"><img src="${window.location.origin}/public/status-badge.svg" alt="Stav služieb" width="248" height="28"></a>`}</pre>
              <Button
                type="button"
                tone="ghost"
                onClick={() =>
                  void copyText(
                    `<a href="${window.location.origin}/status"><img src="${window.location.origin}/public/status-badge.svg" alt="Stav služieb" width="248" height="28"></a>`,
                    "Kód badge",
                  )
                }
              >
                Kopírovať kód
              </Button>
            </div>
          ) : null}
          {profile.role === "ADMIN" ? (
            <Button type="submit" busy={saveAlerts.isPending}>
              Uložiť pravidlá
            </Button>
          ) : null}
        </form>

        <form
          className="settings-card settings-span"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            if (profile.role === "ADMIN") {
              savePublicPage.mutate();
            }
          }}
        >
          <p className="kicker">Verejná stránka</p>
          <h2>Text a logo</h2>
          <p {...stylex.props(ui.muted)}>
            Keď badge visí na firemnom webe, status stránka môže mať vlastný nadpis, vetu a logo.
          </p>
          <div className="public-brand-edit">
            <div className="public-logo-preview">
              {workspace.data?.hasPublicLogo ? (
                <img src={`/public/logo?v=${logoStamp}`} alt="Logo status stránky" />
              ) : (
                <span>Bez loga</span>
              )}
            </div>
            <div className="public-logo-actions">
              <label className="logo-picker">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={profile.role !== "ADMIN" || logoBusy}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) {
                      void uploadLogo(file);
                    }
                  }}
                />
                <span>{logoBusy ? "Nahrávam…" : "Nahrať logo"}</span>
              </label>
              {workspace.data?.hasPublicLogo && profile.role === "ADMIN" ? (
                <Button type="button" tone="ghost" busy={logoBusy} onClick={() => void removeLogo()}>
                  Zmazať logo
                </Button>
              ) : null}
              <small>PNG, JPEG alebo WebP, najviac 256 kB.</small>
            </div>
          </div>
          <Field label="Nadpis">
            <TextInput
              value={publicHeadline}
              onChange={(event) => setPublicHeadline(event.target.value)}
              maxLength={80}
              disabled={profile.role !== "ADMIN"}
              placeholder="Napríklad Stav služieb Pulsewatch tímu"
            />
          </Field>
          <Field label="Správa pod nadpisom">
            <TextArea
              value={publicMessage}
              onChange={(event) => setPublicMessage(event.target.value)}
              maxLength={400}
              rows={3}
              disabled={profile.role !== "ADMIN"}
              placeholder="Krátka veta pre zákazníkov, keď otvoria verejný stav."
            />
          </Field>
          {profile.role === "ADMIN" ? (
            <Button type="submit" busy={savePublicPage.isPending}>
              Uložiť status stránku
            </Button>
          ) : null}
        </form>

        <section className="settings-card">
          <p className="kicker">Vzhľad</p>
          <h2>Téma a menu</h2>
          <div className="settings-choices">
            <button type="button" className={theme === "light" ? "active" : ""} onClick={() => choose("light")}>
              <Sun size={18} /> Svetlý režim
            </button>
            <button type="button" className={theme === "dark" ? "active" : ""} onClick={() => choose("dark")}>
              <Moon size={18} /> Tmavý režim
            </button>
            <button type="button" className={!sideCollapsed ? "active" : ""} onClick={() => setSidebar(false)}>
              <PanelLeftOpen size={18} /> Otvorené menu
            </button>
            <button type="button" className={sideCollapsed ? "active" : ""} onClick={() => setSidebar(true)}>
              <PanelLeftClose size={18} /> Zbalené menu
            </button>
          </div>
        </section>

        <form className="settings-card" onSubmit={submitPassword}>
          <p className="kicker">Bezpečnosť</p>
          <h2>Zmena hesla</h2>
          <p {...stylex.props(ui.muted)}>Aspoň 10 znakov, písmeno aj číslo. Ostatné relácie sa ukončia.</p>
          <Field label="Súčasné heslo">
            <TextInput
              type="password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              autoComplete="current-password"
              required
            />
          </Field>
          <Field label="Nové heslo">
            <TextInput
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              autoComplete="new-password"
              required
            />
          </Field>
          <Field label="Nové heslo znova">
            <TextInput
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
              required
            />
          </Field>
          <Button type="submit" busy={savePassword.isPending}>
            Zmeniť heslo
          </Button>
        </form>

        <section className="settings-card settings-span">
          <p className="kicker">Relácie</p>
          <h2>Prihlásené zariadenia</h2>
          <p {...stylex.props(ui.muted)}>Každé prihlásenie drží vlastnú cookie reláciu. Cudziu môžeš ukončiť odtiaľto.</p>
          <div className="session-list">
            {(sessions.data ?? []).map((session) => (
              <article key={session.id} className={session.current ? "session-row current" : "session-row"}>
                <div>
                  <strong>{session.current ? "Táto relácia" : agentLabel(session.userAgent)}</strong>
                  <small>
                    {agentLabel(session.userAgent)} · {session.ip ?? "IP neznáma"} · naposledy {formatWhen(session.lastSeenAt ?? session.createdAt)}
                  </small>
                </div>
                <Button
                  tone="ghost"
                  busy={revokeOne.isPending}
                  onClick={() => revokeOne.mutate(session.id)}
                >
                  {session.current ? "Odhlásiť" : "Ukončiť"}
                </Button>
              </article>
            ))}
          </div>
          {others > 0 ? (
            <Button tone="ghost" busy={revokeOthers.isPending} onClick={() => revokeOthers.mutate()}>
              <Shield size={16} /> Ukončiť ostatné relácie
            </Button>
          ) : (
            <p {...stylex.props(ui.muted)}>Okrem tejto relácie nie je otvorená žiadna ďalšia.</p>
          )}
        </section>

        <section className="settings-card">
          <p className="kicker">Aktivita</p>
          <h2>Tvoje posledné zmeny</h2>
          {(activity.data ?? []).length === 0 ? (
            <EmptyState title="Zatiaľ nič" copy="Keď niečo zmeníš, objaví sa to tu aj v audite." />
          ) : (
            <div className="activity-list">
              {(activity.data ?? []).map((item) => (
                <article key={item.id}>
                  <strong>{item.summary}</strong>
                  <small>{formatWhen(item.createdAt)}</small>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="settings-card">
          <p className="kicker">Relácia</p>
          <h2>Odhlásenie</h2>
          <p {...stylex.props(ui.muted)}>Ukončí túto cookie reláciu a vráti ťa na prihlásenie.</p>
          <Button tone="ghost" onClick={() => void logout()}>
            <LogOut size={16} /> Odhlásiť
          </Button>
        </section>
      </div>
    </div>
  );
}
