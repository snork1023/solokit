import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  useVelocity,
} from "motion/react";
import "./switch.css";

export interface SwitchProps {
  checked?: boolean;
  defaultChecked?: boolean;
  onChange?: (checked: boolean) => void;
  label?: string;
  disabled?: boolean;
  trackColor?: string;
  trackOnColor?: string;
  thumbColor?: string;
  thumbOnColor?: string;
  width?: number;
  height?: number;
  radius?: number;
  speed?: number;
  stretch?: number;
  hoverScale?: number;
  colorDuration?: number;
  ariaLabel?: string;
  className?: string;
  id?: string;
}

interface Grip {
  id: number;
  grab: number | null;
  moved: boolean;
  startX: number;
  onAtPress: boolean;
  slop: number;
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const FLOW_SPRING = { stiffness: 320, damping: 40, mass: 0.6 };
const SWELL_SPRING = { stiffness: 520, damping: 34, mass: 0.6 };
const MAX_STRETCH = 0.4;
const STRETCH_SPEED = 600;
const TAP_SLOP = { fine: 4, coarse: 8 };

export default function Switch({
  checked,
  defaultChecked = false,
  onChange,
  label = "",
  disabled = false,
  trackColor = "var(--surface-muted)",
  trackOnColor = "var(--accent)",
  thumbColor = "var(--subtle)",
  thumbOnColor = "var(--surface)",
  width = 48,
  height = 26,
  radius = 13,
  speed = 100,
  stretch = 36,
  hoverScale = 1.035,
  colorDuration = 320,
  ariaLabel,
  className = "",
  id,
}: SwitchProps) {
  const reduce = useReducedMotion();
  const border = 1;
  const trackWidth = Math.max(0, width - border * 2);
  const trackHeight = Math.max(0, height - border * 2);
  const inset = Math.max(3, Math.round(trackHeight * 0.11));
  const thumb = Math.max(0, trackHeight - inset * 2);
  const min = inset;
  const max = trackWidth - inset - thumb;
  const mid = (min + max) / 2;
  const outerRadius = Math.min(radius, height / 2);
  const trackRadius = Math.min(Math.max(0, outerRadius - border), trackHeight / 2);
  const thumbRadius = Math.max(2, trackRadius - inset);
  const isControlled = checked !== undefined;
  const [inner, setInner] = useState(defaultChecked);
  const on = isControlled ? checked : inner;
  const [dragging, setDragging] = useState(false);
  const trackRef = useRef<HTMLSpanElement>(null);
  const grip = useRef<Grip | null>(null);
  const onRef = useRef(on);
  onRef.current = on;
  const skipClick = useRef(false);
  const autoId = useId();
  const buttonId = id ?? autoId;

  const x = useMotionValue(on ? max : min);
  const flow = useSpring(useVelocity(x), FLOW_SPRING);
  const swell = useSpring(1, SWELL_SPRING);
  const gain = reduce ? 0 : clamp(stretch, 0, 100) / 100;
  const stretchOf = (value: number): number =>
    1 + Math.min(MAX_STRETCH, Math.abs(value) / STRETCH_SPEED) * gain;
  const scaleX = useTransform([flow, swell], ([velocity, hover]: number[]) =>
    stretchOf(velocity) * hover,
  );
  const scaleY = useTransform([flow, swell], ([velocity, hover]: number[]) =>
    hover / stretchOf(velocity),
  );

  const commit = (next: boolean): void => {
    if (next === onRef.current) return;
    onRef.current = next;
    if (!isControlled) setInner(next);
    onChange?.(next);
  };

  useEffect(() => {
    if (dragging) return undefined;
    const target = on ? max : min;
    if (reduce) {
      x.jump(target);
      return undefined;
    }

    const speedFactor = clamp(speed, 10, 300) / 100;
    const controls = animate(x, target, {
      type: "spring",
      stiffness: 400 * speedFactor,
      damping: 21.5 * Math.sqrt(speedFactor),
      mass: 0.9,
      restDelta: 0.001,
      restSpeed: 0.01,
    });
    return () => controls.stop();
  }, [on, dragging, min, max, speed, reduce, x]);

  const localX = (clientX: number): number => {
    const element = trackRef.current;
    if (!element) return 0;
    const rect = element.getBoundingClientRect();
    const scale = rect.width / (element.offsetWidth || rect.width) || 1;
    return (clientX - rect.left) / scale;
  };

  const down = (event: PointerEvent<HTMLButtonElement>): void => {
    if (disabled || grip.current || event.button !== 0) return;
    grip.current = {
      id: event.pointerId,
      grab: null,
      moved: false,
      startX: event.clientX,
      onAtPress: onRef.current,
      slop: event.pointerType === "touch" ? TAP_SLOP.coarse : TAP_SLOP.fine,
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture can fail if the pointer was already released.
    }
    setDragging(true);
  };

  const move = (event: PointerEvent<HTMLButtonElement>): void => {
    const currentGrip = grip.current;
    if (!currentGrip || currentGrip.id !== event.pointerId) return;
    const position = localX(event.clientX);
    if (currentGrip.grab === null) {
      currentGrip.grab = position - x.get();
      return;
    }
    if (
      !currentGrip.moved &&
      Math.abs(event.clientX - currentGrip.startX) > currentGrip.slop
    ) {
      currentGrip.moved = true;
    }
    if (!currentGrip.moved) return;
    const nextX = clamp(position - currentGrip.grab, min, max);
    x.set(nextX);
    commit(nextX > mid);
  };

  const up = (
    event: { pointerId: number; currentTarget: HTMLButtonElement },
    cancelled: boolean,
  ): void => {
    const currentGrip = grip.current;
    if (!currentGrip || currentGrip.id !== event.pointerId) return;
    grip.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // The browser may release pointer capture before this handler runs.
    }
    if (cancelled) commit(currentGrip.onAtPress);
    else if (!currentGrip.moved) commit(!onRef.current);
    skipClick.current = true;
    window.setTimeout(() => {
      skipClick.current = false;
    }, 0);
    setDragging(false);
  };

