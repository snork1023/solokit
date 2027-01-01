import { GripVertical } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useId, useRef, useState, type PointerEvent, type ReactElement } from "react";
import "./scrub.css";

type ScrubProps = {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
};

type DragState = {
  id: number;
  startX: number;
  previewValue: number;
  moved: boolean;
};

export function snapScrubValue(value: number, min: number, max: number, step: number): number {
  const decimals = (String(step).split(".")[1] ?? "").length;
  const bounded = Math.min(max, Math.max(min, value));
  const steps = Math.round((bounded - min) / step + 1e-9);
  return Number(Math.min(max, Math.max(min, min + steps * step)).toFixed(decimals));
}

export default function Scrub({ value, min, max, step, onChange }: ScrubProps): ReactElement {
  const decimals = (String(step).split(".")[1] ?? "").length;
  const format = (number: number) => number.toFixed(decimals);
  const [draft, setDraft] = useState(format(value));
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [preview, setPreview] = useState<number | null>(null);
  const valueRef = useRef(value);
  const drag = useRef<DragState | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const chipRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLSpanElement>(null);
  const cancelBlur = useRef(false);
  const skipClick = useRef(false);
  const inputId = useId();
  const errorId = useId();
  const reducedMotion = useReducedMotion();
  const fill = (((preview ?? value) - min) / (max - min)) * 100;

  useEffect(() => {
    if (drag.current) return;
    valueRef.current = value;
    setDraft(value.toFixed(decimals));
    setError("");
  }, [value, decimals]);

  function change(next: number): number {
    const bounded = snapScrubValue(next, min, max, step);
    setDraft(format(bounded));
    setError("");
    if (bounded !== valueRef.current) {
      valueRef.current = bounded;
      onChange(bounded);
    }
    return bounded;
  }

  function commitDraft(): void {
    const input = draft.trim();
    const number = Number(input);
    if (!input || !Number.isFinite(number) || number < min || number > max) {
      setError(`Enter a number from ${format(min)} to ${format(max)}.`);
      return;
    }
    change(number);
  }

  function startDrag(event: PointerEvent<HTMLDivElement>): void {
    if (event.button !== 0 || drag.current) return;
    if (document.activeElement === inputRef.current) {
      if (event.target === inputRef.current) return;
      inputRef.current?.blur();
    }
    if (event.pointerType === "mouse") event.preventDefault();
    drag.current = {
      id: event.pointerId,
      startX: event.clientX,
      previewValue: valueRef.current,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>): void {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    const distance = event.clientX - active.startX;
    if (!active.moved && Math.abs(distance) < 4) return;
    active.moved = true;
    setDragging(true);
    const bounds = trackRef.current?.getBoundingClientRect();
    if (!bounds || bounds.width <= 0) return;
    const position = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width));
    const next = min + position * (max - min);
    active.previewValue = next;
    setPreview(next);
    setDraft(next.toFixed(decimals + 1));
    setError("");
  }

  function endDrag(event: PointerEvent<HTMLDivElement>, cancelled: boolean): void {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    drag.current = null;
    setDragging(false);
    setPreview(null);
    if (cancelled) {
      setDraft(format(valueRef.current));
    } else if (active.moved) {
      change(active.previewValue);
      skipClick.current = true;
      window.setTimeout(() => { skipClick.current = false; }, 0);
    } else {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }

  useEffect(() => {
    if (!dragging) return;
    function cancelDrag(event: KeyboardEvent): void {
      const active = drag.current;
      if (event.key !== "Escape" || !active) return;
      drag.current = null;
      setDragging(false);
      setPreview(null);
      setDraft(format(valueRef.current));
      if (chipRef.current?.hasPointerCapture(active.id)) {
        chipRef.current.releasePointerCapture(active.id);
      }
    }
    window.addEventListener("keydown", cancelDrag);
    return () => window.removeEventListener("keydown", cancelDrag);
  });

  return (
    <div className="scrub">
      <div
        className="scrub__chip"
        data-dragging={dragging || undefined}
        onClickCapture={(event) => {
          if (skipClick.current) {
            event.preventDefault();
            skipClick.current = false;
          }
        }}
        onLostPointerCapture={(event) => endDrag(event, true)}
        onPointerCancel={(event) => endDrag(event, true)}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={(event) => endDrag(event, false)}
        ref={chipRef}
      >
        <span aria-hidden="true" className="scrub__track" ref={trackRef}>
          <motion.span
            animate={{ width: `${fill}%` }}
            className="scrub__fill"
            initial={false}
            transition={{ duration: dragging || reducedMotion ? 0 : 0.15 }}
          />
        </span>
        <label className="scrub__label" htmlFor={inputId}>
          <GripVertical aria-hidden="true" size={14} />
          Size
        </label>
        <input
          aria-describedby={error ? errorId : undefined}
          aria-invalid={Boolean(error)}
          aria-label="Text size scale"
          aria-valuetext={`${preview === null ? format(value) : preview.toFixed(decimals + 1)} times the default size`}
          className="scrub__input"
          id={inputId}
          inputMode="decimal"
          max={max}
          min={min}
          onBlur={() => {
            if (cancelBlur.current) cancelBlur.current = false;
            else commitDraft();
          }}
          onChange={(event) => { setDraft(event.target.value); setError(""); }}
          onFocus={(event) => event.currentTarget.select()}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
            if (event.key === "Escape") {
              cancelBlur.current = true;
              setDraft(format(valueRef.current));
              setError("");
              event.currentTarget.blur();
            }
            const increments: Record<string, number> = {
              ArrowUp: step, ArrowDown: -step, PageUp: step * 2, PageDown: -step * 2,
            };
            const increment = increments[event.key];
            if (increment !== undefined || event.key === "Home" || event.key === "End") {
              event.preventDefault();
              change(increment === undefined ? (event.key === "Home" ? min : max) : valueRef.current + increment * (event.shiftKey ? 2 : 1));
            }
          }}
          ref={inputRef}
          step={step}
          type="number"
          value={draft}
        />
      </div>
      {error && <p className="scrub__error" id={errorId} role="alert">{error}</p>}
    </div>
  );
}
