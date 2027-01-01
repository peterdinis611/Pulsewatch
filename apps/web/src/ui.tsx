import * as stylex from "@stylexjs/stylex";
import { Check, ChevronDown } from "pulsoicon-react";
import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export const ui = stylex.create({
  page: {
    minHeight: "100vh",
  },
  card: {
    backgroundColor: "var(--card)",
    borderRadius: 24,
    boxShadow: "var(--shadow)",
    padding: "1.25rem 1.3rem",
    color: "var(--ink)",
  },
  grid: {
    display: "grid",
    gap: "1rem",
  },
  muted: {
    color: "var(--muted)",
  },
  h1: {
    margin: 0,
    fontFamily: '"Outfit", sans-serif',
    fontSize: "clamp(2.5rem, 6vw, 4.6rem)",
    fontWeight: 800,
    lineHeight: 0.98,
    letterSpacing: "-0.04em",
  },
  h2: {
    margin: 0,
    fontFamily: '"Outfit", sans-serif',
    fontSize: "clamp(1.45rem, 2.4vw, 1.9rem)",
    letterSpacing: "-0.03em",
    lineHeight: 1.1,
    fontWeight: 650,
  },
  button: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "0.4rem",
    borderWidth: 0,
    borderRadius: 999,
    padding: "0.72rem 1.15rem",
    backgroundColor: "#e8752a",
    color: "white",
    cursor: "pointer",
    fontWeight: 650,
    transition: "transform 100ms ease-out, background-color 120ms ease, box-shadow 160ms ease",
    ":hover": {
      boxShadow: "0 10px 24px rgba(232,117,42,0.28)",
    },
    ":active": {
      transform: "scale(0.97)",
      backgroundColor: "#c9611c",
    },
    ":disabled": {
      opacity: 0.55,
      cursor: "default",
    },
  },
  buttonGhost: {
    backgroundColor: "var(--field)",
    color: "var(--ink)",
  },
  buttonDanger: {
    backgroundColor: "#e23b2f",
    color: "white",
  },
  buttonDark: {
    backgroundColor: "var(--pill)",
    color: "var(--pill-ink)",
  },
  field: {
    display: "grid",
    gap: "0.38rem",
  },
  label: {
    fontSize: "0.9rem",
    fontWeight: 650,
  },
  input: {
    width: "100%",
    minHeight: 48,
    borderRadius: 16,
    borderWidth: 0,
    padding: "0.82rem 0.95rem",
    backgroundColor: "var(--field)",
    color: "var(--ink)",
    outline: "none",
    appearance: "none",
    ":focus-visible": {
      outline: "2px solid var(--accent)",
      outlineOffset: 2,
    },
  },
  select: {
    paddingRight: "2.4rem",
    cursor: "pointer",
  },
  selectWrap: {
    position: "relative",
    display: "block",
    width: "100%",
  },
  selectIcon: {
    position: "absolute",
    right: 12,
    top: "50%",
    transform: "translateY(-50%)",
    pointerEvents: "none",
    color: "var(--muted)",
  },
  error: {
    color: "var(--down)",
    fontSize: "0.92rem",
  },
  status: {
    display: "inline-flex",
    alignItems: "center",
    alignSelf: "center",
    flexShrink: 0,
    borderRadius: 999,
    padding: "0.22rem 0.68rem",
    fontSize: "0.74rem",
    fontWeight: 700,
    letterSpacing: "0.04em",
    height: "fit-content",
  },
  overlay: {
    position: "fixed",
    inset: 0,
    backgroundColor: "color-mix(in srgb, var(--ink) 28%, transparent)",
    display: "grid",
    placeItems: "center",
    zIndex: 40,
    padding: "1.2rem",
  },
});

