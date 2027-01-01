import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, useReducedMotion } from "motion/react";
import {
  Activity,
  AlertTriangle,
  Bell,
  BookOpen,
  Clock3,
  Command,
  Cpu,
  Fingerprint,
  Globe,
  LayoutDashboard,
  Lock,
  LogOut,
  Mail,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Radio,
  ScrollText,
  Search,
  Send,
  Server,
  Settings,
  Shield,
  ShieldCheck,
  Timer,
  Users,
  Wifi,
  X,
} from "pulsoicon-react";
import { useHotkeys } from "@tanstack/react-hotkeys";
import { useDebouncedValue, useThrottledCallback } from "@tanstack/react-pacer";
import { lazy, Suspense, useEffect, useMemo, useState, type ComponentType, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import * as stylex from "@stylexjs/stylex";
import { gql, setCsrfToken } from "./api";
import { isChunkLoadError, reloadForStaleChunk } from "./chunk-reload";
import { fuzzySearch } from "./search";
import { subscribeLiveUpdates, type LiveEvent } from "./live";
import { errorMessage, notify } from "./toast";
import { NotFoundPage, ServerErrorPage } from "./ErrorPages";
import { Sheet } from "./Sheet";
import { ErrorState, LoadingBlock, MissPulse, RouteFallback, Spinner } from "./feedback";
import { ProfileChip, profileInitials } from "./Profile";
import { NotificationsMenu } from "./NotificationsMenu";
import { CommandPalette } from "./CommandPalette";
import {
  LOGIN_MUTATION,
  LOGOUT_MUTATION,
  ME_QUERY,
  INCIDENTS_QUERY,
  MONITORS_QUERY,
  NOTIFICATIONS_QUERY,
  OVERVIEW_QUERY,
  REGISTER_MUTATION,
  REGISTRATION_QUERY,
  SLA_REPORT_QUERY,
  WORKERS_QUERY,
  WORKSPACE_QUERY,
} from "./queries";
import type { IncidentRecord, Monitor, NotificationItem, OverviewStats, PageInfo, SlaReport, User, WorkerNode, Workspace } from "./types";
import { ThemeToggle } from "./theme";
import { Button, Field, StatusPill, TextInput, ui } from "./ui";
import { UI_REFETCH_MS } from "./poll";

function lazyPage<Props extends object>(loader: () => Promise<{ default: ComponentType<Props> }>) {
  return lazy(async () => {
    try {
      return await loader();
    } catch (error) {
      if (isChunkLoadError(error) && reloadForStaleChunk()) {
        return new Promise<{ default: ComponentType<Props> }>(() => undefined);
      }
      throw error;
    }
  });
}

const DocsApp = lazyPage(async () => ({ default: (await import("./DocsApp")).DocsApp }));
const OnboardingPage = lazyPage(async () => ({ default: (await import("./OnboardingPage")).OnboardingPage }));
const MonitorsPage = lazyPage(async () => ({ default: (await import("./MonitorPages")).MonitorsPage }));
const MonitorFormPage = lazyPage(async () => ({ default: (await import("./MonitorPages")).MonitorFormPage }));
const MonitorDetailPage = lazyPage(async () => ({ default: (await import("./MonitorPages")).MonitorDetailPage }));
const IncidentsPage = lazyPage(async () => ({ default: (await import("./StatusPages")).IncidentsPage }));
const IncidentDetailPage = lazyPage(async () => ({ default: (await import("./StatusPages")).IncidentDetailPage }));
const EmailsPage = lazyPage(async () => ({ default: (await import("./StatusPages")).EmailsPage }));
const EmailDetailPage = lazyPage(async () => ({ default: (await import("./StatusPages")).EmailDetailPage }));
const TeamPage = lazyPage(async () => ({ default: (await import("./TeamPages")).TeamPage }));
const AuditPage = lazyPage(async () => ({ default: (await import("./TeamPages")).AuditPage }));
const SettingsPage = lazyPage(async () => ({ default: (await import("./SettingsPage")).SettingsPage }));
const MaintenancePage = lazyPage(async () => ({ default: (await import("./MaintenancePage")).MaintenancePage }));
const PublicStatusPage = lazyPage(async () => ({ default: (await import("./PublicStatusPage")).PublicStatusPage }));
const SslPage = lazyPage(async () => ({ default: (await import("./SslPage")).SslPage }));
const WorkersPage = lazyPage(async () => ({ default: (await import("./WorkerPages")).WorkersPage }));
const WorkerDetailPage = lazyPage(async () => ({ default: (await import("./WorkerPages")).WorkerDetailPage }));

function Fade({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 14 }}
      animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0 }}
      transition={{ type: "spring", bounce: 0, duration: 0.42, delay }}
    >
      {children}
    </motion.div>
  );
}

function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: async () => (await gql<{ me: User | null }>(ME_QUERY)).me,
  });
}

function useLiveInvalidation(enabled: boolean) {
  const client = useQueryClient();
  const refresh = useThrottledCallback(() => {
    void client.invalidateQueries();
  }, { wait: 900 });
  useEffect(() => {
    if (!enabled) {
      return;
    }
    return subscribeLiveUpdates((event: LiveEvent) => {
      refresh();
      if (event.kind === "status" && (event.status === "DOWN" || event.status === "UP")) {
        notify[event.status === "DOWN" ? "error" : "success"](
          event.status === "DOWN" ? "Monitor spadol" : "Monitor je znova hore",
        );
      }
      if (event.kind === "incident") {
        notify[event.status === "OPEN" ? "warning" : "success"](
          event.status === "OPEN" ? "Nový výpadok" : "Výpadok uzavretý",
          event.cause,
        );
      }
    });
  }, [client, enabled, refresh]);
}

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

export function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/onboarding" element={<OnboardingPage />} />
      <Route path="/docs" element={<DocsApp />} />
      <Route path="/docs/*" element={<DocsApp />} />
      <Route path="/status" element={<PublicStatusPage />} />
      <Route path="/500" element={<ServerErrorPage />} />
      <Route path="/app" element={<RequireAuth />}>
        <Route index element={<OverviewPage />} />
        <Route path="monitors" element={<MonitorsPage />} />
        <Route path="monitors/new" element={<MonitorFormPage />} />
        <Route path="monitors/:id" element={<MonitorDetailPage />} />
        <Route path="monitors/:id/edit" element={<MonitorFormPage />} />
        <Route path="workers" element={<WorkersPage />} />
        <Route path="workers/:id" element={<WorkerDetailPage />} />
        <Route path="incidents" element={<IncidentsPage />} />
        <Route path="incidents/:id" element={<IncidentDetailPage />} />
        <Route path="maintenance" element={<MaintenancePage />} />
        <Route path="ssl" element={<SslPage />} />
        <Route path="emails" element={<EmailsPage />} />
        <Route path="emails/:id" element={<EmailDetailPage />} />
        <Route path="team" element={<TeamPage />} />
        <Route path="audit" element={<AuditPage />} />
        <Route path="settings" element={<SettingsRoute />} />
        <Route path="*" element={<NotFoundPage embedded />} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

function BrandLockup({ to, subtitle }: { to: string; subtitle: string }) {
  return (
    <Link to={to} className="brand-lockup">
      <span className="brand-mark">P</span>
      <span>
        <strong>Pulsewatch</strong>
        <span>{subtitle}</span>
      </span>
    </Link>
  );
}

const LANDING_SECTIONS = [
  { id: "typy", label: "Kontroly", hint: "HTTP, TCP, ping, SSL" },
  { id: "tok", label: "Priebeh", hint: "Od merania po e-mail" },
  { id: "stavy", label: "Stavy", hint: "Hore, dole, pauza" },
  { id: "emaily", label: "E-maily", hint: "Výpadok, obnova, test" },
  { id: "faq", label: "Otázky", hint: "Časté odpovede" },
] as const;

function scrollToLandingSection(id: string, reduceMotion: boolean) {
  const target = document.getElementById(id);
  if (!target) {
    return;
  }
  target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  history.replaceState(null, "", `#${id}`);
}

