import { useEffect, useRef, useState, type ReactElement } from "react";
import { Outlet, useNavigate } from "react-router-dom";
import type { User } from "@supabase/supabase-js";
import { AccountAuthFormSkeleton } from "../../components/AccountLoadingSkeleton";
import PrimaryCTA from "../../components/PrimaryCTA";
import { supabase } from "../../lib/supabase";
import { AuthFlowContext, type MfaChallenge } from "./flow";
import { AUTH_PATHS } from "./paths";
import AuthCard from "./shared/AuthCard";
import { errorMessage, showError } from "./shared/authActions";
import { consumePendingGithub, saveLastProvider } from "./shared/authStorage";

export default function AuthLayout({ isSignup }: { isSignup: boolean }): ReactElement {
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const [checkingSession, setCheckingSession] = useState(true);
  const [email, setEmail] = useState("");
  const [recoveryVerified, setRecoveryVerified] = useState(false);
  const [mfaChallenge, setMfaChallenge] = useState<MfaChallenge | null>(null);
  const [retryUser, setRetryUser] = useState<User | null>(null);
  const [retrying, setRetrying] = useState(false);

  // Runs once per visit. The layout stays mounted between pages, so a session
  // created mid-flow (password reset, two-factor) doesn't trigger a redirect.
  useEffect(() => {
    let active = true;
    async function checkExistingSession(): Promise<void> {
      try {
        const { data, error } = await supabase.auth.getUser();
        if (!active) return;
        if (error && error.name !== "AuthSessionMissingError") {
          showError(error.message);
          return;
        }
        const githubCallback = consumePendingGithub();
        if (!data.user) return;
        if (githubCallback) saveLastProvider("github");
        navigateRef.current(AUTH_PATHS.onboarding, { replace: true });
      } catch (caughtError) {
        if (active) showError(errorMessage(caughtError, "We couldn't check your account. Try again."));
      } finally {
        if (active) setCheckingSession(false);
      }
    }
    void checkExistingSession();
    return () => {
      active = false;
    };
  }, []);

  async function continueSignIn(user: User): Promise<void> {
    const { data: assurance, error: assuranceError } =
      await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (assuranceError) throw assuranceError;
    if (assurance.nextLevel === "aal2" && assurance.currentLevel !== "aal2") {
      const { data: factors, error: factorsError } = await supabase.auth.mfa.listFactors();
      if (factorsError) throw factorsError;
      const factor = factors.totp.find((item) => item.status === "verified");
      if (!factor) throw new Error("A verified authenticator factor is required to continue.");
      const { data: challenge, error: challengeError } =
        await supabase.auth.mfa.challenge({ factorId: factor.id });
      if (challengeError) throw challengeError;
      setMfaChallenge({ challengeId: challenge.id, factorId: factor.id });
      setRetryUser(null);
      navigate(AUTH_PATHS.mfa, { replace: true });
      return;
    }
    navigate(AUTH_PATHS.onboarding, { replace: true });
  }

  async function finishSignIn(user: User): Promise<void> {
    try {
      await continueSignIn(user);
    } catch (caughtError) {
      setRetryUser(user);
      throw caughtError;
    }
  }

  if (checkingSession) {
    return <AccountAuthFormSkeleton mode={isSignup ? "signup" : "login"} />;
  }

  if (retryUser) {
    return (
      <AuthCard title="Continue to your account" intro="We couldn't load your account details." legal>
        <div className="settings-form">
          <PrimaryCTA
            arrow={false}
            className="settings-button account-submit"
            disabled={retrying}
            onClick={() => {
              setRetrying(true);
              void continueSignIn(retryUser)
                .catch(() => showError("We couldn't load your account. Try again."))
                .finally(() => setRetrying(false));
            }}
            variant="primary"
          >
            {retrying ? "Loading..." : "Try again"}
          </PrimaryCTA>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthFlowContext.Provider
      value={{ email, setEmail, recoveryVerified, setRecoveryVerified, mfaChallenge, finishSignIn }}
    >
      <Outlet />
    </AuthFlowContext.Provider>
  );
}
