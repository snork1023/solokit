import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type CSSProperties,
  type ReactElement,
} from "react";
import "./OtpInput.css";

type OtpInputProps = {
  disabled?: boolean;
  onChange: (value: string) => void;
  onComplete: (value: string) => void;
  status?: "idle" | "error" | "success";
  value: string;
};

const LENGTH = 6;
const STAGGER_MS = 20;
const SHAKE_HOLD_MS = 180;
const CLEAR_AFTER_MS = 580; // hold + stagger + fade out

const toDigits = (text: string): string => text.replace(/\D/g, "").slice(0, LENGTH);

export default function OtpInput({
  disabled = false,
  onChange,
  onComplete,
  status = "idle",
  value,
}: OtpInputProps): ReactElement {
  const code = toDigits(value);
  const inputRef = useRef<HTMLInputElement>(null);

  // First slot touched by the latest edit, so the stagger starts there.
  const [editStart, setEditStart] = useState(0);

  // Remembers removed digits so they can fade out instead of vanishing.
  const [memory, setMemory] = useState(code);
  const held = Array.from({ length: LENGTH }, (_, i) => code[i] ?? memory[i] ?? " ").join("");
  if (held !== memory) setMemory(held);

  // True once a rejected code has been cleared; resets when status leaves "error".
  const [cleared, setCleared] = useState(false);
  if (status !== "error" && cleared) setCleared(false);
  const draining = status === "error" && !cleared;

  // Keeps the timer below from restarting when the parent passes a new onChange.
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (status !== "error") return;
    const timer = window.setTimeout(() => {
      setCleared(true);
      onChangeRef.current("");
    }, CLEAR_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [status]);

  useEffect(() => {
    if (status === "error" && !disabled) inputRef.current?.focus();
  }, [status, disabled]);

  const locked = draining || status === "success";

  function commit(next: string): void {
    if (locked || next === code) return;
    setEditStart(Math.min(code.length, next.length));
    onChange(next);
    if (next.length === LENGTH) onComplete(next);
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>): void {
    commit(toDigits(event.target.value));
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>): void {
    event.preventDefault();
    const pasted = toDigits(event.clipboardData.getData("text"));
    if (!pasted) return;
    // A full code replaces everything; a partial one is appended.
    commit(pasted.length === LENGTH ? pasted : toDigits(code + pasted));
  }

  return (
    <fieldset className={`otp is-${status}`} disabled={disabled}>
      <div className="otp-box">
        <input
          aria-invalid={status === "error" || undefined}
          aria-label={`${LENGTH}-digit verification code`}
          autoComplete="one-time-code"
          autoFocus
          className="otp-input"
          inputMode="numeric"
          onChange={handleChange}
          onPaste={handlePaste}
          // The visible caret is always after the last digit, so keep the real one there.
          onSelect={(event) => {
            const input = event.currentTarget;
            const end = input.value.length;
            if (input.selectionStart !== end) input.setSelectionRange(end, end);
          }}
          pattern={`[0-9]{${LENGTH}}`}
          readOnly={locked}
          ref={inputRef}
          required
          type="text"
          value={code}
        />

        <div aria-hidden="true" className="otp-slots">
          {Array.from({ length: LENGTH }, (_, i) => {
            const filled = i < code.length && !draining;
            const active = !locked && i === code.length;
            const delay = draining
              ? SHAKE_HOLD_MS + (LENGTH - 1 - i) * STAGGER_MS
              : Math.max(i - editStart, 0) * STAGGER_MS;

            return (
              <span
                className={`otp-slot${filled ? " is-filled" : ""}${active ? " is-active" : ""}`}
                key={i}
                style={{ "--otp-delay": `${delay}ms` } as CSSProperties}
              >
                <span className="otp-digit">{held[i]}</span>
              </span>
            );
          })}
        </div>

        <span aria-hidden="true" className="otp-success">
          <svg viewBox="0 0 24 24">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>
      </div>

      <span className="otp-sr" role="status">
        {status === "success" && "Code verified"}
        {status === "error" && "Code rejected. Try again."}
      </span>
    </fieldset>
  );
}