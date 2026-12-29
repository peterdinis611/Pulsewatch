import { ArrowUp } from "pulsoicon-react";
import { useEffect, useState } from "react";

function pageOffset(): number {
  const root = document.documentElement.scrollTop || document.body.scrollTop || window.scrollY;
  const nested = [...document.querySelectorAll<HTMLElement>(".docs-shell, .app-content, main")].reduce(
    (max, node) => Math.max(max, node.scrollTop),
    0,
  );
  return Math.max(root, nested);
}

export function ScrollToTop() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const sync = () => setVisible(pageOffset() > 420);
    sync();
    window.addEventListener("scroll", sync, { passive: true });
    document.addEventListener("scroll", sync, { passive: true, capture: true });
    return () => {
      window.removeEventListener("scroll", sync);
      document.removeEventListener("scroll", sync, true);
    };
  }, []);

  if (!visible) {
    return null;
  }

  return (
    <button
      type="button"
      className="scroll-top"
      aria-label="Späť hore"
      title="Späť hore"
      onClick={() => {
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({ top: 0, left: 0, behavior: reduce ? "auto" : "smooth" });
        document.body.scrollTop = 0;
        document.documentElement.scrollTop = 0;
        for (const node of document.querySelectorAll<HTMLElement>(".docs-shell")) {
          node.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
        }
      }}
    >
      <ArrowUp size={18} />
      Hore
    </button>
  );
}
