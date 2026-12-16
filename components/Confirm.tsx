"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import s from "./desk.module.css";

/**
 * The Desk's own confirm pop-up (owner, 16 Dec 2026: no browser alert boxes). In the Desk's glass style, closes on
 * Escape or a click outside, and keeps keyboard focus inside while open. Use:
 *   const [confirmBox, ask] = useConfirm();
 *   if (!(await ask({ title, body, ok: "Start sending" }))) return;
 *   ...and render {confirmBox} once in the component.
 */
export type ConfirmOptions = { title: string; body?: string; ok?: string; cancel?: string; danger?: boolean };

export function useConfirm(): [React.ReactNode, (o: ConfirmOptions) => Promise<boolean>] {
  const [open, setOpen] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);

  const ask = useCallback((o: ConfirmOptions) => {
    resolver.current?.(false);
    setOpen(o);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const close = useCallback((v: boolean) => {
    resolver.current?.(v);
    resolver.current = null;
    setOpen(null);
  }, []);

  const box = open ? <ConfirmBox o={open} onClose={close} /> : null;
  return [box, ask];
}

function ConfirmBox({ o, onClose }: { o: ConfirmOptions; onClose: (v: boolean) => void }) {
  const okRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    okRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose(false);
      if (e.key === "Tab" && panelRef.current) {
        const f = panelRef.current.querySelectorAll<HTMLElement>("button");
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, [onClose]);

  return (
    <div className={s.modalBack} onMouseDown={(e) => e.target === e.currentTarget && onClose(false)}>
      <div ref={panelRef} className={`${s.modal} ${s.confirm}`} role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby={o.body ? "confirm-body" : undefined}>
        <h2 id="confirm-title" className={s.confirmTitle}>{o.title}</h2>
        {o.body && <p id="confirm-body" className={s.confirmBody}>{o.body}</p>}
        <div className={s.confirmBar}>
          <button type="button" className={s.btnGhost} onClick={() => onClose(false)}>
            {o.cancel || "Cancel"}
          </button>
          <button ref={okRef} type="button" className={o.danger ? s.btnDanger : s.btn} onClick={() => onClose(true)}>
            {o.ok || "OK"}
          </button>
        </div>
      </div>
    </div>
  );
}
