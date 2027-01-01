import { useEffect, useState, type FormEvent, type ReactElement } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import AccountLoadingSkeleton from "../../components/AccountLoadingSkeleton";
import PrimaryCTA from "../../components/PrimaryCTA";
import { supabase } from "../../lib/supabase";
import { useAuthFlow } from "./flow";
import { AUTH_PATHS } from "./paths";
import AuthCard from "./shared/AuthCard";
import CodeForm from "./shared/CodeForm";
import { NewPasswordForm } from "./shared/PasswordFields";
import { StatusMessage } from "./shared/StatusMessage";
import { errorMessage, sendRecoveryCode, showError, showSuccess } from "./shared/authActions";
import { rememberProvider, saveLastProvider, setPendingGithub } from "./shared/authStorage";
import { useCaptcha } from "./shared/useCaptcha";

// ---- 1. Enter email ----

export function ResetEmail(): ReactElement {
  const navigate = useNavigate();
  const { email, setEmail } = useAuthFlow();
  const captcha = useCaptcha();
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const token = captcha.requireToken();
    if (!token) return;
    setBusy(true);
    try {
      await sendRecoveryCode(email, token);
      showSuccess("If an account exists for this email, a recovery code is on its way.");
      navigate(AUTH_PATHS.resetVerify);
    } catch (caughtError) {
      showError(errorMessage(caughtError, "We couldn't send a password reset link. Try again."));
    } finally {
      setBusy(false);
      captcha.reset();
    }
  }

  return (
    <AuthCard title="Reset password" intro="Enter the email address for your account.">
      <form className="settings-form" onSubmit={(event) => void submit(event)}>
        <label className="settings-field">
          <span>Email address</span>
          <input autoComplete="email" autoFocus onChange={(event) => setEmail(event.target.value)} placeholder=" " required type="email" value={email} />
        </label>
        {captcha.widget}
        <PrimaryCTA arrow={false} className="settings-button account-submit" disabled={busy || !captcha.token} type="submit" variant="primary">
          {busy ? "Sending code..." : "Send recovery code"}
        </PrimaryCTA>
        <p className="account-flow-link">
          Remembered your password?{" "}
          <PrimaryCTA
            arrow={false}
            className="settings-text-button"
            disabled={busy}
            onClick={() => navigate(AUTH_PATHS.loginPassword)}
            variant="ghost"
          >
            Log in
          </PrimaryCTA>
        </p>
      </form>
    </AuthCard>
  );
}

// ---- 2. Enter code ----

export function ResetCode(): ReactElement {
  const navigate = useNavigate();
  const { email, setRecoveryVerified } = useAuthFlow();

  if (!email) return <Navigate replace to={AUTH_PATHS.reset} />;

  async function verify(code: string): Promise<void> {
    const { data, error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code, type: "recovery" });
    if (error) throw error;
    if (!data.session) {
      throw new Error("The recovery code could not be verified. Request a new code and try again.");
    }
    rememberProvider(null);
  }

  async function resend(captchaToken: string): Promise<void> {
    await sendRecoveryCode(email, captchaToken);
    showSuccess("If an account exists for this email, a new recovery code is on its way.");
  }

  return (
    <AuthCard
      title="Check your email"
      intro={<>If an account exists for <strong>{email}</strong>, enter the code sent to your email.</>}
    >
      <CodeForm
        footer={(busy) => (
          <p className="account-flow-link">
            Wrong email?{" "}
            <PrimaryCTA arrow={false} className="settings-text-button" disabled={busy} onClick={() => navigate(AUTH_PATHS.reset)} variant="ghost">
              Change email
            </PrimaryCTA>
          </p>
        )}
        onResend={resend}
        onVerified={() => {
          setRecoveryVerified(true);
          navigate(AUTH_PATHS.resetPassword, { replace: true });
        }}
        onVerify={verify}
        resendLabel="Send another code"
        submitLabel="Verify recovery code"
      />
    </AuthCard>
  );
}

// ---- 3. New password ----

