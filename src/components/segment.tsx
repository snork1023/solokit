import { useEffect, useLayoutEffect, useRef, type PointerEvent, type ReactElement } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import "./segment.css";

type SegmentOption<Value extends string> = {
  value: Value;
  label: string;
};

type SegmentProps<Value extends string> = {
  name: string;
  options: readonly SegmentOption<Value>[];
  value: Value;
  onChange: (value: Value) => void;
};

export default function Segment<Value extends string>({
  name,
  options,
  value,
  onChange,
}: SegmentProps<Value>): ReactElement {
  const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value));
  const slotWidth = 100 / options.length;
  const left = useMotionValue(selectedIndex * slotWidth);
  const right = useMotionValue((selectedIndex + 1) * slotWidth);
  const thumbLeft = useTransform(left, (edge) => `${edge}%`);
  const thumbWidth = useTransform(() => `${Math.max(0, right.get() - left.get())}%`);
  const reduceMotion = useReducedMotion();
  const previous = useRef({ index: selectedIndex, count: options.length });
  const handoff = useRef<ReturnType<typeof setTimeout> | null>(null);
  const generation = useRef(0);
  const drag = useRef<{ id: number; startX: number; startLeft: number; moved: boolean } | null>(null);
  const skipClick = useRef(false);

  function stopAnimation(): void {
    if (handoff.current !== null) clearTimeout(handoff.current);
    handoff.current = null;
    generation.current += 1;
    left.stop();
    right.stop();
  }

  function land(index: number, squash: boolean): void {
    stopAnimation();
    const targetLeft = index * slotWidth;
    const targetRight = targetLeft + slotWidth;
    if (reduceMotion) {
      left.jump(targetLeft);
      right.jump(targetRight);
      return;
    }

    const direction = Math.sign(targetLeft + targetRight - left.get() - right.get()) || 1;
    const lead = direction > 0 ? right : left;
    const trail = direction > 0 ? left : right;
    const leadTarget = direction > 0 ? targetRight : targetLeft;
    const trailTarget = direction > 0 ? targetLeft : targetRight;
    const currentGeneration = generation.current;
    const overshoot = squash ? Math.min(slotWidth * 0.1, 1) * direction : 0;
    void animate(lead, leadTarget, { type: "spring", duration: 0.3, bounce: 0 });
    void animate(trail, trailTarget + overshoot, { type: "spring", duration: 0.3, bounce: 0 }).then(() => {
      if (generation.current === currentGeneration && overshoot !== 0) {
        void animate(trail, trailTarget, { type: "spring", duration: 0.16, bounce: 0 });
      }
    });
  }

  useLayoutEffect(() => {
    const old = previous.current;
    previous.current = { index: selectedIndex, count: options.length };
    if (old.count !== options.length || reduceMotion) {
      stopAnimation();
      left.jump(selectedIndex * slotWidth);
      right.jump((selectedIndex + 1) * slotWidth);
    } else if (old.index !== selectedIndex) {
      stopAnimation();
      const targetLeft = selectedIndex * slotWidth;
      const targetRight = targetLeft + slotWidth;
      void animate(left, Math.min(left.get(), targetLeft), { duration: 0.19, ease: [0.23, 1, 0.32, 1] });
      void animate(right, Math.max(right.get(), targetRight), { duration: 0.19, ease: [0.23, 1, 0.32, 1] });
      handoff.current = setTimeout(() => land(selectedIndex, true), 105);
    }
  }, [selectedIndex, options.length, reduceMotion, slotWidth]);

  useEffect(() => () => {
    stopAnimation();
  }, [left, right]);

  function handlePointerDown(event: PointerEvent<HTMLDivElement>): void {
    if (event.button !== 0 || !(event.target instanceof HTMLInputElement) || !event.target.checked) return;
    drag.current = { id: event.pointerId, startX: event.clientX, startLeft: left.get(), moved: false };
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>): void {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    if (!active.moved && Math.abs(event.clientX - active.startX) < 6) return;
    if (!active.moved) {
      active.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      stopAnimation();
      active.startLeft = left.get();
    }
    const width = event.currentTarget.clientWidth - 8;
    if (width <= 0) return;
    const position = active.startLeft + ((event.clientX - active.startX) / width) * 100;
    const maxLeft = 100 - slotWidth;
    const clamped = Math.max(0, Math.min(maxLeft, position));
    const over = Math.abs(position - clamped);
    const compression = reduceMotion ? 0 : (over * slotWidth * 0.55) / (slotWidth + 0.55 * over);
    left.set(clamped + (position > maxLeft ? compression : 0));
    right.set(clamped + slotWidth - (position < 0 ? compression : 0));
  }

  function finishDrag(event: PointerEvent<HTMLDivElement>, cancelled: boolean): void {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    drag.current = null;
    if (active.moved) {
      skipClick.current = true;
      window.setTimeout(() => { skipClick.current = false; }, 0);
      const index = cancelled
        ? selectedIndex
        : Math.max(0, Math.min(options.length - 1, Math.round(((left.get() + right.get()) / 2 - slotWidth / 2) / slotWidth)));
      land(index, !cancelled);
      if (!cancelled) {
        previous.current = { index, count: options.length };
        if (index !== selectedIndex) onChange(options[index].value);
        event.currentTarget.querySelectorAll<HTMLInputElement>("input")[index]?.focus();
      }
    }
  }

  return (
    <div
      className="segment"
      onClickCapture={(event) => {
        if (skipClick.current) {
          event.preventDefault();
          event.stopPropagation();
          skipClick.current = false;
        }
      }}
      onLostPointerCapture={(event) => finishDrag(event, true)}
      onPointerCancel={(event) => finishDrag(event, true)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(event) => finishDrag(event, false)}
    >
      <span aria-hidden="true" className="segment__thumb-track">
        <motion.span className="segment__thumb" style={{ left: thumbLeft, width: thumbWidth }} />
      </span>
      {options.map((option) => (
        <label className="segment__option" key={option.value}>
          <input
            checked={value === option.value}
            name={name}
            onChange={() => onChange(option.value)}
            type="radio"
            value={option.value}
          />
          <span className="segment__label">{option.label}</span>
        </label>
      ))}
    </div>
  );
}
