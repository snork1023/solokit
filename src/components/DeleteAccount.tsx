import { useEffect, useRef, useState, type FormEvent, type ReactElement } from "react";
import { supabase } from "../lib/supabase";
import { showSuccess } from "../pages/auth/shared/authActions";
import { useCaptcha } from "../pages/auth/shared/useCaptcha";
import HoldButton from "./HoldButton";
import OtpInput from "./OtpInput";
import PrimaryCTA from "./PrimaryCTA";

const RESEND_SECONDS = 60;

export default function DeleteAccount({
  email,
  onDeleted,
}: {
  email: string;
  onDeleted: () => void;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [code, setCode] = useState("");
  const [codeRejected, setCodeRejected] = useState(false);
  const [busy, setBusy] = useState<"" | "sending" | "deleting">("");
  const [error, setError] = useState("");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const captcha = useCaptcha();
  const needsCaptcha = !codeSent || resending;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (open && dialog && !dialog.open) dialog.showModal();
  }, [open]);

  useEffect(() => {
    if (cooldown === 0) return;
    const timer = window.setTimeout(() => setCooldown((left) => left - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  function closeDialog(): void {
    if (!busy) dialogRef.current?.close();
  }

  async function sendCode(): Promise<void> {
    const captchaToken = captcha.requireToken();
    if (!captchaToken) return;
    setBusy("sending");
    setError("");
    try {
      const { error: sendError } = await supabase.auth.signInWithOtp({
        email,
        options: { captchaToken, shouldCreateUser: false },
      });
      if (sendError) throw sendError;
      setCodeSent(true);
      setResending(false);
      setCode("");
      setCodeRejected(false);
      setCooldown(RESEND_SECONDS);
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "We couldn't send the code. Try again.");
    } finally {
      setBusy("");
      captcha.reset();
    }
  }

  async function deleteAccount(): Promise<void> {
    setBusy("deleting");
    setError("");
    try {
      const { data, error: deleteError } = await supabase.functions.invoke<{ message?: string }>("delete-account", {
        body: { code },
      });
      if (deleteError) {
        let detail = deleteError.message;
        if (deleteError.context instanceof Response) {
          try {
            const body: unknown = await deleteError.context.clone().json();
            if (typeof body === "object" && body !== null) {
              if ("error" in body && typeof body.error === "string") detail = body.error;
              if ("code" in body && body.code === "invalid_code") setCodeRejected(true);
            }
          } catch (parseError) {
            console.error("Could not read the account deletion error response.", parseError);
          }
        }
        setError(`Account deletion could not be confirmed: ${detail}`);
        return;
      }
      if (data?.message !== "Account and profile photo deleted.") {
        setError("Account deletion could not be confirmed. Try signing in again or contact support.");
        return;
      }
      const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
      if (signOutError) {
        setError(`Your account was deleted, but this device could not sign out: ${signOutError.message}`);
        return;
      }
      onDeleted();
      showSuccess("Your account was deleted.");
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Account deletion could not be confirmed. Try again.");
    } finally {
      setBusy("");
    }
  }

  return (
    <>
      <section className="settings-panel settings-delete-panel">
        <div className="settings-panel-heading">
          <h3>Delete account</h3>
          <p>Permanently remove your account and profile.</p>
        </div>
        <PrimaryCTA arrow={false} className="settings-button" disabled={Boolean(busy)} onClick={() => setOpen(true)} variant="danger">
          Delete account
        </PrimaryCTA>
      </section>
      <dialog
        aria-describedby="delete-account-description"
        aria-labelledby="delete-account-title"
        className="settings-dialog settings-delete-dialog"
        onCancel={(event) => { if (busy) event.preventDefault(); }}
        onClose={() => {
          setOpen(false);
          setCodeSent(false);
          setResending(false);
          setCode("");
          setCodeRejected(false);
          setError("");
          captcha.reset();
        }}
        ref={dialogRef}
      >
        <div className="settings-dialog-heading">
          <h2 id="delete-account-title">Delete account</h2>
        </div>
        <p className="settings-dialog-description" id="delete-account-description">
          This permanently removes your account and profile. This cannot be undone.
        </p>
        {error && <p className="settings-delete-error" role="alert">{error}</p>}
        <form
          className="settings-form"
          onSubmit={(event: FormEvent<HTMLFormElement>) => {
            event.preventDefault();
            if (needsCaptcha) void sendCode();
          }}
        >
          <p className="settings-dialog-description">
            {!email
              ? "Add an email address to your account before deleting it."
              : codeSent
                ? `Enter the 6-digit code sent to ${email}, then press and hold the delete button for 2 seconds.`
                : `We will email a 6-digit code to ${email} to confirm it's you.`}
          </p>
          {open && codeSent && (
            <OtpInput
              disabled={Boolean(busy)}
              onChange={(value) => {
                setCodeRejected(false);
                setCode(value);
              }}
              onComplete={() => setError("")}
              status={codeRejected ? "error" : "idle"}
              value={code}
            />
          )}
          {open && email && needsCaptcha && captcha.widget}
          {codeSent && (
            <PrimaryCTA
              arrow={false}
              className="settings-text-button otp-resend"
              disabled={Boolean(busy) || cooldown > 0 || (resending && !captcha.token)}
              onClick={() => {
                if (resending) void sendCode();
                else setResending(true);
              }}
              variant="ghost"
            >
              {busy === "sending"
                ? "Sending..."
                : cooldown > 0
                  ? `Resend code in ${cooldown}s`
                  : resending && !captcha.token
                    ? "Complete security check"
                    : resending ? "Send new code" : "Resend code"}
            </PrimaryCTA>
          )}
          <div className="settings-dialog-actions">
            <PrimaryCTA arrow={false} className="settings-button" disabled={Boolean(busy)} onClick={closeDialog} type="button" variant="ghost">Cancel</PrimaryCTA>
            {codeSent ? (
              <HoldButton disabled={Boolean(busy) || codeRejected || code.length !== 6} onConfirm={() => void deleteAccount()}>
                {busy === "deleting" ? "Deleting..." : "Hold to delete account"}
              </HoldButton>
            ) : (
              <PrimaryCTA arrow={false} className="settings-button" disabled={Boolean(busy) || !email || !captcha.token} type="submit" variant="danger">
                {busy === "sending" ? "Sending..." : "Email me a code"}
              </PrimaryCTA>
            )}
          </div>
        </form>
      </dialog>
    </>
  );
}
