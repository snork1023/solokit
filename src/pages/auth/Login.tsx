import { useEffect, useState, type FormEvent, type ReactElement } from "react";
import { KeyRound, Mail, Pencil } from "lucide-react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import PrimaryCTA from "../../components/PrimaryCTA";
import { supabase } from "../../lib/supabase";
import { useAuthFlow } from "./flow";
import { EmailCodeForm } from "./Otp";
import { AUTH_PATHS } from "./paths";
import AuthCard from "./shared/AuthCard";
import { PasswordInput } from "./shared/PasswordFields";
import { errorMessage, showError, signInWithGithub } from "./shared/authActions";
import { rememberProvider, useLastProvider } from "./shared/authStorage";
import { useCaptcha } from "./shared/useCaptcha";

// ---- Log in ----

export function Login({ passwordStep = false }: { passwordStep?: boolean }): ReactElement {
  const navigate = useNavigate();
  const { email, setEmail, setRecoveryVerified, finishSignIn } = useAuthFlow();
  const captcha = useCaptcha();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const lastProvider = useLastProvider();

  // Both login routes share this component, so drop the password on the way back.
  useEffect(() => {
    if (!passwordStep) setPassword("");
  }, [passwordStep]);

  if (passwordStep && !email) return <Navigate replace to={AUTH_PATHS.login} />;

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!passwordStep) {
      navigate(AUTH_PATHS.loginPassword);
      return;
    }
    const token = captcha.requireToken();
    if (!token) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
        options: { captchaToken: token },
      });
      if (error) throw error;
      rememberProvider(null);
      await finishSignIn(data.user);
    } catch (caughtError) {
      showError(errorMessage(caughtError, "We couldn't complete that request. Try again."));
    } finally {
      setBusy(false);
      captcha.reset();
    }
  }

  async function signInWithPasskey(): Promise<void> {
    const token = captcha.requireToken();
    if (!token) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.auth.signInWithPasskey({
        options: { captchaToken: token },
      });
      if (error) throw error;
      if (!data?.user || !data.session) {
        throw new Error("We couldn't sign you in with that passkey. Try again.");
      }
      rememberProvider("passkey");
      await finishSignIn(data.user);
    } catch (caughtError) {
      showError(errorMessage(caughtError, "We couldn't sign you in with a passkey. Try again."));
    } finally {
      setBusy(false);
      captcha.reset();
    }
  }

  return (
    <AuthCard title="Log in" intro="Welcome back to SoloKit." legal>
      <div aria-label="Continue with a provider" className="oauth-actions">
        <GithubButton
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void signInWithGithub(false).finally(() => setBusy(false));
          }}
        />
        <PrimaryCTA
          arrow={false}
          className="settings-button auth-provider-button"
          disabled={busy}
          onClick={() => navigate(AUTH_PATHS.loginCode)}
          variant="secondary"
        >
          <Mail aria-hidden="true" className="auth-provider-icon" size={20} />
          <span className="auth-provider-text">Continue with OTP</span>
          {lastProvider === "otp" && <span className="auth-provider-badge">Last used</span>}
        </PrimaryCTA>
        <PrimaryCTA
          arrow={false}
          className="settings-button auth-provider-button"
          disabled={busy}
          onClick={() => void signInWithPasskey()}
          variant="secondary"
        >
          <KeyRound aria-hidden="true" className="auth-provider-icon" size={20} />
          <span className="auth-provider-text">Continue with passkey</span>
          {lastProvider === "passkey" && <span className="auth-provider-badge">Last used</span>}
        </PrimaryCTA>
      </div>
      <div aria-hidden="true" className="account-divider">
        <span>Or</span>
      </div>
      <form className="settings-form" onSubmit={(event) => void submit(event)}>
        <div className="settings-field">
          <div className="account-input-wrap">
            <input
              autoComplete="email"
              id="account-login-email"
              onChange={(event) => setEmail(event.target.value)}
              placeholder=" "
              readOnly={passwordStep}
              required
              type="email"
              value={email}
            />
            <label htmlFor="account-login-email">Email address</label>
            {passwordStep && (
              <PrimaryCTA
                aria-label="Edit email address"
                arrow={false}
                className="account-input-action"
                disabled={busy}
                onClick={() => navigate(AUTH_PATHS.login)}
                title="Edit email address"
                variant="ghost"
              >
                <Pencil aria-hidden="true" size={17} />
              </PrimaryCTA>
            )}
          </div>
        </div>
        {passwordStep && (
          <PasswordInput
            autoComplete="current-password"
            disabled={busy}
            headingAction={
              <PrimaryCTA
                arrow={false}
                className="settings-text-button account-forgot-password"
                disabled={busy}
                onClick={() => {
                  setRecoveryVerified(false);
                  navigate(AUTH_PATHS.reset);
                }}
                variant="ghost"
              >
                Forgot password?
              </PrimaryCTA>
            }
            id="account-login-password"
            label="Password"
            onChange={setPassword}
            value={password}
          />
        )}
        {captcha.widget}
        <PrimaryCTA
          arrow={false}
          className="settings-button account-submit"
          disabled={busy || (passwordStep && !captcha.token)}
          type="submit"
          variant="primary"
        >
          {busy ? "Logging in..." : passwordStep ? "Log in" : "Continue"}
        </PrimaryCTA>
      </form>
      <p className="account-switch">
        {"Don't have an account? "}
        <Link to={AUTH_PATHS.signup}>Create your account</Link>
      </p>
    </AuthCard>
  );
}