  const click = (): void => {
    if (skipClick.current) {
      skipClick.current = false;
      return;
    }
    if (!disabled) commit(!onRef.current);
  };

  return (
    <span className={`squish-switch-root${className ? ` ${className}` : ""}`}>
      <button
        id={buttonId}
        type="button"
        role="switch"
        aria-checked={on}
        aria-disabled={disabled || undefined}
        aria-label={ariaLabel}
        className="squish-switch"
        data-on={on ? "" : undefined}
        data-held={dragging ? "" : undefined}
        disabled={disabled}
        style={
          {
            "--ss-w": `${width}px`,
            "--ss-h": `${height}px`,
            "--ss-thumb": `${thumb}px`,
            "--ss-outer-r": `${outerRadius}px`,
            "--ss-r": `${trackRadius}px`,
            "--ss-thumb-r": `${thumbRadius}px`,
            "--ss-track": trackColor,
            "--ss-track-on": trackOnColor,
            "--ss-thumb-color": thumbColor,
            "--ss-thumb-on": thumbOnColor,
            "--ss-fade": `${colorDuration}ms`,
          } as CSSProperties
        }
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={(event) => up(event, false)}
        onPointerCancel={(event) => up(event, true)}
        onPointerEnter={(event: PointerEvent<HTMLButtonElement>) => {
          if (event.pointerType === "mouse" && !disabled) swell.set(hoverScale);
        }}
        onPointerLeave={() => swell.set(1)}
        onKeyDown={(event: KeyboardEvent<HTMLButtonElement>) => {
          if (event.key === "Escape" && grip.current) {
            up(
              { pointerId: grip.current.id, currentTarget: event.currentTarget },
              true,
            );
          }
        }}
        onClick={click}
      >
        <span ref={trackRef} className="squish-switch__track">
          <motion.span
            aria-hidden="true"
            className="squish-switch__thumb"
            style={{ x, scaleX, scaleY }}
          />
        </span>
      </button>
      {label ? (
        <label htmlFor={buttonId} className="squish-switch__label">
          {label}
        </label>
      ) : null}
    </span>
  );
}
