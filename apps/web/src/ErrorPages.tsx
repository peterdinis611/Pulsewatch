import { motion, useReducedMotion } from "motion/react";
import { ArrowLeft, BookOpen, Copy, Home, LayoutDashboard, RotateCcw } from "pulsoicon-react";
import { useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { MissPulse } from "./feedback";
import { Button } from "./ui";
import { ThemeToggle } from "./theme";
import { copyText } from "./toast";

export function StatusScreen({
  code,
  kicker,
  title,
  copy,
  detail,
  onRetry,
  embedded = false,
}: {
  code: "404" | "500";
  kicker: string;
  title: string;
  copy: string;
  detail?: string;
  onRetry?: () => void;
  embedded?: boolean;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const path = `${location.pathname}${location.search}`;
  const inApp = location.pathname.startsWith("/app");
  const inDocs = location.pathname.startsWith("/docs");

  useEffect(() => {
    const previous = document.title;
    document.title = `${code} · Pulsewatch`;
    return () => {
      document.title = previous;
    };
  }, [code]);

  return (
    <div className={`status-screen status-${code}${embedded ? " status-embedded" : ""}`}>
      <div className="status-orb" aria-hidden="true" />
      <div className="status-grid" aria-hidden="true" />
      {embedded ? null : (
        <header className="status-top">
          <Link to="/" className="brand-lockup">
            <span className="brand-mark">P</span>
            <span>
              <strong>Pulsewatch</strong>
              <span>Jeden tím · živé stavy</span>
            </span>
          </Link>
          <ThemeToggle />
        </header>
      )}
      <main className="status-body" id="obsah">
        <div className="status-layout">
          <motion.div
            initial={reduce ? false : { y: 14 }}
            animate={{ y: 0 }}
            transition={{ type: "spring", bounce: 0, duration: 0.5 }}
          >
            <div className="status-miss">
              <p className="status-code">{code}</p>
              {code === "404" ? <MissPulse /> : null}
            </div>
            <p className="kicker">{kicker}</p>
            <h1>{title}</h1>
            <p className="status-copy">{copy}</p>
            <div className="status-path">
              <span>Adresa</span>
              <code>{path}</code>
              <button type="button" onClick={() => void copyText(path, "Adresa")}>
                <Copy size={15} /> Kopírovať
              </button>
            </div>
            {detail ? <pre className="status-detail">{detail}</pre> : null}
            <div className="status-actions">
              <Button tone="ghost" onClick={() => navigate(-1)}>
                <ArrowLeft size={16} /> Späť
              </Button>
              {onRetry ? (
                <Button onClick={onRetry}>
                  <RotateCcw size={16} /> Skúsiť znova
                </Button>
              ) : null}
              {detail ? (
                <Button tone="ghost" onClick={() => void copyText(detail, "Detail chyby")}>
                  <Copy size={16} /> Kopírovať detail
                </Button>
              ) : null}
              <Link to="/app">
                <Button tone="ghost">
                  <LayoutDashboard size={16} /> Dashboard
                </Button>
              </Link>
              <Link to="/docs">
                <Button tone="ghost">
                  <BookOpen size={16} /> Dokumentácia
                </Button>
              </Link>
              <Link to="/">
                <Button tone="dark">
                  <Home size={16} /> Úvod
                </Button>
              </Link>
            </div>
          </motion.div>
          <aside className="status-aside">
            <p className="kicker">Kam ďalej</p>
            {inDocs ? <Link to="/docs">Úvod dokumentácie</Link> : null}
            <Link to="/app/monitors">Monitory a stavy</Link>
            <Link to="/app/incidents">Otvorené výpadky</Link>
            <Link to="/app/emails">Fronta e-mailov</Link>
            <Link to="/status">Verejný stav</Link>
            <Link to="/docs/priklady">Príklady z dema</Link>
            {inApp ? null : <Link to="/login">Prihlásenie</Link>}
          </aside>
        </div>
      </main>
    </div>
  );
}

export function NotFoundPage({
  title = "Táto adresa tu nie je.",
  copy = "Skontroluj odkaz, vráť sa späť, alebo otvor dashboard a dokumentáciu.",
  kicker = "Stratený pulz",
  embedded = false,
}: {
  title?: string;
  copy?: string;
  kicker?: string;
  embedded?: boolean;
}) {
  return <StatusScreen code="404" kicker={kicker} title={title} copy={copy} embedded={embedded} />;
}

export function ServerErrorPage({
  message,
  onRetry,
  embedded = false,
}: {
  message?: string;
  onRetry?: () => void;
  embedded?: boolean;
}) {
  return (
    <StatusScreen
      code="500"
      kicker="Výpadok aplikácie"
      title="Niečo sa pokazilo na našej strane."
      copy="Skús to znova. Ak chyba ostane, skopíruj detail a pošli ho tímu."
      embedded={embedded}
      {...(message ? { detail: message } : {})}
      {...(onRetry ? { onRetry } : { onRetry: () => window.location.reload() })}
    />
  );
}
