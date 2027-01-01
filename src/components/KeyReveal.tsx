import { useEffect, useState } from "react";
import { Check, Copy, Eye, EyeOff, KeyRound } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import "./key-reveal.css";

export default function KeyReveal({ value, label }: { value: string; label: string }) {
  const [visible, setVisible] = useState(false);
  const [message, setMessage] = useState("");
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    setVisible(false);
    setMessage("");
    const hide = () => setVisible(false);
    window.addEventListener("blur", hide);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("blur", hide);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [value]);

  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(() => setVisible(false), 5000);
    return () => window.clearTimeout(timer);
  }, [visible]);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(""), 3000);
    return () => window.clearTimeout(timer);
  }, [message]);

  async function copy(): Promise<void> {
    setMessage("");
    try {
      await navigator.clipboard.writeText(value);
      setMessage("Copied");
    } catch {
      setMessage("Copy failed. Reveal the key and enter it manually.");
    }
  }

  const chars = Array.from(value);
  const start = Math.min(3, Math.max(0, chars.length - 1));
  const end = Math.max(start + 1, chars.length - 4);
  return (
    <div className="key-reveal">
      <KeyRound aria-hidden="true" size={18} />
      <span aria-hidden="true" className="key-reveal__text">
        {chars.map((char, index) => {
          const masked = index >= start && index < end;
          return (
            <motion.span
              animate={{ opacity: 1, y: 0 }}
              initial={reduceMotion ? false : { opacity: 0, y: 4 }}
              key={`${index}-${visible}`}
              transition={{ duration: reduceMotion ? 0 : 0.15, delay: reduceMotion ? 0 : Math.min(index * 0.016, 0.3) }}
            >
              {masked && !visible ? "•" : char}
            </motion.span>
          );
        })}
      </span>
      <span className="key-reveal__sr">{visible ? `${label}: ${value}` : `${label} hidden`}</span>
      <button
        aria-label={`${visible ? "Hide" : "Reveal"} ${label}`}
        aria-pressed={visible}
        className="key-reveal__button"
        onClick={() => setVisible((current) => !current)}
        type="button"
      >
        {visible ? <EyeOff aria-hidden="true" size={18} /> : <Eye aria-hidden="true" size={18} />}
      </button>
      <button aria-label={`Copy ${label}`} className="key-reveal__button" onClick={() => void copy()} type="button">
        {message === "Copied" ? <Check aria-hidden="true" size={18} /> : <Copy aria-hidden="true" size={18} />}
      </button>
      <span className="key-reveal__feedback" role="status">{message}</span>
    </div>
  );
}
