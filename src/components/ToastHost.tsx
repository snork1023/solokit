import { useEffect, useRef, useState, type CSSProperties, type ReactElement } from "react";
import type { ToastOptions, ToastVariant } from "../lib/toast";
import "./toast.css";

type ActiveToast = ToastOptions & {
  id: number;
  duration: number;
  variant: ToastVariant;
};

const DEFAULT_DURATION = 5000;
const EXIT_DURATION = 240;

function ToastIcon({ variant }: { variant: ToastVariant }): ReactElement {
  return (
    <span aria-hidden="true" className="toast-icon">
      <svg
        fill="none"
        height="20"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
        viewBox="0 0 24 24"
        width="20"
      >
        {variant === "success" ? (
          <>
            <circle cx="12" cy="12" r="9" />
            <path d="m8 12 2.5 2.5L16 9" />
          </>
        ) : variant === "error" ? (
          <>
            <circle cx="12" cy="12" r="9" />
            <path d="M12 8v5m0 3h.01" />
          </>
        ) : (
          <>
            <circle cx="12" cy="12" r="9" />
            <path d="M12 11v5m0-8h.01" />
          </>
        )}
      </svg>
    </span>
  );
}

export default function ToastHost(): ReactElement | null {
  const [toast, setToast] = useState<ActiveToast | null>(null);
  const [phase, setPhase] = useState<"entering" | "visible" | "exiting">(
    "entering",
  );
  const activeToast = useRef<ActiveToast | null>(null);
  const sequence = useRef(0);
  const hideTimer = useRef<number | null>(null);
  const removeTimer = useRef<number | null>(null);

  function dismissToast(id: number): void {
    if (
      activeToast.current?.id !== id ||
      removeTimer.current !== null
    ) {
      return;
    }
    if (hideTimer.current !== null) {
      window.clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
    setPhase("exiting");
    removeTimer.current = window.setTimeout(() => {
      if (activeToast.current?.id === id) {
        activeToast.current = null;
        setToast(null);
      }
      removeTimer.current = null;
    }, EXIT_DURATION);
  }

  useEffect(() => {
    function receiveToast(event: Event): void {
      const options = (event as CustomEvent<ToastOptions>).detail;
      if (!options?.title?.trim() || !options.message?.trim()) return;

      if (hideTimer.current !== null) {
        window.clearTimeout(hideTimer.current);
        hideTimer.current = null;
      }
      if (removeTimer.current !== null) {
        window.clearTimeout(removeTimer.current);
        removeTimer.current = null;
      }

      const nextToast: ActiveToast = {
        ...options,
        id: ++sequence.current,
        duration: Math.max(1000, options.duration ?? DEFAULT_DURATION),
        variant: options.variant ?? "success",
      };
      activeToast.current = nextToast;
      setPhase("entering");
      setToast(nextToast);
    }

    window.addEventListener("solokit-toast", receiveToast);
    return () => window.removeEventListener("solokit-toast", receiveToast);
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const frame = window.requestAnimationFrame(() => setPhase("visible"));
    hideTimer.current = window.setTimeout(
      () => dismissToast(toast.id),
      toast.duration,
    );

    return () => {
      window.cancelAnimationFrame(frame);
      if (hideTimer.current !== null) {
        window.clearTimeout(hideTimer.current);
        hideTimer.current = null;
      }
      if (removeTimer.current !== null) {
        window.clearTimeout(removeTimer.current);
        removeTimer.current = null;
      }
    };
  }, [toast]);

  if (!toast) return null;

  return (
    <div className="toast-region">
      <article
        aria-atomic="true"
        className={`toast toast--${toast.variant} toast--${phase}`}
        role={toast.variant === "error" ? "alert" : "status"}
        style={{ "--toast-duration": `${toast.duration}ms` } as CSSProperties}
      >
        <ToastIcon variant={toast.variant} />
        <div className="toast-copy">
          <strong>{toast.title}</strong>
          <p>{toast.message}</p>
        </div>
        <button
          aria-label="Dismiss notification"
          className="toast-dismiss"
          onClick={() => dismissToast(toast.id)}
          type="button"
        >
          <svg
            aria-hidden="true"
            fill="none"
            height="16"
            stroke="currentColor"
            strokeLinecap="round"
            strokeWidth="1.8"
            viewBox="0 0 24 24"
            width="16"
          >
            <path d="m6 6 12 12M18 6 6 18" />
          </svg>
        </button>
        <span aria-hidden="true" className="toast-progress">
          <span />
        </span>
      </article>
    </div>
  );
}
