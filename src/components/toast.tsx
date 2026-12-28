import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
} from "react";
import "./toast.css";

export type ToastVariant = "error" | "info" | "success";

export type ToastOptions = {
  title: string;
  message: string;
  variant?: ToastVariant;
  duration?: number;
};

export function showToast(options: ToastOptions): void {
  window.dispatchEvent(
    new CustomEvent<ToastOptions>("solokit-toast", { detail: options }),
  );
}

type ActiveToast = ToastOptions & {
  id: number;
  duration: number;
  variant: ToastVariant;
};

type Sample = [number, number];

interface DragState {
  id: number;
  startY: number;
  grab: number | null;
  offsetY: number;
  moved: boolean;
  hist: Sample[];
}

const DEFAULT_DURATION = 4500;
const EXIT_DURATION = 260;
const SWIPE_DISTANCE = 40;
const FLICK_VELOCITY = 0.11;
const DEAD_ZONE = 3;
const RESIST_PX = 24;
const MAX_TOASTS = 4;
const BURN_FRAMES: Keyframe[] = [
  { transform: "scaleX(1)" },
  { transform: "scaleX(0)" },
];

const rubberband = (over: number, dim: number, c = 0.55) =>
  (over * dim * c) / (dim + c * Math.abs(over));

const velocityOf = (hist: Sample[]) => {
  if (hist.length < 2) return 0;
  const [t0, y0] = hist[0];
  const [t1, y1] = hist[hist.length - 1];
  return performance.now() - t1 > 100 ? 0 : (y1 - y0) / Math.max(1, t1 - t0);
};

