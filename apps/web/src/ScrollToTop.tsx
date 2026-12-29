import { ArrowUp } from "pulsoicon-react";
import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";

function pageOffset(): number {
  const root = document.documentElement.scrollTop || document.body.scrollTop || window.scrollY;
  const nested = [...document.querySelectorAll<HTMLElement>(".docs-shell, .app-content, .docs-article, main")].reduce(
    (max, node) => Math.max(max, node.scrollTop),
    0,
  );
  return Math.max(root, nested);
}

function scrollPageTop(): void {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const behavior = reduce ? "auto" : "smooth";
  window.scrollTo({ top: 0, left: 0, behavior });
  document.body.scrollTop = 0;
  document.documentElement.scrollTop = 0;
  for (const node of document.querySelectorAll<HTMLElement>(".docs-shell, .app-content, .docs-article, main")) {
    node.scrollTo({ top: 0, behavior });
  }
}

export function ScrollToTop() {
  const location = useLocation();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const sync = () => setVisible(pageOffset() > 280);
    sync();
    window.addEventListener("scroll", sync, { passive: true });
    document.addEventListener("scroll", sync, { passive: true, capture: true });
    window.addEventListener("resize", sync);
    const timer = window.setInterval(sync, 400);
    return () => {
      window.removeEventListener("scroll", sync);
      document.removeEventListener("scroll", sync, true);
      window.removeEventListener("resize", sync);
      window.clearInterval(timer);
    };
  }, [location.pathname]);

  if (!visible) {
    return null;
  }

  return (
    <button
      type="button"
      className="scroll-top"
      aria-label="Späť hore"
      title="Späť hore"
      onClick={scrollPageTop}
    >
      <ArrowUp size={18} />
      Hore
    </button>
  );
}
