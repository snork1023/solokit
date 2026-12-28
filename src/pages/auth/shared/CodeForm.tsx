import { useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import OtpInput from "../../../components/OtpInput";
import PrimaryCTA from "../../../components/PrimaryCTA";
import { errorMessage, isInvalidOtp, showError } from "./authActions";
import { useCaptcha } from "./useCaptcha";
import type { AuthError } from "@supabase/supabase-js";

// 6-digit code entry with resend, shared by login, signup and password reset.
export default function CodeForm({
  submitLabel,
  resendLabel,
  onVerify,
  onVerified,
  onResend,
  footer,
}: {
  submitLabel: string;
  resendLabel: string;
  onVerify: (code: string) => Promise<void>;
  onVerified: () => Promise<void> | void;
  onResend: (captchaToken: string) => Promise<void>;
  footer: (busy: boolean) => ReactNode;
}): ReactElement {
  const captcha = useCaptcha();
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<"idle" | "error" | "success">("idle");
  const [busy, setBusy] = useState(false);
  const [captchaRequested, setCaptchaRequested] = useState(false);
  const [cooldown, setCooldown] = useState(60);
  const verifying = useRef(false);

  useEffect(() => {
    if (cooldown === 0) return;
    const timer = window.setTimeout(() => setCooldown((left) => Math.max(left - 1, 0)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function verify(value: string): Promise<void> {
    if (verifying.current || !/^\d{6}$/.test(value)) return;
    verifying.current = true;
    setBusy(true);
    try {
      await onVerify(value);
      setStatus("success");
      await new Promise<void>((resolve) => window.setTimeout(resolve, 600));
      await onVerified();
    } catch (caughtError) {
      if (isInvalidOtp(caughtError as AuthError)) {
        setStatus("error");
        setCode("");
      }
      showError(errorMessage(caughtError, "We couldn't verify that code. Check it and try again."));
    } finally {
      setBusy(false);
      verifying.current = false;
    }
  }

  async function resend(): Promise<void> {
    if (cooldown > 0 || busy) return;
    const token = captcha.requireToken();
    if (!token) return;
    setBusy(true);
    try {
      await onResend(token);
      setCode("");
      setStatus("idle");
      setCooldown(60);
    } catch (caughtError) {
      showError(errorMessage(caughtError, "We couldn't send a new code. Try again."));
    } finally {
      setBusy(false);
      setCaptchaRequested(false);
      captcha.reset();
    }
  }

  return (
    <form
      className="settings-form account-otp-form"
      onSubmit={(event) => {
        event.preventDefault();
        void verify(code);
      }}
    >
      <OtpInput
        disabled={busy}
        onChange={(value) => {
          setStatus("idle");
          setCode(value);
        }}
        onComplete={(value) => void verify(value)}
        status={status}
        value={code}
      />
      {captchaRequested && captcha.widget}
      <PrimaryCTA arrow={false} className="settings-button account-submit" disabled={busy} type="submit" variant="primary">
        {busy ? "Verifying..." : submitLabel}
      </PrimaryCTA>
      <PrimaryCTA
        arrow={false}
        className="settings-text-button otp-resend"
        disabled={busy || cooldown > 0 || (captchaRequested && !captcha.token)}
        onClick={() => {
          if (captchaRequested) void resend();
          else setCaptchaRequested(true);
        }}
        variant="ghost"
      >
        {cooldown > 0
          ? `${resendLabel} in ${cooldown}s`
          : !captchaRequested
            ? "Resend code"
            : captcha.token
              ? resendLabel
              : "Complete security check"}
      </PrimaryCTA>
      {footer(busy)}
    </form>
  );
}