export function Button({
  tone = "primary",
  busy = false,
  children,
  disabled,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: "primary" | "ghost" | "danger" | "dark";
  busy?: boolean;
}) {
  const styled = stylex.props(
    ui.button,
    tone === "ghost" ? ui.buttonGhost : null,
    tone === "danger" ? ui.buttonDanger : null,
    tone === "dark" ? ui.buttonDark : null,
  );
  return (
    <button
      {...props}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...styled}
      className={cx(styled.className, "inline-flex items-center justify-center", className)}
    >
      {busy ? <span className="btn-spinner" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  const field = stylex.props(ui.field);
  return (
    <label {...field} className={cx(field.className, "grid gap-1.5")}>
      <span {...stylex.props(ui.label)}>{label}</span>
      {children}
    </label>
  );
}

export function TextArea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const styled = stylex.props(ui.input);
  return <textarea {...props} {...styled} className={cx(styled.className, "w-full min-h-28 resize-y", className)} />;
}

export function TextInput({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  const styled = stylex.props(ui.input);
  return <input {...props} {...styled} className={cx(styled.className, "w-full", className)} />;
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  const wrap = stylex.props(ui.selectWrap);
  const styled = stylex.props(ui.input, ui.select);
  return (
    <span {...wrap} className={cx(wrap.className, "relative block w-full")}>
      <select {...props} {...styled} className={cx(styled.className, "w-full cursor-pointer appearance-none pr-10", className)}>
        {children}
      </select>
      <span {...stylex.props(ui.selectIcon)} aria-hidden="true">
        <ChevronDown size={16} />
      </span>
    </span>
  );
}

export function Checkbox({
  label,
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className={cx("inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-ink", className)}>
      <span className="relative inline-grid size-5 place-items-center">
        <input {...props} type="checkbox" className="peer sr-only" />
        <span
          className="size-5 rounded-md border border-line bg-field peer-checked:border-accent peer-checked:bg-accent peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent"
          aria-hidden="true"
        />
        <Check
          size={12}
          className="pointer-events-none absolute text-white opacity-0 peer-checked:opacity-100"
          aria-hidden="true"
        />
      </span>
      {label}
    </label>
  );
}

export function StatusPill({ status }: { status: string }) {
  const pill = stylex.props(ui.status);
  return (
    <span {...pill} className={[pill.className, "status-pill", `status-${status.toLowerCase()}`].filter(Boolean).join(" ")}>
      {status}
    </span>
  );
}

export function Gauge({
  value,
  max,
  label,
  caption,
}: {
  value: number;
  max: number;
  label: string;
  caption: string;
}) {
  const ratio = max <= 0 ? 0 : Math.min(1, value / max);
  const angle = Math.PI * (1 - ratio);
  const x = 110 + Math.cos(angle) * 78;
  const y = 110 - Math.sin(angle) * 78;
  return (
    <div>
      <div className="kicker">{label}</div>
      <svg viewBox="0 0 220 140" width="100%" height="150" aria-hidden="true">
        <path d="M32 110 A78 78 0 0 1 188 110" fill="none" stroke="var(--track)" strokeWidth="14" strokeLinecap="round" />
        <path
          d="M32 110 A78 78 0 0 1 188 110"
          fill="none"
          stroke="#e8752a"
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={`${ratio * 245} 245`}
        />
        <circle cx={x} cy={y} r="7" fill="#e8752a" />
        <text x="110" y="98" textAnchor="middle" fontSize="34" fontWeight="700" fill="var(--ink)">
          {value}
        </text>
      </svg>
      <p style={{ margin: 0, color: "var(--muted)", textAlign: "center" }}>{caption}</p>
    </div>
  );
}

export function BarMeter({
  label,
  value,
  max,
  tone = "dark",
}: {
  label: string;
  value: number;
  max: number;
  tone?: "dark" | "accent" | "muted";
}) {
  const width = max <= 0 ? 0 : Math.min(100, (value / max) * 100);
  const color = tone === "accent" ? "#e8752a" : tone === "muted" ? "var(--muted)" : "var(--ink)";
  return (
    <div className="bar-row">
      <span>{label}</span>
      <div className="bar-track">
        <div className="bar-fill" style={{ width: `${width}%`, background: color }} />
      </div>
      <strong>{value}</strong>
    </div>
  );
}

export function SegmentMeter({ filled, total }: { filled: number; total: number }) {
  const count = Math.max(total, 1);
  return (
    <div className="segments" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <i key={index} style={{ background: index < filled ? (index === filled - 1 ? "#e8752a" : "var(--ink)") : "var(--track)" }} />
      ))}
    </div>
  );
}