function LandingPage() {
  const [landingOpen, setLandingOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<string>("");
  const reduceMotion = useReducedMotion() ?? false;

  useEffect(() => {
    const media = window.matchMedia("(min-width: 1181px)");
    const sync = () => {
      if (media.matches) {
        setLandingOpen(false);
      }
    };
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const ids = LANDING_SECTIONS.map((item) => item.id);
    const nodes = ids
      .map((id) => document.getElementById(id))
      .filter((node): node is HTMLElement => node !== null);
    if (nodes.length === 0) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible?.target.id) {
          setActiveSection(visible.target.id);
        }
      },
      { rootMargin: "-28% 0px -58% 0px", threshold: [0.15, 0.35, 0.6] },
    );
    for (const node of nodes) {
      observer.observe(node);
    }
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const id = window.location.hash.replace("#", "");
    if (!id) {
      return;
    }
    const frame = window.requestAnimationFrame(() => scrollToLandingSection(id, reduceMotion));
    return () => window.cancelAnimationFrame(frame);
  }, [reduceMotion]);

  function goToSection(id: string) {
    setLandingOpen(false);
    window.requestAnimationFrame(() => scrollToLandingSection(id, reduceMotion));
  }

  return (
    <div className="landing-frame min-h-screen">
      <a className="skip-link" href="#obsah">
        Preskočiť na obsah
      </a>
      <div className="landing-wrap mx-auto w-full">
        <header className="app-nav landing-head">
          <BrandLockup to="/" subtitle="Jeden tím · živé stavy" />
          <nav className="landing-nav landing-nav-desktop" aria-label="Landing">
            <div className="landing-nav-group">
              {LANDING_SECTIONS.map((item) => (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  aria-current={activeSection === item.id ? "location" : undefined}
                  onClick={(event) => {
                    event.preventDefault();
                    goToSection(item.id);
                  }}
                >
                  {item.label}
                </a>
              ))}
            </div>
            <div className="landing-nav-extra">
              <Link to="/status">Stav služieb</Link>
              <Link to="/docs">Dokumentácia</Link>
            </div>
          </nav>
          <div className="header-actions">
            <ThemeToggle />
            <Link to="/register" className="landing-cta">
              <Button tone="ghost">Nový účet</Button>
            </Link>
            <Link to="/login" className="landing-cta">
              <Button tone="dark">Prihlásiť sa</Button>
            </Link>
            <button
              type="button"
              className="landing-menu"
              aria-expanded={landingOpen}
              aria-controls="landing-sheet"
              aria-label={landingOpen ? "Zavrieť menu" : "Otvoriť menu"}
              onClick={() => setLandingOpen((open) => !open)}
            >
              {landingOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </header>
        <Sheet open={landingOpen} onOpenChange={setLandingOpen} title="Kam ísť" id="landing-sheet" className="landing-sheet">
          <nav className="landing-sheet-nav" aria-label="Mobilné menu">
            <p className="sheet-kicker">Na stránke</p>
            <div className="landing-sheet-grid">
              {LANDING_SECTIONS.map((item, index) => (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  aria-current={activeSection === item.id ? "location" : undefined}
                  onClick={(event) => {
                    event.preventDefault();
                    goToSection(item.id);
                  }}
                >
                  <span className="landing-sheet-index">{String(index + 1).padStart(2, "0")}</span>
                  <strong>{item.label}</strong>
                  <small>{item.hint}</small>
                </a>
              ))}
            </div>
            <p className="sheet-kicker">Ďalej</p>
            <div className="landing-sheet-extra">
              <Link to="/status" onClick={() => setLandingOpen(false)}>
                <Globe size={18} />
                <span>
                  <strong>Stav služieb</strong>
                  <small>Verejná stránka bez prihlásenia</small>
                </span>
              </Link>
              <Link to="/docs" onClick={() => setLandingOpen(false)}>
                <BookOpen size={18} />
                <span>
                  <strong>Dokumentácia</strong>
                  <small>Návody, heartbeat, SMTP</small>
                </span>
              </Link>
            </div>
          </nav>
          <div className="sheet-actions landing-sheet-cta">
            <Link to="/login" onClick={() => setLandingOpen(false)}>
              <Button>Prihlásiť sa</Button>
            </Link>
            <Link to="/register" onClick={() => setLandingOpen(false)}>
              <Button tone="ghost">Nový účet</Button>
            </Link>
          </div>
        </Sheet>
        <Fade>
          <div className="landing-hero" id="obsah">
            <p className="kicker">Dostupnosť pre jeden tím</p>
            <h1 {...stylex.props(ui.h1)} style={{ margin: "16px auto 0", maxWidth: 760 }}>
              Keď služba spadne, tím to vie hneď.
            </h1>
            <p {...stylex.props(ui.muted)} style={{ maxWidth: 560, margin: "18px auto 0", fontSize: "1.12rem" }}>
              Sleduj stavy, výpadky aj e-maily na jednom mieste. HTTP, TCP, ping, SSL a heartbeat v jednom dashboarde.
            </p>
            <div style={{ display: "flex", gap: 12, marginTop: 28, justifyContent: "center", flexWrap: "wrap" }}>
              <Link to="/register">
                <Button>Založiť účet</Button>
              </Link>
              <Link to="/login">
                <Button tone="ghost">Otvoriť dashboard</Button>
              </Link>
              <a
                href="#tok"
                onClick={(event) => {
                  event.preventDefault();
                  goToSection("tok");
                }}
              >
                <Button tone="ghost">Ako to funguje</Button>
              </a>
            </div>
            <div className="float-row">
              <div className="float-card" style={{ transform: "rotate(-6deg)" }}>
                <p className="kicker">Odozva</p>
                <div className="metric">84ms</div>
              </div>
              <div className="float-card">
                <p className="kicker">Dostupnosť</p>
                <div className="metric">99.9%</div>
              </div>
              <div className="float-card" style={{ transform: "rotate(5deg)" }}>
                <p className="kicker">E-maily</p>
                <div className="metric">SENT</div>
              </div>
            </div>
          </div>
        </Fade>
        <div className="landing-ticker" aria-hidden="true">
          <div className="landing-ticker-track">
            {[
              "API health · UP · 84 ms",
              "TLS certifikát · 18 dní",
              "DOWN mail · SENT",
              "SQLite TCP · timeout",
              "Worker · heartbeat OK",
              "SSL · 14 dní pred koncom",
              "Heartbeat · POST /heartbeat",
              "API health · UP · 84 ms",
              "TLS certifikát · 18 dní",
              "DOWN mail · SENT",
              "SQLite TCP · timeout",
              "Worker · heartbeat OK",
              "SSL · 14 dní pred koncom",
              "Heartbeat · POST /heartbeat",
            ].map((item, index) => (
              <span key={`${item}-${index}`}>{item}</span>
            ))}
          </div>
        </div>
        <div
          id="ako"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 16,
            marginTop: 18,
          }}
        >
          {(
            [
              { Icon: Activity, title: "Stavy", copy: "UP, DOWN, PAUSED a UNKNOWN. Filter, stránky a konkrétny detail monitora.", tint: "tint-mint" },
              { Icon: Bell, title: "E-maily", copy: "Vidíš, či správa odišla, kedy, komu a s akou chybou.", tint: "tint-peach" },
              { Icon: Shield, title: "Jeden tím", copy: "Admin spravuje monitory. Viewer číta stavy, incidenty a doručenia.", tint: "tint-lavender" },
            ] as const
          ).map(({ Icon, title, copy, tint }, index) => (
            <Fade key={title} delay={0.05 * (index + 1)}>
              <article className={`landing-feature ${tint}`} data-icon-trigger>
                <span className="landing-icon">
                  <Icon size={20} />
                </span>
                <h2>{title}</h2>
                <p>{copy}</p>
              </article>
            </Fade>
          ))}
        </div>
        <section className="landing-section" id="typy">
          <p className="kicker">Typy kontrol</p>
          <h2 {...stylex.props(ui.h2)} style={{ marginTop: 8 }}>
            Päť spôsobov, ako overiť cieľ
          </h2>
          <div className="landing-types" style={{ marginTop: 18 }}>
            {(
              [
                { title: "HTTP", copy: "Metóda, status, hlavičky a hľadaný text v odpovedi.", Icon: Globe, tone: "sky" },
                { title: "TCP", copy: "Otvorenie portu a čas spojenia.", Icon: Server, tone: "cyan" },
                { title: "PING", copy: "Dostupnosť hostiteľa bez aplikačnej vrstvy.", Icon: Wifi, tone: "mint" },
                { title: "SSL", copy: "Platnosť certifikátu a dni do expirácie.", Icon: ShieldCheck, tone: "lemon" },
                { title: "HEARTBEAT", copy: "Služba sa sama ozve na unikátnu URL.", Icon: Radio, tone: "lilac" },
              ] as const
            ).map(({ title, copy, Icon, tone }) => (
              <article key={title} className={`type-card ${tone}`} data-icon-trigger>
                <span className="landing-icon">
                  <Icon size={18} />
                </span>
                <strong>{title}</strong>
                <p>{copy}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="landing-section" id="tok">
          <p className="kicker">Ako beží kontrola</p>
          <h2 {...stylex.props(ui.h2)} style={{ marginTop: 8 }}>
            Od merania po e-mail
          </h2>
          <ol className="flow-rail">
            {(
              [
                { step: "01", title: "Plán", copy: "Monitor má interval, timeout a prahy DOWN/UP.", Icon: Timer },
                { step: "02", title: "Kontrola", copy: "Worker zmeria cieľ a zapíše výsledok aj odozvu.", Icon: Activity },
                { step: "03", title: "Stav", copy: "Po opakovaných chybách vznikne výpadok, po úspechoch obnova.", Icon: AlertTriangle },
                { step: "04", title: "E-mail", copy: "Outbox uloží správu, pokusy, príjemcu a čas odoslania.", Icon: Send },
              ] as const
            ).map(({ step, title, copy, Icon }) => (
              <li key={step} data-icon-trigger>
                <span className="flow-step">{step}</span>
                <Icon size={18} />
                <h3>{title}</h3>
                <p>{copy}</p>
              </li>
            ))}
          </ol>
        </section>
        <section className="landing-section" id="stavy">
          <p className="kicker">Stavy monitora</p>
          <h2 {...stylex.props(ui.h2)} style={{ marginTop: 8 }}>
            Štyri farby, ktoré tím číta bez vysvetľovania
          </h2>
          <div className="landing-status" style={{ marginTop: 18 }}>
            {[
              ["UP", "Cieľ odpovedá v limite. Posledná kontrola je úspešná."],
              ["DOWN", "Opakované zlyhania. Otvorí sa incident a ide e-mail DOWN."],
              ["PAUSED", "Admin zastavil kontroly. Stav ostáva viditeľný, meranie stojí."],
              ["UNKNOWN", "Ešte nebola kontrola, alebo worker prestal posielať výsledky."],
            ].map(([status, copy]) => (
              <article key={status} className={`status-card ${(status ?? "").toLowerCase()}`}>
                <span className="status-dot" />
                <StatusPill status={status as "UP" | "DOWN" | "PAUSED" | "UNKNOWN"} />
                <p>{copy}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="landing-section">
          <div className="landing-split">
            <article className="ssl-panel" data-icon-trigger>
              <div>
                <span className="landing-icon">
                  <ShieldCheck size={20} />
                </span>
                <p className="kicker">SSL</p>
                <h2>Certifikát hlási 14 dní vopred</h2>
                <p>
                  SSL monitor uloží odtlačok, dátum platnosti a zostávajúce dni. Pred expiráciou ide e-mail SSL_EXPIRING,
                  nie až keď HTTPS spadne.
                </p>
                <div className="chip-row">
                  <span className="chip">
                    <Fingerprint size={14} /> SHA256 odtlačok
                  </span>
                  <span className="chip">Platí do 15. 1.</span>
                </div>
              </div>
              <div className="ssl-meter" aria-hidden="true">
                <strong>18</strong>
                <span>dní ostáva</span>
              </div>
            </article>
            <article className="beat-panel" data-icon-trigger>
              <span className="beat-pulse" />
              <span className="landing-icon">
                <Radio size={20} />
              </span>
              <p className="kicker">Heartbeat</p>
              <h2>Služba sa ozve sama</h2>
              <p>
                Heartbeat monitor dostane unikátnu URL. Cron, job alebo interná služba pošle POST. Ak sa v intervale
                neozve, Pulsewatch to berie ako výpadok.
              </p>
              <pre>POST /heartbeat/hb_live_8f2c…</pre>
            </article>
          </div>
        </section>
        <section className="landing-section" id="emaily">
          <p className="kicker">Čo je v dashboarde</p>
          <h2 {...stylex.props(ui.h2)} style={{ marginTop: 8 }}>
            Stav, výpadok aj doručenie na jednej osi
          </h2>
          <div className="axis-board">
            <article className="axis-card mint">
              <p className="kicker">Monitor</p>
              <strong>99.9%</strong>
              <p>Dostupnosť 24 h · ďalšia kontrola o 42 s · 0 sériových chýb</p>
            </article>
            <article className="axis-card ink">
              <p className="kicker">Výpadok</p>
              <strong>HTTP timeout</strong>
              <p>OPEN · 18 min · väzba na monitor a e-mail DOWN</p>
            </article>
            <article className="axis-card lemon">
              <p className="kicker">E-mail</p>
              <strong>SENT</strong>
              <p>1/8 pokusov · tina.r@example.net · provider seed-smtp-1</p>
            </article>
          </div>
          <div className="landing-faq" style={{ marginTop: 16 }}>
            <article className="story-card peach" data-icon-trigger>
              <Mail size={20} />
              <p className="kicker">E-maily</p>
              <h2>Vidíš, či správa naozaj odišla</h2>
              <p>
                Výpadok, obnova, pripomienka, SSL a test. Pri každej správe je stav fronty, počet pokusov, chyba SMTP,
                príjemca, payload a čas doručenia.
              </p>
            </article>
            <article className="story-card mint" data-icon-trigger>
              <Activity size={20} />
              <p className="kicker">Detail monitora</p>
              <h2>Viac než zelená alebo červená</h2>
              <p>
                Dostupnosť 24 h / 7 dní / 30 dní, min/priemer/max odozva, posledné kontroly, incidenty, SSL, heartbeat,
                prahy, ďalšia kontrola a súvisiace e-maily.
              </p>
            </article>
          </div>
        </section>
        <section className="landing-section">
          <p className="kicker">Typy správ</p>
          <h2 {...stylex.props(ui.h2)} style={{ marginTop: 8 }}>
            Päť e-mailov, každý s vlastným dôvodom
          </h2>
          <div className="landing-types" style={{ marginTop: 18 }}>
            {[
              ["DOWN", "Monitor prešiel do výpadku. V payloade je príčina.", "rose"],
              ["RECOVERY", "Cieľ sa vrátil. Incident je uzavretý.", "mint"],
              ["REMINDER", "Výpadok stále beží a prišiel čas pripomienky.", "lemon"],
              ["SSL_EXPIRING", "Certifikátu ostáva 14 dní alebo menej.", "sky"],
              ["TEST", "Admin overí, že SMTP a príjemcovia fungujú.", "lilac"],
            ].map(([title, copy, tone]) => (
              <article key={title} className={`type-card ${tone}`}>
                <strong>{title}</strong>
                <p>{copy}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="landing-section">
          <p className="kicker">Prevádzka</p>
          <h2 {...stylex.props(ui.h2)} style={{ marginTop: 8 }}>
            Workery merajú, dashboard žije
          </h2>
          <div className="landing-ops">
            <article className="ops-card sky" data-icon-trigger>
              <Cpu size={22} />
              <h3>Workery</h3>
              <p>Každý worker hlási hostname, verziu, kapacitu a heartbeat. Keď zmĺkne, aktívne kontroly idú do UNKNOWN.</p>
            </article>
            <article className="ops-card" data-icon-trigger>
              <Clock3 size={22} />
              <h3>Prahy</h3>
              <p>DOWN po N chybách, UP po M úspechoch. Interval od 30 s, timeout, ďalšia kontrola a sériové počítadlá sú v detaile monitora.</p>
            </article>
            <article className="ops-card mint" data-icon-trigger>
              <Activity size={22} />
              <h3>Živé stavy</h3>
              <p>Dashboard počúva GraphQL subscriptions. Zmena stavu, incident aj worker sa ukážu bez ručného obnovenia.</p>
            </article>
          </div>
        </section>
        <section className="landing-section">
          <p className="kicker">Tím</p>
          <h2 {...stylex.props(ui.h2)} style={{ marginTop: 8 }}>
            Admin spravuje, viewer číta
          </h2>
          <div className="role-grid">
            <article className="role-card admin" data-icon-trigger>
              <Pause size={20} />
              <p className="kicker">Admin</p>
              <h3>Vytvára monitory, pauzuje, testuje e-mail a maže ciele.</h3>
              <ul>
                <li>Interval, timeout a prahy DOWN/UP</li>
                <li>Príjemcovia a HTTP hlavičky</li>
                <li>Testovací e-mail pred ostrou prevádzkou</li>
              </ul>
            </article>
            <article className="role-card" data-icon-trigger>
              <Shield size={20} />
              <p className="kicker">Viewer</p>
              <h3>Vidí stavy, incidenty, workery a doručenia.</h3>
              <ul>
                <li>Bez CRUD zásahov</li>
                <li>Detail monitora ostáva čitateľný</li>
                <li>E-maily a výpadky pre celý tím</li>
              </ul>
            </article>
          </div>
        </section>
        <section className="landing-section">
          <article className="secure-panel" data-icon-trigger>
            <span className="landing-icon">
              <Lock size={20} />
            </span>
            <div>
              <p className="kicker">Bezpečnosť</p>
              <h2>Session, CSRF a skryté hlavičky</h2>
              <p>
                Prihlásenie ide cez httpOnly cookie. Zápisy vyžadujú CSRF token. Citlivé HTTP hlavičky sa v dashboarde
                neukazujú, ostáva len názov a príznak citlivosti.
              </p>
              <div className="chip-row">
                <span className="chip">pw_session</span>
                <span className="chip">x-csrf-token</span>
                <span className="chip">skryté hodnoty hlavičiek</span>
              </div>
            </div>
          </article>
        </section>
        <section className="landing-section" id="faq">
          <p className="kicker">Otázky</p>
          <h2 {...stylex.props(ui.h2)} style={{ marginTop: 8 }}>
            Čo tím uvidí hneď po prihlásení
          </h2>
          <div className="faq-list">
            {[
              ["Kto čo môže?", "Admin vytvára a upravuje monitory. Viewer číta stavy, výpadky, workery a doručenia."],
              ["Čo keď worker spadne?", "Aktívne kontroly prejdú do UNKNOWN. Heartbeat ostáva v réžii API."],
              ["Kedy príde e-mail?", "Pri DOWN, obnove, voliteľnej pripomienke a 14 dní pred koncom SSL."],
              ["Ako viem, že mail odišiel?", "V detaile e-mailu je SENT, čas, príjemca, provider ID alebo chyba."],
              ["Čo meria SSL monitor?", "Odtlačok, dátum platnosti a dni do expirácie. Detail ukáže aj posledné meranie."],
              ["Ako funguje heartbeat?", "Služba pošle POST na unikátnu URL. Ak sa v intervale neozve, vznikne výpadok."],
              ["Dá sa monitor pozastaviť?", "Áno. PAUSED zastaví kontroly, kým admin monitor znova neobnoví."],
              ["Je to pre viac firiem?", "Nie. Pulsewatch je nástroj pre jeden tím. Nový účet prejde onboardingom: názov firmy a prvé monitory."],
            ].map(([title, copy]) => (
              <details key={title} className="faq-item">
                <summary>{title}</summary>
                <p>{copy}</p>
              </details>
            ))}
          </div>
        </section>
        <section className="landing-section">
          <article {...stylex.props(ui.card)} style={{ textAlign: "center" }}>
            <p className="kicker">Pripravené pre jeden tím</p>
            <h2 {...stylex.props(ui.h2)} style={{ marginTop: 8 }}>
              Otvor dashboard a pozri stavy, výpadky aj e-maily.
            </h2>
            <p {...stylex.props(ui.muted)}>Nový účet prejde onboardingom. Demo účty ostávajú na prihlasovacej stránke.</p>
            <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap", marginTop: 18 }}>
              <Link to="/register">
                <Button>Založiť účet</Button>
              </Link>
              <Link to="/login">
                <Button tone="ghost">Prihlásiť sa</Button>
              </Link>
            </div>
          </article>
        </section>
        <footer className="landing-foot">
          <span>Pulsewatch · jeden tím · živé stavy</span>
          <nav className="landing-foot-nav" aria-label="Pätička">
            <Link to="/status">Stav služieb</Link>
            <Link to="/docs">Dokumentácia</Link>
            <Link to="/login">Prihlásiť sa</Link>
          </nav>
        </footer>
      </div>
    </div>
  );
}

const DEMO_ACCOUNTS = [
  { role: "Admin", email: "tina.r@example.net", password: "PulsewatchAdmin1!" },
  { role: "Viewer", email: "zoe.m@example.net", password: "PulsewatchViewer1!" },
] as const;

function LoginPage() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const me = useMe();
  const [email, setEmail] = useState("tina.r@example.net");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const login = useMutation({
    mutationFn: (creds?: { email: string; password: string }) =>
      gql<{ login: { csrfToken: string; user: User } }>(LOGIN_MUTATION, {
        email: creds?.email ?? email,
        password: creds?.password ?? password,
      }),
    onSuccess: async (data) => {
      setCsrfToken(data.login.csrfToken);
      await client.invalidateQueries({ queryKey: ["me"] });
      notify.success("Prihlásenie úspešné", data.login.user.email);
      navigate(data.login.user.onboardingCompleted ? "/app" : "/onboarding");
    },
    onError: (err: Error) => {
      const message = err.message === "Invalid email or password" ? "Nesprávny e-mail alebo heslo." : err.message;
      setError(message);
      notify.error("Prihlásenie zlyhalo", message);
    },
  });

  if (me.data) {
    return <Navigate to={me.data.onboardingCompleted ? "/app" : "/onboarding"} replace />;
  }

  return (
    <div {...stylex.props(ui.page)}>
      <div className="login-wrap mx-auto w-full min-h-screen" style={{ maxWidth: 480 }}>
        <div className="flex items-center justify-between gap-3">
          <BrandLockup to="/" subtitle="Prihlásenie do tímu" />
          <ThemeToggle />
        </div>
        <Fade>
          <form
            {...stylex.props(ui.card, ui.grid)}
            style={{ marginTop: 22 }}
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              setError(null);
              login.mutate();
            }}
          >
            <p className="kicker">Relácia v cookie</p>
            <h1 {...stylex.props(ui.h2)}>Prihlásenie</h1>
            <Field label="E-mail">
              <TextInput value={email} onChange={(e) => setEmail(e.target.value)} type="email" required autoComplete="username" />
            </Field>
            <Field label="Heslo">
              <TextInput
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                type="password"
                required
                autoComplete="current-password"
              />
            </Field>
            {error ? (
              <div {...stylex.props(ui.error)} role="alert">
                {error === "Invalid email or password" ? "Nesprávny e-mail alebo heslo." : error}
              </div>
            ) : null}
            <Button type="submit" disabled={login.isPending}>
              {login.isPending ? "Prihlasujem…" : "Prihlásiť"}
            </Button>
            <div className="demo-accounts">
              <p className="kicker">Demo účty</p>
              <div className="demo-account-row">
                {DEMO_ACCOUNTS.map((account) => (
                  <button
                    key={account.email}
                    type="button"
                    className="demo-account"
                    disabled={login.isPending}
                    onClick={() => {
                      setEmail(account.email);
                      setPassword(account.password);
                      setError(null);
                      login.mutate({ email: account.email, password: account.password });
                    }}
                  >
                    <strong>{account.role}</strong>
                    <span>{account.email}</span>
                  </button>
                ))}
              </div>
            </div>
            <p className="auth-switch" {...stylex.props(ui.muted)}>
              Nemáš účet? <Link to="/register">Pozri, ako sa dostať do tímu</Link>
            </p>
          </form>
        </Fade>
      </div>
    </div>
  );
}

function RegisterPage() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const me = useMe();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const registration = useQuery({
    queryKey: ["registration-open"],
    queryFn: async () => (await gql<{ registrationOpen: boolean }>(REGISTRATION_QUERY)).registrationOpen,
  });
  const register = useMutation({
    mutationFn: () => gql<{ register: { csrfToken: string; user: User } }>(REGISTER_MUTATION, { email, password }),
    onSuccess: async (data) => {
      setCsrfToken(data.register.csrfToken);
      await client.invalidateQueries({ queryKey: ["me"] });
      notify.success("Účet je pripravený", "Nastav firmu a prvé monitory.");
      navigate("/onboarding");
    },
    onError: (err: Error) => {
      const message = errorMessage(err, "Registrácia zlyhala.");
      setError(message);
      notify.error("Registrácia zlyhala", message);
    },
  });

  if (me.data) {
    return <Navigate to={me.data.onboardingCompleted ? "/app" : "/onboarding"} replace />;
  }
  if (registration.isLoading) {
    return <RouteFallback label="Overujem registráciu" />;
  }

  return (
    <div {...stylex.props(ui.page)}>
      <div className="login-wrap mx-auto w-full min-h-screen" style={{ maxWidth: 480 }}>
        <div className="flex items-center justify-between gap-3">
          <BrandLockup to="/" subtitle="Nový účet tímu" />
          <ThemeToggle />
        </div>
        <Fade>
          {registration.data ? (
            <form
              {...stylex.props(ui.card, ui.grid)}
              style={{ marginTop: 22 }}
              onSubmit={(event: FormEvent) => {
                event.preventDefault();
                setError(null);
                register.mutate();
              }}
            >
              <p className="kicker">Prvý účet tímu</p>
              <h1 {...stylex.props(ui.h2)}>Nový účet</h1>
              <Field label="E-mail">
                <TextInput value={email} onChange={(e) => setEmail(e.target.value)} type="email" required autoComplete="username" />
              </Field>
              <Field label="Heslo">
                <TextInput
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  type="password"
                  required
                  minLength={10}
                  autoComplete="new-password"
                />
              </Field>
              {error ? (
                <div {...stylex.props(ui.error)} role="alert">
                  {error}
                </div>
              ) : null}
              <Button type="submit" disabled={register.isPending}>
                {register.isPending ? "Zakladám účet…" : "Pokračovať na onboarding"}
              </Button>
              <p {...stylex.props(ui.muted)} style={{ margin: 0, fontSize: "0.92rem" }}>
                Heslo aspoň 10 znakov, písmeno aj číslo. Prvý účet je admin a po registrácii nastaví firmu a monitory.
              </p>
              <p className="auth-switch" {...stylex.props(ui.muted)}>
                Už máš účet? <Link to="/login">Prihlás sa</Link>
              </p>
            </form>
          ) : (
            <article {...stylex.props(ui.card, ui.grid)} style={{ marginTop: 22 }}>
              <p className="kicker">Registrácia zatvorená</p>
              <h1 {...stylex.props(ui.h2)}>Účet pridá admin</h1>
              <p {...stylex.props(ui.muted)}>
                Pulsewatch je nástroj jedného tímu. Verejná registrácia ostáva otvorená len pri prvom spustení. Ďalšieho človeka pridá admin na stránke Tím.
              </p>
              <p className="auth-switch" {...stylex.props(ui.muted)}>
                <Link to="/login">Prejsť na prihlásenie</Link>
              </p>
            </article>
          )}
        </Fade>
      </div>
    </div>
  );
}

function RequireAuth() {
  const me = useMe();
  if (me.isLoading) {
    return <RouteFallback label="Načítavam reláciu" />;
  }
  if (me.error) {
    return <ErrorState message={me.error.message} onRetry={() => void me.refetch()} />;
  }
  if (!me.data) {
    return <Navigate to="/login" replace />;
  }
  if (!me.data.onboardingCompleted) {
    return <Navigate to="/onboarding" replace />;
  }
  return <Shell user={me.data} />;
}

function SettingsRoute() {
  const me = useMe();
  if (!me.data) {
    return <RouteFallback label="Načítavam profil" />;
  }
  return <SettingsPage user={me.data} />;
}

function SideTips() {
  useEffect(() => {
    const tip = document.createElement("div");
    tip.className = "side-tip";
    tip.setAttribute("role", "tooltip");
    document.body.appendChild(tip);
    let active: HTMLElement | null = null;

    const hide = () => {
      active = null;
      tip.classList.remove("show");
    };

    const show = (event: Event) => {
      const node = event.target;
      if (!(node instanceof Element)) {
        return;
      }
      const target = node.closest<HTMLElement>(".app-side [data-tip], .sheet-side [data-tip]");
      if (!target) {
        hide();
        return;
      }
      const label = target.dataset.tip;
      if (!label) {
        hide();
        return;
      }
      active = target;
      const rect = target.getBoundingClientRect();
      tip.textContent = label;
      const left = Math.min(rect.right + 12, window.innerWidth - tip.offsetWidth - 12);
      tip.style.top = `${rect.top + rect.height / 2}px`;
      tip.style.left = `${Math.max(12, left)}px`;
      tip.classList.add("show");
    };

    const onLeave = (event: Event) => {
      const next = "relatedTarget" in event ? (event as MouseEvent).relatedTarget : null;
      if (active && next instanceof Node && active.contains(next)) {
        return;
      }
      if (event.type === "focusout" || !(event.target instanceof Node) || !active?.contains(event.target as Node)) {
        hide();
      }
    };

    document.addEventListener("mouseover", show);
    document.addEventListener("focusin", show);
    document.addEventListener("mouseout", onLeave);
    document.addEventListener("focusout", hide);
    window.addEventListener("scroll", hide, true);
    return () => {
      hide();
      tip.remove();
      document.removeEventListener("mouseover", show);
      document.removeEventListener("focusin", show);
      document.removeEventListener("mouseout", onLeave);
      document.removeEventListener("focusout", hide);
      window.removeEventListener("scroll", hide, true);
    };
  }, []);
  return null;
}

function Shell({ user }: { user: User }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const now = useClock();
  const [menuOpen, setMenuOpen] = useState(false);
  const [compact, setCompact] = useState(() => window.matchMedia("(max-width: 980px)").matches);
  const [sideCollapsed, setSideCollapsed] = useState(() => window.localStorage.getItem("pw_side") === "collapsed");
  const [search, setSearch] = useState("");
  const [hitIndex, setHitIndex] = useState(0);
  const [commandOpen, setCommandOpen] = useState(false);
  const [notifyOpen, setNotifyOpen] = useState(false);
  useLiveInvalidation(true);
  const workspace = useQuery({
    queryKey: ["workspace"],
    queryFn: async () => (await gql<{ workspace: Workspace }>(WORKSPACE_QUERY)).workspace,
  });
  const overview = useQuery({
    queryKey: ["overview"],
    queryFn: async () => (await gql<{ overview: OverviewStats }>(OVERVIEW_QUERY)).overview,
    refetchInterval: UI_REFETCH_MS,
  });
  const monitors = useQuery({
    queryKey: ["monitors", {}],
    queryFn: async () => (await gql<{ monitors: Monitor[] }>(MONITORS_QUERY, { filter: {} })).monitors,
    refetchInterval: UI_REFETCH_MS,
  });
  const initials = profileInitials(user);
  const [debouncedSearch] = useDebouncedValue(search, { wait: 180 });
  const hits = useMemo(
    () => (debouncedSearch.trim() ? fuzzySearch(monitors.data ?? [], debouncedSearch, ["name", "type", "target", "status"], 5) : []),
    [debouncedSearch, monitors.data],
  );
  const crumb = location.pathname.startsWith("/app/monitors")
    ? "Monitory"
    : location.pathname.startsWith("/app/incidents")
      ? "Výpadky"
      : location.pathname.startsWith("/app/emails")
        ? "E-maily"
        : location.pathname.startsWith("/app/workers")
          ? "Workery"
          : location.pathname.startsWith("/app/team")
            ? "Tím"
            : location.pathname.startsWith("/app/audit")
              ? "Audit"
              : location.pathname.startsWith("/app/maintenance")
                ? "Údržba"
                : location.pathname.startsWith("/app/ssl")
                  ? "SSL"
                  : location.pathname.startsWith("/app/settings")
                ? "Nastavenia"
                : location.pathname === "/app" || location.pathname === "/app/"
                  ? "Prehľad"
                  : "Nenájdené";
  const company = workspace.data?.companyName || "Pulsewatch";
  const down = overview.data?.down ?? 0;
  const openIncidents = overview.data?.openIncidents ?? 0;
  const failedEmails = overview.data?.failedEmails ?? 0;

  useEffect(() => {
    setMenuOpen(false);
    setNotifyOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 980px)");
    const sync = () => {
      setCompact(media.matches);
      if (!media.matches) {
        setMenuOpen(false);
      }
    };
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    window.localStorage.setItem("pw_side", sideCollapsed ? "collapsed" : "open");
  }, [sideCollapsed]);

  useEffect(() => {
    const sync = () => {
      setSideCollapsed(window.localStorage.getItem("pw_side") === "collapsed");
    };
    window.addEventListener("pw-side", sync);
    return () => window.removeEventListener("pw-side", sync);
  }, []);

  const focusSearch = () => {
    if (compact) {
      setMenuOpen(true);
      window.setTimeout(() => {
        document.querySelector<HTMLInputElement>(".sheet-side .side-search input")?.focus();
      }, 40);
      return;
    }
    if (sideCollapsed) {
      setSideCollapsed(false);
      window.setTimeout(() => {
        document.querySelector<HTMLInputElement>(".app-side .side-search input")?.focus();
      }, 40);
      return;
    }
    document.querySelector<HTMLInputElement>(".side-search input")?.focus();
  };

  useHotkeys(
    [
      {
        hotkey: "Mod+K",
        callback: () => setCommandOpen((open) => !open),
        options: { ignoreInputs: false },
      },
      {
        hotkey: "Escape",
        callback: () => {
          setCommandOpen(false);
          setNotifyOpen(false);
        },
        options: { ignoreInputs: false, enabled: commandOpen || notifyOpen },
      },
      {
        hotkey: "[",
        callback: () => {
          if (!compact) {
            setSideCollapsed((collapsed) => !collapsed);
          }
        },
        options: { enabled: !commandOpen },
      },
      {
        hotkey: "/",
        callback: focusSearch,
        options: { enabled: !commandOpen },
      },
      { hotkey: "1", callback: () => navigate("/app"), options: { enabled: !commandOpen } },
      { hotkey: "2", callback: () => navigate("/app/monitors"), options: { enabled: !commandOpen } },
      { hotkey: "3", callback: () => navigate("/app/incidents"), options: { enabled: !commandOpen } },
      { hotkey: "4", callback: () => navigate("/app/emails"), options: { enabled: !commandOpen } },
      { hotkey: "5", callback: () => navigate("/app/workers"), options: { enabled: !commandOpen } },
      { hotkey: "6", callback: () => navigate("/docs"), options: { enabled: !commandOpen } },
      { hotkey: "7", callback: () => navigate("/app/team"), options: { enabled: !commandOpen } },
      { hotkey: "8", callback: () => navigate("/app/audit"), options: { enabled: !commandOpen } },
      { hotkey: "9", callback: () => navigate("/app/settings"), options: { enabled: !commandOpen } },
      { hotkey: "0", callback: () => navigate("/app/maintenance"), options: { enabled: !commandOpen } },
    ],
    { preventDefault: true },
  );

  async function logout() {
    try {
      await gql(LOGOUT_MUTATION);
      setCsrfToken(null);
      await client.clear();
      notify.info("Odhlásené");
      navigate("/login");
    } catch (err) {
      notify.error("Odhlásenie zlyhalo", errorMessage(err, "Skús to znova."));
    }
  }

  const sidePanel = (
    <>
      <div className="side-head">
        <NavLink to="/app/settings" className="side-user side-profile profile-link" data-tip="Nastavenia profilu" aria-label="Nastavenia profilu">
          <ProfileChip user={user} company={company} />
        </NavLink>
        {!compact ? (
          <button
            type="button"
            className="side-collapse"
            data-tip={sideCollapsed ? "Otvoriť menu  [" : "Zatvoriť menu  ["}
            aria-label={sideCollapsed ? "Otvoriť ľavé menu" : "Zatvoriť ľavé menu"}
            onClick={() => setSideCollapsed((collapsed) => !collapsed)}
          >
            {sideCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
        ) : null}
      </div>
      <label
        className="side-search"
        data-tip="Hľadať monitor  /"
        onClick={() => {
          if (!compact && sideCollapsed) {
            setSideCollapsed(false);
            window.setTimeout(() => {
              document.querySelector<HTMLInputElement>(".app-side .side-search input")?.focus();
            }, 40);
          }
        }}
      >
        <Search size={16} />
        <input
          className="w-full appearance-none bg-transparent text-inherit outline-none"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setHitIndex(0);
          }}
          onKeyDown={(event) => {
            if (!search.trim() || hits.length === 0) {
              return;
            }
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setHitIndex((index) => (index + 1) % hits.length);
            }
            if (event.key === "ArrowUp") {
              event.preventDefault();
              setHitIndex((index) => (index - 1 + hits.length) % hits.length);
            }
            if (event.key === "Enter") {
              const hit = hits[hitIndex];
              if (hit) {
                navigate(`/app/monitors/${hit.id}`);
                setSearch("");
              }
            }
          }}
          placeholder="Hľadať monitor  /"
          aria-label="Hľadať monitor"
        />
      </label>
      {search.trim() ? (
        <div className="side-hits" role="listbox" aria-label="Výsledky monitorov">
          {debouncedSearch === search && hits.length === 0 ? (
            <span className="miss-inline">
              <MissPulse compact />
              Nič sa nenašlo
            </span>
          ) : null}
          {hits.map((monitor, index) => (
            <Link
              key={monitor.id}
              to={`/app/monitors/${monitor.id}`}
              className={index === hitIndex ? "active" : ""}
              onClick={() => setSearch("")}
            >
              {monitor.name}
            </Link>
          ))}
        </div>
      ) : null}
      <button
        type="button"
        className="side-inbox"
        data-tip="Inbox"
        aria-label="Inbox"
        aria-expanded={notifyOpen}
        onClick={() => {
          setNotifyOpen((open) => !open);
          if (compact) {
            setMenuOpen(false);
          }
        }}
      >
        <span>
          <span className="side-text">Inbox</span>
          {failedEmails > 0 ? <i>{failedEmails}</i> : null}
        </span>
        <small className="side-text">
          {overview.data?.pendingEmails ?? 0} vo fronte · {failedEmails} zlyhaných
        </small>
      </button>
      <nav className="side-nav" aria-label="Hlavná navigácia">
        <NavLink to="/app" end data-tip="Prehľad  1" aria-label="Prehľad">
          <LayoutDashboard size={18} />
          <span className="side-text">Prehľad</span>
          {down > 0 ? <span className="side-badge down">{down}</span> : null}
        </NavLink>
        <NavLink to="/app/monitors" data-tip="Monitory  2" aria-label="Monitory">
          <Activity size={18} />
          <span className="side-text">Monitory</span>
        </NavLink>
        <NavLink to="/app/incidents" data-tip="Výpadky  3" aria-label="Výpadky">
          <AlertTriangle size={18} />
          <span className="side-text">Výpadky</span>
          {openIncidents > 0 ? <span className="side-badge down">{openIncidents}</span> : null}
        </NavLink>
        <NavLink to="/app/maintenance" data-tip="Údržba  0" aria-label="Údržba">
          <Clock3 size={18} />
          <span className="side-text">Údržba</span>
        </NavLink>
        <NavLink to="/app/ssl" data-tip="SSL certifikáty" aria-label="SSL certifikáty">
          <ShieldCheck size={18} />
          <span className="side-text">SSL</span>
        </NavLink>
        <NavLink to="/app/emails" data-tip="E-maily  4" aria-label="E-maily">
          <Mail size={18} />
          <span className="side-text">E-maily</span>
          {failedEmails > 0 ? <span className="side-badge warn">{failedEmails}</span> : null}
        </NavLink>
        <NavLink to="/app/workers" data-tip="Workery  5" aria-label="Workery">
          <Cpu size={18} />
          <span className="side-text">Workery</span>
        </NavLink>
        <NavLink to="/app/team" data-tip="Tím  7" aria-label="Tím">
          <Users size={18} />
          <span className="side-text">Tím</span>
        </NavLink>
        <NavLink to="/app/audit" data-tip="Audit  8" aria-label="Audit">
          <ScrollText size={18} />
          <span className="side-text">Audit</span>
        </NavLink>
        <NavLink to="/app/settings" data-tip="Nastavenia  9" aria-label="Nastavenia">
          <Settings size={18} />
          <span className="side-text">Nastavenia</span>
        </NavLink>
        <NavLink to="/docs" data-tip="Dokumentácia  6" aria-label="Dokumentácia">
          <BookOpen size={18} />
          <span className="side-text">Dokumentácia</span>
        </NavLink>
      </nav>
      <button type="button" className="side-command" data-tip="Príkazy  ⌘K" onClick={() => setCommandOpen(true)}>
        <Command size={16} />
        <span className="side-text">Príkazy</span>
        <kbd className="side-text">⌘K</kbd>
      </button>
      <div className="side-foot">
        <div className="clock-pill side-text">{now.toLocaleTimeString("sk-SK", { hour: "2-digit", minute: "2-digit" })}</div>
        <button type="button" className="side-logout" data-tip="Odhlásiť" onClick={() => void logout()}>
          <LogOut size={18} />
          <span className="side-text">Odhlásiť</span>
        </button>
        <ThemeToggle tip />
      </div>
    </>
  );

  return (
    <div className={`app-shell${sideCollapsed && !compact ? " side-collapsed" : ""}`}>
      <a className="skip-link" href="#obsah">
        Preskočiť na obsah
      </a>
      {compact ? (
        <Sheet open={menuOpen} onOpenChange={setMenuOpen} title="Menu" tone="side" id="lava-navigacia">
          <div className="sheet-side-body">{sidePanel}</div>
        </Sheet>
      ) : (
        <aside className={`app-side${sideCollapsed ? " collapsed" : ""}`} id="lava-navigacia">
          {sidePanel}
        </aside>
      )}
      <div className="app-main">
        <header className="app-top">
          <button
            type="button"
            className="menu-toggle"
            aria-expanded={compact ? menuOpen : !sideCollapsed}
            aria-controls="lava-navigacia"
            aria-label={compact ? (menuOpen ? "Zavrieť menu" : "Otvoriť menu") : sideCollapsed ? "Otvoriť ľavé menu" : "Zatvoriť ľavé menu"}
            {...(compact ? {} : { title: sideCollapsed ? "Otvoriť menu  [" : "Zatvoriť menu  [" })}
            onClick={() => {
              if (compact) {
                setMenuOpen((open) => !open);
                return;
              }
              setSideCollapsed((collapsed) => !collapsed);
            }}
          >
            {compact ? menuOpen ? <X size={20} /> : <Menu size={20} /> : sideCollapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
            <span className="sr-only">{compact ? (menuOpen ? "Zavrieť" : "Menu") : sideCollapsed ? "Otvoriť menu" : "Zatvoriť menu"}</span>
          </button>
          <nav className="crumb" aria-label="Omrvinky">
            <Link to="/app">{company}</Link>
            <span>/</span>
            <strong>{crumb}</strong>
          </nav>
          <button type="button" className="top-command" onClick={() => setCommandOpen(true)}>
            <Search size={16} />
            Hľadať
            <kbd>⌘K</kbd>
          </button>
          <NotificationsMenu
            open={notifyOpen}
            onOpenChange={setNotifyOpen}
            attention={(overview.data?.pendingEmails ?? 0) + failedEmails}
          />
          <NavLink to="/app/settings" className="top-profile" title="Nastavenia" aria-label="Nastavenia profilu">
            <span className="avatar">{initials}</span>
          </NavLink>
          <ThemeToggle />
        </header>
        <main id="obsah" className="app-content">
          <Suspense fallback={<RouteFallback label="Načítavam sekciu" />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
      <SideTips />
      {commandOpen ? (
        <CommandPalette
          monitors={monitors.data ?? []}
          onClose={() => setCommandOpen(false)}
          onGo={(to) => {
            setCommandOpen(false);
            navigate(to);
          }}
          onLogout={() => void logout()}
          onOpenInbox={() => setNotifyOpen(true)}
          onToggleSidebar={() => {
            if (!compact) {
              setSideCollapsed((collapsed) => !collapsed);
            }
          }}
        />
      ) : null}
    </div>
  );
}

function OverviewPage() {
  const workspace = useQuery({
    queryKey: ["workspace"],
    queryFn: async () => (await gql<{ workspace: Workspace }>(WORKSPACE_QUERY)).workspace,
  });
  const overview = useQuery({
    queryKey: ["overview"],
    queryFn: async () => (await gql<{ overview: OverviewStats }>(OVERVIEW_QUERY)).overview,
    refetchInterval: UI_REFETCH_MS,
  });
  const monitors = useQuery({
    queryKey: ["monitors", {}],
    queryFn: async () => (await gql<{ monitors: Monitor[] }>(MONITORS_QUERY, { filter: {} })).monitors,
    refetchInterval: UI_REFETCH_MS,
  });
  const workers = useQuery({
    queryKey: ["workers"],
    queryFn: async () => (await gql<{ workers: WorkerNode[] }>(WORKERS_QUERY)).workers,
    refetchInterval: UI_REFETCH_MS,
  });
  const sla = useQuery({
    queryKey: ["sla", 30],
    queryFn: async () => (await gql<{ slaReport: SlaReport }>(SLA_REPORT_QUERY, { days: 30 })).slaReport,
    refetchInterval: UI_REFETCH_MS,
  });
  const incidents = useQuery({
    queryKey: ["incidents", { overview: true }],
    queryFn: async () =>
      (
        await gql<{ incidents: { items: IncidentRecord[]; page: PageInfo } }>(INCIDENTS_QUERY, {
          filter: {},
          page: 1,
          pageSize: 3,
        })
      ).incidents.items,
    refetchInterval: UI_REFETCH_MS,
  });
  const failedEmails = useQuery({
    queryKey: ["notifications", { overview: true }],
    queryFn: async () =>
      (
        await gql<{ notifications: { items: NotificationItem[]; page: PageInfo } }>(NOTIFICATIONS_QUERY, {
          filter: { status: "FAILED" },
          page: 1,
          pageSize: 3,
        })
      ).notifications.items,
    refetchInterval: UI_REFETCH_MS,
  });
  const list = monitors.data ?? [];
  const stats = overview.data;
  const counts = useMemo(() => {
    return {
      up: stats?.up ?? list.filter((item) => item.status === "UP").length,
      down: stats?.down ?? list.filter((item) => item.status === "DOWN").length,
      paused: stats?.paused ?? list.filter((item) => item.status === "PAUSED").length,
      unknown: stats?.unknown ?? list.filter((item) => item.status === "UNKNOWN").length,
    };
  }, [list, stats]);
  const liveWorkers = stats?.liveWorkers ?? (workers.data ?? []).filter((worker) => worker.alive).length;
  const healthy = counts.up;
  const down = list.filter((item) => item.status === "DOWN");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = list.find((item) => item.id === selectedId) ?? down[0] ?? list[0] ?? null;
  const availability =
    sla.data == null ? (list.length === 0 ? 0 : Math.round((healthy / list.length) * 1000) / 10) : Math.round(sla.data.availabilityRatio * 1000) / 10;
  const worstSla = (sla.data?.monitors ?? [])
    .filter((item) => item.checksTotal > 0)
    .slice()
    .sort((left, right) => left.availabilityRatio - right.availabilityRatio)
    .slice(0, 3);

  if (overview.isLoading || monitors.isLoading) {
    return <LoadingBlock label="Načítavam prehľad" />;
  }
  if (overview.error || monitors.error) {
    return (
      <ErrorState
        message={(overview.error ?? monitors.error)?.message ?? "Chyba"}
        onRetry={() => {
          void overview.refetch();
          void monitors.refetch();
        }}
      />
    );
  }

  return (
    <Fade>
      <div className="dash">
        <section className="dash-stage">
          <div className="dash-stage-head">
            <div>
              <p className="kicker">{workspace.data?.companyName || "Pulsewatch"}</p>
              <h1>Pulse mapa</h1>
              <p {...stylex.props(ui.muted)}>Živé body monitorov. Klikni na uzol a otvor detail.</p>
            </div>
            <div className="dash-legend">
              <span>
                <i className="dot up" /> UP {counts.up}
              </span>
              <span>
                <i className="dot down" /> DOWN {counts.down}
              </span>
              <span>
                <i className="dot paused" /> PAUSED {counts.paused}
              </span>
              <span>
                <i className="dot unknown" /> UNKNOWN {counts.unknown}
              </span>
            </div>
          </div>
          <div className="pulse-map" aria-label="Mapa monitorov">
            {list.map((monitor, index) => {
              const angle = (index / Math.max(list.length, 1)) * Math.PI * 2 - Math.PI / 2;
              const radius = 28 + (index % 3) * 8;
              const left = 50 + Math.cos(angle) * radius;
              const top = 50 + Math.sin(angle) * radius * 0.72;
              return (
                <button
                  key={monitor.id}
                  type="button"
                  className={`pulse-node ${monitor.status.toLowerCase()}${selected?.id === monitor.id ? " active" : ""}`}
                  style={{ left: `${left}%`, top: `${top}%`, animationDelay: `${index * 0.18}s` }}
                  onClick={() => setSelectedId(monitor.id)}
                  title={`${monitor.name} · ${monitor.status}`}
                  aria-label={`${monitor.name} ${monitor.status}`}
                />
              );
            })}
            {selected ? (
              <article className="pulse-card">
                <div>
                  <p className="kicker">{selected.type}</p>
                  <strong>{selected.name}</strong>
                  <p {...stylex.props(ui.muted)}>
                    {selected.target || "heartbeat"} · {selected.lastLatencyMs != null ? `${selected.lastLatencyMs} ms` : "bez merania"}
                  </p>
                </div>
                <div className="pulse-card-row">
                  <StatusPill status={selected.status} />
                  <Link to={`/app/monitors/${selected.id}`} className="pulse-detail">
                    Otvoriť detail
                  </Link>
                </div>
              </article>
            ) : (
              <p className="pulse-empty">Zatiaľ žiadne monitory.</p>
            )}
          </div>
          <div className="dash-foot">
            <article>
              <span>SLA 30 dní</span>
              <strong>{availability}%</strong>
            </article>
            <article>
              <span>Otvorené výpadky</span>
              <strong>{stats?.openIncidents ?? 0}</strong>
            </article>
            <article>
              <span>Živé workery</span>
              <strong>
                {liveWorkers}/{(workers.data ?? []).length}
              </strong>
            </article>
          </div>
          <div className="sla-strip">
            <div>
              <p className="kicker">Mesačná dostupnosť</p>
              <p {...stylex.props(ui.muted)}>
                {sla.data
                  ? `${sla.data.checksTotal} kontrol, ${sla.data.checksFailed} zlyhaní za posledných ${sla.data.windowDays} dní.`
                  : "SLA sa počíta z aplikovaných kontrol."}
              </p>
              {worstSla.length > 0 ? (
                <ul className="sla-worst">
                  {worstSla.map((item) => (
                    <li key={item.monitorId}>
                      <Link to={`/app/monitors/${item.monitorId}`}>{item.monitorName}</Link>
                      <strong>{Math.round(item.availabilityRatio * 1000) / 10}%</strong>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
            <Button
              tone="ghost"
              onClick={() => {
                window.location.href = "/export/sla.csv?days=30";
              }}
            >
              Export SLA CSV
            </Button>
          </div>
        </section>
        <aside className="dash-rail">
          <div className="metric-grid">
            <Link to="/app/monitors" className="metric-card sky" data-icon-trigger>
              <Activity size={18} />
              <span>Aktívne monitory</span>
              <strong>{stats?.monitorsTotal ?? list.length}</strong>
              <small>Otvoriť katalóg →</small>
            </Link>
            <Link to="/app/incidents" className="metric-card lemon" data-icon-trigger>
              <AlertTriangle size={18} />
              <span>Kritické výpadky</span>
              <strong>{stats?.openIncidents ?? counts.down}</strong>
              <small>Otvoriť výpadky →</small>
            </Link>
            <Link to="/app/workers" className="metric-card mint" data-icon-trigger>
              <Cpu size={18} />
              <span>Workery</span>
              <strong>{liveWorkers}</strong>
              <small>živých z {(workers.data ?? []).length} →</small>
            </Link>
            <Link to="/app/emails" className="metric-card cyan" data-icon-trigger>
              <Mail size={18} />
              <span>Odoslané e-maily</span>
              <strong>{stats?.sentEmails ?? 0}</strong>
              <small>{stats?.failedEmails ?? 0} zlyhaných →</small>
            </Link>
          </div>
          <article className="active-list">
            <div className="active-list-head">
              <h2>Aktívne monitory</h2>
              <Link to="/app/monitors">Všetky</Link>
            </div>
            {list.slice(0, 5).map((monitor) => (
              <Link key={monitor.id} to={`/app/monitors/${monitor.id}`} className="active-row" data-icon-trigger>
                <span className={`avatar mini ${monitor.status.toLowerCase()}`}>{monitor.name.slice(0, 1)}</span>
                <span>
                  <strong>{monitor.name}</strong>
                  <small>
                    {monitor.type} · {monitor.target || "heartbeat"}
                  </small>
                </span>
                <StatusPill status={monitor.status} />
              </Link>
            ))}
          </article>
          <article className="active-list">
            <div className="active-list-head">
              <h2>Posledné výpadky</h2>
              <Link to="/app/incidents">Všetky</Link>
            </div>
            {(incidents.data ?? []).length === 0 ? <p {...stylex.props(ui.muted)}>Zatiaľ žiadne výpadky.</p> : null}
            {(incidents.data ?? []).map((incident) => (
              <Link key={incident.id} to={`/app/incidents/${incident.id}`} className="active-row">
                <span>
                  <strong>{incident.monitorName}</strong>
                  <small>
                    {incident.cause} · {incident.status}
                  </small>
                </span>
              </Link>
            ))}
          </article>
          <article className="active-list">
            <div className="active-list-head">
              <h2>Zlyhané e-maily</h2>
              <Link to="/app/emails">Všetky</Link>
            </div>
            {failedEmails.isLoading ? (
              <p className="inline-load" {...stylex.props(ui.muted)}>
                <Spinner size="sm" label="Načítavam doručenia" /> Načítavam doručenia…
              </p>
            ) : null}
            {!failedEmails.isLoading && (failedEmails.data ?? []).length === 0 ? (
              <p {...stylex.props(ui.muted)}>Žiadne zlyhané doručenie.</p>
            ) : null}
            {(failedEmails.data ?? []).map((item) => (
              <Link key={item.id} to={`/app/emails/${item.id}`} className="active-row">
                <span>
                  <strong>{item.monitorName ?? item.type}</strong>
                  <small>{item.lastError ?? item.status}</small>
                </span>
              </Link>
            ))}
          </article>
        </aside>
      </div>
    </Fade>
  );
}