// ---- Sign up ----

export function Signup(): ReactElement {
  const [busy, setBusy] = useState(false);

  return (
    <AuthCard title="Create your account" intro="Create your SoloKit account." legal>
      <div aria-label="Continue with a provider" className="oauth-actions">
        <GithubButton
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void signInWithGithub(true).finally(() => setBusy(false));
          }}
        />
      </div>
      <div aria-hidden="true" className="account-divider">
        <span>Or</span>
      </div>
      <EmailCodeForm isSignup />
      <p className="account-switch">
        {"Already have an account? "}
        <Link to={AUTH_PATHS.login}>Log in</Link>
      </p>
    </AuthCard>
  );
}

// ---- GitHub button ----

function GithubButton({
  disabled,
  onClick,
}: {
  disabled: boolean;
  onClick: () => void;
}): ReactElement {
  const lastProvider = useLastProvider();

  return (
    <PrimaryCTA
      arrow={false}
      className="settings-button auth-provider-button"
      disabled={disabled}
      onClick={onClick}
      variant="secondary"
    >
      <svg
        aria-hidden="true"
        className="auth-provider-icon"
        fill="currentColor"
        height="20"
        viewBox="-1 -1 26 26"
        width="20"
      >
        <path d="M12 .9a11.1 11.1 0 0 0-3.51 21.63c.56.1.76-.24.76-.54v-2.1c-3.1.67-3.76-1.32-3.76-1.32-.5-1.28-1.24-1.62-1.24-1.62-1.01-.7.08-.69.08-.69 1.12.08 1.71 1.15 1.71 1.15 1 .1.76 2.24 2.6 1.68.1-.73.39-1.23.7-1.52-2.48-.28-5.09-1.24-5.09-5.52 0-1.22.44-2.22 1.15-3-.12-.28-.5-1.42.11-2.96 0 0 .94-.3 3.05 1.15a10.6 10.6 0 0 1 5.55 0c2.11-1.45 3.04-1.15 3.04-1.15.61 1.54.23 2.68.11 2.96.72.78 1.15 1.78 1.15 3 0 4.29-2.61 5.23-5.1 5.51.4.35.75 1.03.75 2.08v3.08c0 .3.2.65.77.54A11.1 11.1 0 0 0 12 .9Z" />
      </svg>
      <span className="auth-provider-text">Continue with GitHub</span>
      {lastProvider === "github" && <span className="auth-provider-badge">Last used</span>}
    </PrimaryCTA>
  );
}
