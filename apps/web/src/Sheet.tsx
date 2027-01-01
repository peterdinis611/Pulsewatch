import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { X } from "pulsoicon-react";
import { useEffect, useId, useRef, type ReactNode, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";

export function Sheet({
  open,
  onOpenChange,
  title,
  children,
  tone = "card",
  id,
  className,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
  tone?: "card" | "side";
  id?: string;
  className?: string;
}) {
  const titleId = useId();
  const reduce = useReducedMotion();
  const dragStart = useRef<number | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onOpenChange(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onOpenChange]);

  function onHandleDown(event: ReactPointerEvent<HTMLDivElement>) {
    dragStart.current = event.clientY;
  }

  function onHandleUp(event: ReactPointerEvent<HTMLDivElement>) {
    if (dragStart.current !== null && event.clientY - dragStart.current > 72) {
      onOpenChange(false);
    }
    dragStart.current = null;
  }

  if (typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <AnimatePresence>
      {open ? (
        <motion.div
          key="sheet"
          className={`sheet-root${className ? ` ${className}-root` : ""}`}
          role="presentation"
          initial={reduce ? false : { opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 1 }}
        >
          <motion.button
            type="button"
            className="sheet-scrim"
            aria-label="Zavrieť"
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduce ? { opacity: 1 } : { opacity: 0 }}
            transition={{ duration: reduce ? 0 : 0.2 }}
            onClick={() => onOpenChange(false)}
          />
          <motion.div
            className={`sheet-panel${tone === "side" ? " sheet-side" : ""}${className ? ` ${className}` : ""}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            {...(id ? { id } : {})}
            initial={reduce ? false : { y: "108%" }}
            animate={{ y: 0 }}
            exit={reduce ? { y: 0 } : { y: "108%" }}
            transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 38 }}
          >
            <div
              className="sheet-handle"
              onPointerDown={onHandleDown}
              onPointerUp={onHandleUp}
              onPointerCancel={() => {
                dragStart.current = null;
              }}
            />
            <div className="sheet-head">
              <h2 id={titleId} className="sheet-title">
                {title}
              </h2>
              <button ref={closeRef} type="button" className="sheet-close" aria-label="Zavrieť" onClick={() => onOpenChange(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="sheet-body">{children}</div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
