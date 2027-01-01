import { Moon, Sun } from "pulsoicon-react";
import { createContext, useContext, useEffect, useMemo, useState, type MouseEvent, type ReactNode } from "react";

export type ThemeName = "light" | "dark";

type ThemeOrigin = { x: number; y: number };

const THEME_KEY = "pw_theme";

function readStoredTheme(): ThemeName | null {
  const stored = localStorage.getItem(THEME_KEY);
  return stored === "dark" || stored === "light" ? stored : null;
}

export function resolveTheme(): ThemeName {
  const stored = readStoredTheme();
  if (stored) {
    return stored;
  }
  return "dark";
}

export function applyTheme(theme: ThemeName): void {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  document.documentElement.classList.toggle("dark", theme === "dark");
}

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function revealTheme(next: ThemeName, origin: ThemeOrigin | undefined, commit: () => void): void {
  if (prefersReducedMotion() || typeof document.startViewTransition !== "function") {
    commit();
    return;
  }

  const root = document.documentElement;
  root.classList.add("theme-switching");
  const transition = document.startViewTransition(() => {
    commit();
  });

  void transition.ready
    .then(() => {
      const x = origin?.x ?? window.innerWidth - 72;
      const y = origin?.y ?? 36;
      const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
      root.animate(
        {
          clipPath: [`circle(18px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`],
        },
        {
          duration: 620,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          pseudoElement: "::view-transition-new(root)",
        },
      );
    })
    .catch(() => undefined);

  void transition.finished.finally(() => {
    root.classList.remove("theme-switching");
  });
}

const ThemeContext = createContext<{
  theme: ThemeName;
  toggle: (origin?: ThemeOrigin) => void;
  choose: (next: ThemeName, origin?: ThemeOrigin) => void;
}>({
  theme: "light",
  toggle: () => undefined,
  choose: () => undefined,
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<ThemeName>(() => {
    if (typeof document === "undefined") {
      return "light";
    }
    return document.documentElement.dataset.theme === "dark" ? "dark" : resolveTheme();
  });

  useEffect(() => {
    applyTheme(theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  const value = useMemo(
    () => ({
      theme,
      toggle: (origin?: ThemeOrigin) => {
        const next = theme === "dark" ? "light" : "dark";
        revealTheme(next, origin, () => {
          applyTheme(next);
        });
        setTheme(next);
      },
      choose: (next: ThemeName, origin?: ThemeOrigin) => {
        if (next === theme) {
          return;
        }
        revealTheme(next, origin, () => {
          applyTheme(next);
        });
        setTheme(next);
      },
    }),
    [theme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}

function originFromEvent(event: MouseEvent<HTMLButtonElement>): ThemeOrigin {
  const rect = event.currentTarget.getBoundingClientRect();
  if (event.clientX === 0 && event.clientY === 0) {
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }
  return { x: event.clientX, y: event.clientY };
}

export function ThemeToggle({ tip = false }: { tip?: boolean }) {
  const { theme, toggle } = useTheme();
  const next = theme === "dark" ? "svetlý" : "tmavý";
  const label = `Prepnúť na ${next} režim`;
  return (
    <button
      type="button"
      className={`theme-toggle ${theme}`}
      onClick={(event) => toggle(originFromEvent(event))}
      aria-label={label}
      {...(tip ? { "data-tip": label } : { title: label })}
    >
      <span className="theme-thumb" aria-hidden="true" />
      <span className={`theme-icon moon${theme === "dark" ? " on" : ""}`}>
        <Moon size={16} />
      </span>
      <span className={`theme-icon sun${theme === "light" ? " on" : ""}`}>
        <Sun size={16} />
      </span>
    </button>
  );
}

export function toastFill(theme: ThemeName): string {
  return theme === "dark" ? "#343a46" : "#ffffff";
}