export function ResetNewPassword(): ReactElement {
  const navigate = useNavigate();
  const { recoveryVerified } = useAuthFlow();

  if (!recoveryVerified) return <Navigate replace to={AUTH_PATHS.reset} />;

  return (
    <AuthCard title="New password" intro="Choose a password you have not used before.">
      <NewPasswordForm idPrefix="recovery" onDone={() => navigate(AUTH_PATHS.resetDone, { replace: true })} />
    </AuthCard>
  );
}

// ---- 4. Done ----

export function ResetDone(): ReactElement {
  const { recoveryVerified } = useAuthFlow();

  if (!recoveryVerified) return <Navigate replace to={AUTH_PATHS.reset} />;

  return (
    <AuthCard title="Password updated" intro="Your password has been changed.">
      <PrimaryCTA className="account-submit" to={AUTH_PATHS.onboarding}>
        Continue to SoloKit
      </PrimaryCTA>
    </AuthCard>
  );
}

// ---- Reset from an emailed link ----

export function ResetLink(): ReactElement {
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function preparePasswordReset(): Promise<void> {
      try {
        const searchParams = new URLSearchParams(window.location.search);
        const tokenHash = searchParams.get("token_hash");
        const hashParams = new URLSearchParams(
          window.location.hash.replace(/^#/, ""),
        );
        const isRecoveryLink = hashParams.get("type") === "recovery";
        let expectedAccessToken: string | null = null;
        let expectedRefreshToken: string | null = null;

        if (tokenHash) {
          const { data, error: verifyError } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: "recovery",
          });
          if (verifyError) throw verifyError;
          expectedAccessToken = data.session?.access_token ?? null;
          expectedRefreshToken = data.session?.refresh_token ?? null;
        } else if (isRecoveryLink) {
          expectedAccessToken = hashParams.get("access_token");
          expectedRefreshToken = hashParams.get("refresh_token");
          if (!expectedAccessToken || !expectedRefreshToken) {
            throw new Error(
              "This password reset link is invalid or has expired. Request a new one to continue.",
            );
          }
        } else {
          throw new Error(
            "This password reset link is invalid or has expired. Request a new one to continue.",
          );
        }

        const { data, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        if (
          !data.session ||
          !expectedAccessToken ||
          !expectedRefreshToken ||
          data.session.access_token !== expectedAccessToken ||
          data.session.refresh_token !== expectedRefreshToken
        ) {
          throw new Error(
            "This password reset link is invalid or has expired. Request a new one to continue.",
          );
        }

        if (active) {
          setPendingGithub(false);
          saveLastProvider(null);
          setReady(true);
        }
      } catch (caughtError) {
        if (active) {
          setError(
            caughtError instanceof Error
              ? caughtError.message
              : "We couldn't verify this password reset link. Request a new one to continue.",
          );
        }
      } finally {
        if (active) {
          window.history.replaceState(
            window.history.state,
            "",
            window.location.pathname,
          );
          setLoading(false);
        }
      }
    }

    void preparePasswordReset();
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return <AccountLoadingSkeleton label="Verifying password reset link..." variant="reset" />;
  }

  return (
    <main className="account-page page-width">
      <section aria-labelledby="reset-password-title" className="account-card">
        <p className="eyebrow">SOLOKIT ACCOUNT</p>
        <h1 id="reset-password-title">
          {completed ? "Password updated." : "Choose a new password."}
        </h1>
        <p className="account-intro">
          {completed
            ? "Your password has been changed. Continue to SoloKit with your account."
            : "Create a new password to get back into your account."}
        </p>

        {completed ? (
          <PrimaryCTA className="account-submit" to={AUTH_PATHS.onboarding}>
            Continue to SoloKit
          </PrimaryCTA>
        ) : ready ? (
          <NewPasswordForm idPrefix="reset" onDone={() => setCompleted(true)} />
        ) : (
          <>
            <StatusMessage error={error} />
            <PrimaryCTA
              className="account-submit"
              to={AUTH_PATHS.reset}
              variant="secondary"
            >
              Request a new reset link
            </PrimaryCTA>
          </>
        )}
      </section>
    </main>
  );
}