function ToastIcon({ variant }: { variant: ToastVariant }): ReactElement {
  return (
    <span aria-hidden="true" className="toast-icon">
      <svg
        fill="none"
        height="18"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
        viewBox="0 0 24 24"
        width="18"
      >
        {variant === "success" ? (
          <>
            <circle cx="12" cy="12" r="9" />
            <path d="m8.5 12 2.3 2.3L15.5 9.5" />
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

function ToastItem({
  toast,
  onRemove,
}: {
  toast: ActiveToast;
  onRemove: (id: number) => void;
}): ReactElement {
  const [phase, setPhase] = useState<"entering" | "visible" | "exiting">(
    "entering",
  );
  const cardRef = useRef<HTMLElement>(null);
  const fuseRef = useRef<HTMLSpanElement>(null);
  const fuseAnim = useRef<Animation | null>(null);
  const drag = useRef<DragState | null>(null);
  const flags = useRef({
    hover: false,
    interacting: false,
    focus: false,
    hidden: false,
  });
  const removeTimer = useRef<number | null>(null);
  const dismissed = useRef(false);

  function syncFuse(): void {
    const anim = fuseAnim.current;
    if (!anim) return;
    const f = flags.current;
    if (f.hover || f.interacting || f.focus || f.hidden) {
      anim.pause();
    } else if (anim.playState === "paused") {
      anim.play();
    }
  }

  function dismiss(instant = false): void {
    if (dismissed.current) return;
    dismissed.current = true;
    fuseAnim.current?.pause();
    setPhase("exiting");

    const delay = instant ? 0 : EXIT_DURATION;
    removeTimer.current = window.setTimeout(() => {
      onRemove(toast.id);
    }, delay);
  }

  function swipeOut(dy: number): void {
    if (dismissed.current) return;
    dismissed.current = true;
    const el = cardRef.current;
    fuseAnim.current?.pause();
    setPhase("exiting");

    if (el) {
      el.style.transition =
        "transform 240ms cubic-bezier(0.23, 1, 0.32, 1), opacity 200ms ease";
      el.style.transform = `translateY(${dy + el.offsetHeight}px)`;
      el.style.opacity = "0";
    }

    removeTimer.current = window.setTimeout(() => {
      onRemove(toast.id);
    }, 240);
  }

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setPhase("visible"));

    if (toast.duration > 0 && fuseRef.current) {
      const anim = fuseRef.current.animate(BURN_FRAMES, {
        duration: toast.duration,
        easing: "linear",
        fill: "forwards",
      });
      anim.onfinish = () => dismiss();
      fuseAnim.current = anim;
      syncFuse();
    }

    const onVisibility = (): void => {
      flags.current.hidden = document.hidden;
      syncFuse();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", onVisibility);
      if (fuseAnim.current) {
        fuseAnim.current.onfinish = null;
        fuseAnim.current.cancel();
      }
      if (removeTimer.current !== null) {
        window.clearTimeout(removeTimer.current);
      }
    };
  }, [toast.duration, toast.id]);

  function onPointerDown(e: ReactPointerEvent<HTMLElement>): void {
    if (
      e.button !== 0 ||
      drag.current ||
      (e.target as HTMLElement).closest("button")
    ) {
      return;
    }

    const el = cardRef.current;
    if (!el) return;

    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors on unsupported browsers
    }

    el.style.transition = "none";
    drag.current = {
      id: e.pointerId,
      startY: e.clientY,
      grab: null,
      offsetY: 0,
      moved: false,
      hist: [[performance.now(), 0]],
    };
    flags.current.interacting = true;
    syncFuse();
  }

  function onPointerMove(e: ReactPointerEvent<HTMLElement>): void {
    const d = drag.current;
    const el = cardRef.current;
    if (!d || !el || d.id !== e.pointerId) return;

    if (d.grab === null) {
      if (Math.abs(e.clientY - d.startY) < DEAD_ZONE) return;
      d.grab = e.clientY - d.offsetY;
      el.dataset.swiping = "true";
    }

    const raw = e.clientY - d.grab;
    const next = raw >= 0 ? raw : rubberband(raw, RESIST_PX);
    d.offsetY = next;
    d.moved = true;
    d.hist.push([performance.now(), next]);
    if (d.hist.length > 4) d.hist.shift();

    el.style.transform = `translateY(${next}px)`;
  }

  function onPointerUp(e: ReactPointerEvent<HTMLElement>): void {
    const d = drag.current;
    const el = cardRef.current;
    if (!d || d.id !== e.pointerId) return;

    drag.current = null;
    flags.current.interacting = false;

    if (el) {
      delete el.dataset.swiping;
      try {
        el.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore release errors
      }
    }

    const v = velocityOf(d.hist);
    const shouldDismiss =
      e.type === "pointerup" &&
      d.offsetY > 0 &&
      (v > FLICK_VELOCITY || (d.offsetY >= SWIPE_DISTANCE && v >= 0));

    if (shouldDismiss) {
      swipeOut(d.offsetY);
      return;
    }

    if (el && d.moved) {
      el.style.transition = "transform 360ms cubic-bezier(0.22, 1.25, 0.36, 1)";
      el.style.transform = "translateY(0)";
    }

    syncFuse();
  }

  return (
    <article
      aria-atomic="true"
      aria-live={toast.variant === "error" ? "assertive" : "polite"}
      className={`toast toast--${toast.variant} toast--${phase}`}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          flags.current.focus = false;
          syncFuse();
        }
      }}
      onFocus={() => {
        flags.current.focus = true;
        syncFuse();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          dismiss(true);
        }
      }}
      onPointerCancel={onPointerUp}
      onPointerDown={onPointerDown}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") {
          flags.current.hover = true;
          syncFuse();
        }
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") {
          flags.current.hover = false;
          syncFuse();
        }
      }}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      ref={cardRef}
      role={toast.variant === "error" ? "alert" : "status"}
      style={{ "--toast-duration": `${toast.duration}ms` } as CSSProperties}
      tabIndex={0}
    >
      <ToastIcon variant={toast.variant} />
      <div className="toast-copy">
        <strong>{toast.title}</strong>
        <p>{toast.message}</p>
      </div>
      <button
        aria-label="Dismiss notification"
        className="toast-dismiss"
        onClick={() => dismiss()}
        type="button"
      >
        <svg
          aria-hidden="true"
          fill="none"
          height="14"
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth="2.2"
          viewBox="0 0 24 24"
          width="14"
        >
          <path d="m6 6 12 12M18 6 6 18" />
        </svg>
      </button>
      {toast.duration > 0 && (
        <span aria-hidden="true" className="toast-progress" ref={fuseRef} />
      )}
    </article>
  );
}

export default function ToastHost(): ReactElement | null {
  const [toasts, setToasts] = useState<ActiveToast[]>([]);
  const sequence = useRef(0);

  useEffect(() => {
    function receiveToast(event: Event): void {
      const options = (event as CustomEvent<ToastOptions>).detail;
      if (!options?.title?.trim() || !options.message?.trim()) return;

      const nextToast: ActiveToast = {
        ...options,
        id: ++sequence.current,
        duration: Math.max(0, options.duration ?? DEFAULT_DURATION),
        variant: options.variant ?? "success",
      };

      setToasts((prev) => [...prev.slice(-(MAX_TOASTS - 1)), nextToast]);
    }

    window.addEventListener("solokit-toast", receiveToast);
    return () => window.removeEventListener("solokit-toast", receiveToast);
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div className="toast-region">
      {toasts.map((toast) => (
        <ToastItem
          key={toast.id}
          onRemove={(id) =>
            setToasts((prev) => prev.filter((item) => item.id !== id))
          }
          toast={toast}
        />
      ))}
    </div>
  );
}