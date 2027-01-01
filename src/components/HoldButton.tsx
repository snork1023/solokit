import { useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import PrimaryCTA from "./PrimaryCTA";
import "./hold-button.css";

const HOLD_MS = 2000;

export default function HoldButton({
  children,
  disabled = false,
  onConfirm,
}: {
  children: ReactNode;
  disabled?: boolean;
  onConfirm: () => void;
}): ReactElement {
  const [holding, setHolding] = useState(false);
  const [armed, setArmed] = useState(false);
  const confirm = useRef(onConfirm);

  useEffect(() => {
    confirm.current = onConfirm;
  }, [onConfirm]);

  useEffect(() => {
    if (disabled) {
      setHolding(false);
      setArmed(false);
    }
  }, [disabled]);

  useEffect(() => {
    if (!holding || disabled) return;
    const timer = window.setTimeout(() => {
      setHolding(false);
      confirm.current();
    }, HOLD_MS);
    const cancel = (): void => setHolding(false);
    window.addEventListener("blur", cancel);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("blur", cancel);
    };
  }, [holding, disabled]);

  return (
    <PrimaryCTA
      arrow={false}
      className={`settings-button hold-button${holding ? " is-holding" : ""}`}
      disabled={disabled}
      onBlur={() => {
        setHolding(false);
        setArmed(false);
      }}
      // Screen readers send a click with no key or pointer events, so they confirm with two activations.
      onClick={(event) => {
        if (event.detail !== 0) return;
        if (armed) confirm.current();
        setArmed(!armed);
      }}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key !== " " && event.key !== "Enter") return;
        event.preventDefault();
        if (!event.repeat) setHolding(true);
      }}
      onKeyUp={(event) => {
        if (event.key !== " " && event.key !== "Enter") return;
        event.preventDefault();
        setHolding(false);
      }}
      onPointerCancel={() => setHolding(false)}
      onPointerDown={(event) => {
        if (event.button === 0) setHolding(true);
      }}
      onPointerLeave={() => setHolding(false)}
      onPointerUp={() => setHolding(false)}
      variant="danger"
    >
      <span aria-hidden="true" className="hold-button-fill" />
      <span aria-live="polite" className="hold-button-text">
        {armed ? "Activate again to confirm" : holding ? "Keep holding..." : children}
      </span>
    </PrimaryCTA>
  );
}
