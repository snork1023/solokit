import { useRef, useState, type FormEvent, type ReactElement } from "react";
import { type User } from "@supabase/supabase-js";
import { Navigate, useNavigate } from "react-router-dom";
import PrimaryCTA from "../../components/PrimaryCTA";
import { supabase } from "../../lib/supabase";
import { useAuthFlow } from "./flow";
import { AUTH_PATHS } from "./paths";
import AuthCard from "./shared/AuthCard";
import CodeForm from "./shared/CodeForm";
import { errorMessage, sendLoginCode, showError, showSuccess } from "./shared/authActions";
import { rememberProvider } from "./shared/authStorage";
import { useCaptcha } from "./shared/useCaptcha";

// Request a code (login)

export function LoginCode(): ReactElement {
  return (
    <AuthCard title="Log in with a code" intro="We'll email you a sign-in code." legal>
      <EmailCodeForm isSignup={false} />
    </AuthCard>
  );
}

// Enter the code (login and signup)

export function VerifyCode({ isSignup = false }: { isSignup?: boolean }): ReactElement {
  const navigate = useNavigate();
  const { email, finishSignIn } = useAuthFlow();
  const verifiedUser = useRef<User | null>(null);
  const emailStep = isSignup ? AUTH_PATHS.signup : AUTH_PATHS.loginCode;

  if (!email) return <Navigate replace to={emailStep} />;

  async function verify(code: string): Promise<void> {
    const { data, error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code, type: "email" });
    if (error) throw error;
    if (!data.session) {
      throw new Error("The code was accepted but no sign-in session was created. Request a new code and try again.");
    }
    rememberProvider("otp");
    verifiedUser.current = data.session.user;
  }

  async function resend(captchaToken: string): Promise<void> {
    await sendLoginCode(email, captchaToken, isSignup);
    showSuccess(
      isSignup
        ? "A new verification code is on its way."
        : "If an account exists for this email, a new sign-in code is on its way.",
    );
  }

  return (
    <AuthCard
      title="Check your email"
      intro={
        isSignup ? (
          <>Enter the 6-digit code sent to <strong>{email}</strong>.</>
        ) : (
          <>If an account exists for <strong>{email}</strong>, enter its 6-digit code.</>
        )
      }
    >
      <CodeForm
        footer={(busy) => (
          <PrimaryCTA arrow={false} className="settings-text-button" disabled={busy} onClick={() => navigate(emailStep)} variant="ghost">
            Wrong email?
          </PrimaryCTA>
        )}
        onResend={resend}
        onVerified={async () => {
          if (verifiedUser.current) await finishSignIn(verifiedUser.current);
        }}
        onVerify={verify}
        resendLabel="Resend code"
        submitLabel="Continue"
      />
    </AuthCard>
  );
}

// Two-factor

export function Mfa(): ReactElement {
  const navigate = useNavigate();
  const { mfaChallenge } = useAuthFlow();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  if (!mfaChallenge) return <Navigate replace to={AUTH_PATHS.login} />;
  const challenge = mfaChallenge;

  async function verify(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.mfa.verify({
      challengeId: challenge.challengeId,
      factorId: challenge.factorId,
      code: code.replace(/\s/g, ""),
    });
    setBusy(false);
    if (error) return showError(error.message);
    navigate(AUTH_PATHS.onboarding, { replace: true });
  }

  return (
    <AuthCard title="Verify your identity" intro="Enter the code from your authenticator app.">
      <form className="settings-form" onSubmit={(event) => void verify(event)}>
        <label className="settings-field">
          <span>Authenticator code</span>
          <input
            autoComplete="one-time-code"
            autoFocus
            inputMode="numeric"
            maxLength={8}
            onChange={(event) => setCode(event.target.value.replace(/\s/g, ""))}
            pattern="[0-9]{6,8}"
            placeholder=" "
            required
            value={code}
          />
        </label>
        <PrimaryCTA arrow={false} className="settings-button account-submit" disabled={busy} type="submit" variant="primary">
          {busy ? "Verifying..." : "Continue"}
        </PrimaryCTA>
      </form>
    </AuthCard>
  );
}

// Send email code

export function EmailCodeForm({ isSignup }: { isSignup: boolean }): ReactElement {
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
      await sendLoginCode(email, token, isSignup);
      showSuccess(
        isSignup
          ? "Check your email for a verification code."
          : "If an account exists for this email, a sign-in code is on its way.",
      );
      navigate(isSignup ? AUTH_PATHS.signupVerify : AUTH_PATHS.loginVerify);
    } catch (caughtError) {
      showError(errorMessage(caughtError, "We couldn't send a sign-in code. Try again."));
    } finally {
      setBusy(false);
      captcha.reset();
    }
  }

  return (
    <form className="settings-form" onSubmit={(event) => void submit(event)}>
      <label className="settings-field">
        <span>Email address</span>
        <input autoComplete="email" onChange={(event) => setEmail(event.target.value)} placeholder=" " required type="email" value={email} />
      </label>
      {captcha.widget}
      <PrimaryCTA arrow={false} className="settings-button account-submit" disabled={busy || !captcha.token} type="submit" variant="primary">
        {busy ? "Sending code..." : "Continue"}
      </PrimaryCTA>
    </form>
  );
}
