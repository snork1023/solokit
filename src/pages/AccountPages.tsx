import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactElement,
} from "react";
import {
  Link,
  Navigate,
  NavLink,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import type { User, UserIdentity } from "@supabase/supabase-js";
import AccountLoadingSkeleton from "../components/AccountLoadingSkeleton";
import EmailOtpInput from "../components/EmailOtpInput";
import PrimaryCTA from "../components/PrimaryCTA";
import Switch from "../components/Switch";
import { supabase } from "../lib/supabase";
import { showToast } from "../lib/toast";
import type { Profile } from "../types/database";

type SettingsPath = "profile" | "billing" | "appearance" | "danger";
type PasswordRequirement = {
  id: string;
  label: string;
  met: boolean;
};
type AppearanceSettings = {
  theme: "light" | "dark" | "system";
  density: "normal" | "compact" | "simple";
  textScale: "normal" | "large";
  aiEnabled: boolean;
};

const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY;

type TurnstileTheme = "light" | "dark";

function getTurnstileTheme(): TurnstileTheme {
  const selectedTheme = document.documentElement.dataset.theme;
  if (selectedTheme === "light" || selectedTheme === "dark") {
    return selectedTheme;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

const appearanceDefaults: AppearanceSettings = {
  theme: "system",
  density: "normal",
  textScale: "normal",
  aiEnabled: true,
};

function getAppearanceSettings(): AppearanceSettings {
  try {
    const density = window.localStorage.getItem("solokit-density");
    const textScale = window.localStorage.getItem("solokit-text-scale");
    const aiEnabled = window.localStorage.getItem("solokit-ai-enabled");
    const savedTheme = window.localStorage.getItem("solokit-theme");
    return {
      theme:
        savedTheme === "light" || savedTheme === "dark" || savedTheme === "system"
          ? savedTheme
          : "system",
      density:
        density === "compact" || density === "simple" ? density : "normal",
      textScale: textScale === "large" ? "large" : "normal",
      aiEnabled: aiEnabled !== "false",
    };
  } catch (error) {
    console.warn("Could not read appearance preferences.", error);
    return appearanceDefaults;
  }
}

function StatusMessage({
  error,
  message,
}: {
  error?: string;
  message?: string;
}): ReactElement | null {
  const lastError = useRef("");
  const lastMessage = useRef("");

  useEffect(() => {
    if (error !== lastError.current) {
      lastError.current = error ?? "";
      if (error) {
        showToast({ title: "Error", message: error, variant: "error" });
      }
    }

    if (message !== lastMessage.current) {
      lastMessage.current = message ?? "";
      if (message && !error) {
        showToast({ title: "Success", message, variant: "success" });
      }
    }
  }, [error, message]);

  return null;
}

function getPasswordRequirements(
  password: string,
  minimumLength = 8,
): PasswordRequirement[] {
  return [
    {
      id: "length",
      label: `At least ${minimumLength} characters`,
      met: password.length >= minimumLength,
    },
    { id: "uppercase", label: "One uppercase letter", met: /[A-Z]/.test(password) },
    { id: "lowercase", label: "One lowercase letter", met: /[a-z]/.test(password) },
    { id: "number", label: "One number", met: /\d/.test(password) },
  ];
}

function PasswordRequirements({
  id,
  minimumLength,
  password,
}: {
  id: string;
  minimumLength?: number;
  password: string;
}): ReactElement {
  return (
    <ul aria-label="Password requirements" className="password-requirements" id={id}>
      {getPasswordRequirements(password, minimumLength).map((requirement) => (
        <li
          className={requirement.met ? "is-met" : ""}
          key={requirement.id}
        >
          <span aria-hidden="true">{requirement.met ? "✓" : "○"}</span>
          <span>{requirement.label}</span>
          <span className="sr-only">
            {requirement.met ? "Met" : "Not met"}
          </span>
        </li>
      ))}
    </ul>
  );
}

function isPasswordValid(password: string, minimumLength = 8): boolean {
  return getPasswordRequirements(password, minimumLength).every(
    (requirement) => requirement.met,
  );
}

function createTemporarySignupPassword(): string {
  const randomBytes = window.crypto.getRandomValues(new Uint8Array(24));
  const randomHex = Array.from(randomBytes, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return `${randomHex}Aa1!`;
}

async function loadOrCreateProfile(user: User): Promise<Profile> {
  const { data: existingProfile, error: loadError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();
  if (loadError) throw loadError;
  if (existingProfile) return existingProfile;

  const metadataName =
    user.user_metadata.display_name ?? user.user_metadata.full_name ?? null;
  const displayName =
    typeof metadataName === "string" && metadataName.trim()
      ? metadataName.trim().slice(0, 80)
      : null;
  const avatarUrl =
    typeof user.user_metadata.avatar_url === "string"
      ? user.user_metadata.avatar_url
      : null;
  const { data: createdProfile, error: createError } = await supabase
    .from("profiles")
    .insert({
      id: user.id,
      display_name: displayName,
      avatar_url: avatarUrl,
      onboarding_completed: Boolean(displayName),
    })
    .select("*")
    .single();
  if (createError) {
    if (createError.code === "23505") {
      const { data: racedProfile, error: reloadError } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .single();
      if (reloadError) throw reloadError;
      return racedProfile;
    }
    throw createError;
  }
  return createdProfile;
}

function notifyProfileUpdated(): void {
  window.dispatchEvent(new Event("solokit-profile-updated"));
}

function getIdentityLinkError(message: string): string {
  if (/manual linking.*(disabled|not enabled)/i.test(message)) {
    return "GitHub linking is disabled in Supabase Auth. Enable manual identity linking in your project's Authentication settings, then try again.";
  }
  return message;
}

function SettingsMenuIcon({
  name,
}: {
  name: "profile" | "billing" | "appearance" | "danger" | "signout";
}): ReactElement {
  const paths: Record<typeof name, ReactElement> = {
    profile: (
      <>
        <circle cx="12" cy="8" r="3.3" />
        <path d="M5.5 20a6.5 6.5 0 0 1 13 0" />
      </>
    ),
    billing: (
      <>
        <rect height="14" rx="2" width="18" x="3" y="5" />
        <path d="M3 10h18m-14 5h4" />
      </>
    ),
    appearance: (
      <>
        <path d="m14.5 6.5 3 3M5 19l4-1L19.5 7.5a2.12 2.12 0 0 0-3-3L6 15l-1 4Z" />
        <path d="M5 19c-1.5.5-2 2-2 2s2.5.5 3-2" />
      </>
    ),
    danger: (
      <>
        <path d="m12 3 9 16H3L12 3Z" />
        <path d="M12 9v4m0 3h.01" />
      </>
    ),
    signout: (
      <>
        <path d="M10 17l5-5-5-5m5 5H3" />
        <path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7" />
      </>
    ),
  };

  return (
    <svg
      aria-hidden="true"
      fill="none"
      height="18"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.6"
      viewBox="0 0 24 24"
      width="18"
    >
      {paths[name]}
    </svg>
  );
}

function AccountPage(): ReactElement {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const emailInputRef = useRef<HTMLInputElement>(null);
  const isSignup = searchParams.get("mode") === "signup";
  const redirectTo = searchParams.get("redirectTo");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaTheme, setCaptchaTheme] =
    useState<TurnstileTheme>(getTurnstileTheme);
  const [requestingLoginOtp, setRequestingLoginOtp] = useState(false);
  const [awaitingEmailOtp, setAwaitingEmailOtp] = useState(false);
  const [awaitingLoginOtp, setAwaitingLoginOtp] = useState(false);
  const [awaitingSignupDetails, setAwaitingSignupDetails] = useState(false);
  const [oauthSignup, setOauthSignup] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [resendCaptchaRequested, setResendCaptchaRequested] = useState(false);
  const [emailOtp, setEmailOtp] = useState("");
  const [recoveryOtp, setRecoveryOtp] = useState("");
  const [recoveryStep, setRecoveryStep] = useState<
    "email" | "otp" | "password" | "done" | null
  >(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const turnstileRef = useRef<TurnstileInstance | null>(null);
  const otpVerificationInProgress = useRef(false);
  const recoveryOtpVerificationInProgress = useRef(false);

  function resetCaptcha(): void {
    setCaptchaToken("");
    turnstileRef.current?.reset();
  }

  function requireCaptchaToken(): string | null {
    if (!captchaToken) {
      setError("Complete the security check before continuing.");
      return null;
    }
    return captchaToken;
  }

  function handleCaptchaError(): void {
    setCaptchaToken("");
    setError(
      "The security check couldn't load. Check your connection and try again.",
    );
  }

  function renderCaptcha(): ReactElement {
    return (
      <div className="turnstile-group">
        <div
          aria-label="Security check"
          className="turnstile-widget"
          role="group"
        >
          <Turnstile
            key={captchaTheme}
            onError={handleCaptchaError}
            onExpire={() => {
              setCaptchaToken("");
              setError(
                "The security check expired. Complete it again to continue.",
              );
            }}
            onSuccess={(token) => {
              setCaptchaToken(token);
              setError("");
            }}
            options={{ size: "normal", theme: captchaTheme }}
            ref={turnstileRef}
            siteKey={TURNSTILE_SITE_KEY}
            scriptOptions={{ onError: handleCaptchaError }}
          />
        </div>
      </div>
    );
  }

  function beginPasswordReset(): void {
    resetCaptcha();
    setResendCaptchaRequested(false);
    setPassword("");
    setPasswordConfirmation("");
    setRecoveryStep("email");
    setError("");
    setMessage("");
  }

  function beginLoginOtpRequest(): void {
    setRequestingLoginOtp(true);
    setError("");
    setMessage("");
    resetCaptcha();
  }

  useEffect(() => {
    let active = true;
    async function checkExistingSession(): Promise<void> {
      const { data, error: authError } = await supabase.auth.getUser();
      if (!active) return;
      if (authError && authError.name !== "AuthSessionMissingError") {
        setError(authError.message);
        return;
      }
      if (!data.user) return;
      if (!isSignup) {
        navigate("/onboarding", { replace: true });
        return;
      }

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("id")
        .eq("id", data.user.id)
        .maybeSingle();
      if (!active) return;
      if (profileError) {
        setError(profileError.message);
      } else if (profile) {
        navigate("/onboarding", { replace: true });
      } else {
        setEmail(data.user.email ?? "");
        setOauthSignup(data.user.app_metadata.provider !== "email");
        setAwaitingSignupDetails(true);
      }
    }

    void checkExistingSession();
    return () => {
      active = false;
    };
  }, [isSignup, navigate]);

  useEffect(() => {
    function syncCaptchaTheme(event: Event): void {
      const selectedTheme = (
        event as CustomEvent<AppearanceSettings["theme"]>
      ).detail;
      const nextTheme =
        selectedTheme === "light" || selectedTheme === "dark"
          ? selectedTheme
          : getTurnstileTheme();
      setCaptchaTheme(nextTheme);
      setCaptchaToken("");
    }

    window.addEventListener("solokit-theme-change", syncCaptchaTheme);
    return () =>
      window.removeEventListener("solokit-theme-change", syncCaptchaTheme);
  }, []);

  useEffect(() => {
    if (resendCooldown === 0) return;
    const timer = window.setTimeout(
      () => setResendCooldown((remaining) => Math.max(remaining - 1, 0)),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError("");
    setMessage("");

    const token = requireCaptchaToken();
    if (!token) return;

    setBusy(true);
    try {
      if (isSignup) {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password: createTemporarySignupPassword(),
          options: {
            emailRedirectTo: `${window.location.origin}/account?mode=signup`,
            captchaToken: token,
          },
        });
        if (signUpError) throw signUpError;
        if (data.session) {
          const { error: signOutError } = await supabase.auth.signOut({
            scope: "local",
          });
          if (signOutError) throw signOutError;
          setError(
            "Email verification is not enabled. Please contact support to finish creating your account.",
          );
        } else if (!data.user || data.user.identities?.length === 0) {
          setError(
            "Supabase didn't confirm a new signup, so no verification code can be confirmed as sent. If you've signed up before, switch to sign in. Otherwise try again with a different email address.",
          );
        } else {
          setAwaitingEmailOtp(true);
          setEmailOtp("");
          setResendCaptchaRequested(false);
          setResendCooldown(60);
          setMessage(
            "We sent a verification code to your email. Enter it below to finish creating your account.",
          );
        }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
          options: { captchaToken: token },
        });
        if (signInError) throw signInError;
        navigate("/onboarding", { replace: true });
      }
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "We couldn't complete that request. Try again.",
      );
    } finally {
      setBusy(false);
      resetCaptcha();
    }
  }

  async function sendPasswordReset(): Promise<void> {
    setError("");
    setMessage("");
    if (!emailInputRef.current?.reportValidity()) return;
    const token = requireCaptchaToken();
    if (!token) return;

    setBusy(true);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        { captchaToken: token },
      );
      if (resetError) throw resetError;
      setRecoveryOtp("");
      setRecoveryStep("otp");
      setResendCaptchaRequested(false);
      setResendCooldown(60);
      setMessage(
        "If an account exists for this email, a recovery code is on its way.",
      );
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "We couldn't send a password reset link. Try again.",
      );
    } finally {
      setBusy(false);
      setResendCaptchaRequested(false);
      resetCaptcha();
    }
  }

  async function requestLoginOtp(): Promise<void> {
    setError("");
    setMessage("");
    if (!emailInputRef.current?.reportValidity()) return;
    const token = requireCaptchaToken();
    if (!token) return;

    setBusy(true);
    try {
      const { error: otpError } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: {
          captchaToken: token,
          shouldCreateUser: false,
        },
      });
      if (otpError) throw otpError;
      setEmailOtp("");
      setRequestingLoginOtp(false);
      setAwaitingLoginOtp(true);
      setResendCaptchaRequested(false);
      setResendCooldown(60);
      setMessage(
        "If an account exists for this email, a sign-in code is on its way.",
      );
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "We couldn't send a sign-in code. Try again.",
      );
    } finally {
      setBusy(false);
      resetCaptcha();
    }
  }

  async function verifyLoginOtpCode(code: string): Promise<void> {
    if (otpVerificationInProgress.current || !/^\d{6}$/.test(code)) return;
    otpVerificationInProgress.current = true;
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const { data, error: verifyError } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token: code,
        type: "email",
      });
      if (verifyError) throw verifyError;
      if (!data.session) {
        throw new Error(
          "The code was accepted but no sign-in session was created. Request a new code and try again.",
        );
      }
      navigate("/onboarding", { replace: true });
    } catch (caughtError) {
      setEmailOtp("");
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "We couldn't verify that code. Check it and try again.",
      );
    } finally {
      setBusy(false);
      otpVerificationInProgress.current = false;
    }
  }

  async function resendLoginOtp(): Promise<void> {
    if (resendCooldown > 0 || busy) return;
    const token = requireCaptchaToken();
    if (!token) return;
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const { error: otpError } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: {
          captchaToken: token,
          shouldCreateUser: false,
        },
      });
      if (otpError) throw otpError;
      setEmailOtp("");
      setResendCooldown(60);
      setMessage(
        "If an account exists for this email, a new sign-in code is on its way.",
      );
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "We couldn't send a new sign-in code. Try again.",
      );
    } finally {
      setBusy(false);
      setResendCaptchaRequested(false);
      resetCaptcha();
    }
  }

  async function verifyRecoveryOtpCode(code: string): Promise<void> {
    if (
      recoveryOtpVerificationInProgress.current ||
      !/^\d{6}$/.test(code)
    ) {
      return;
    }

    recoveryOtpVerificationInProgress.current = true;
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const { data, error: verifyError } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token: code,
        type: "recovery",
      });
      if (verifyError) throw verifyError;
      if (!data.session) {
        throw new Error("The recovery code could not be verified. Request a new code and try again.");
      }
      setRecoveryStep("password");
    } catch (caughtError) {
      setRecoveryOtp("");
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "We couldn't verify that code. Check it and try again.",
      );
    } finally {
      setBusy(false);
      recoveryOtpVerificationInProgress.current = false;
    }
  }

  async function resendRecoveryOtp(): Promise<void> {
    if (resendCooldown > 0 || busy) return;
    const token = requireCaptchaToken();
    if (!token) return;
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const { error: resendError } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        { captchaToken: token },
      );
      if (resendError) throw resendError;
      setRecoveryOtp("");
      setResendCooldown(60);
      setMessage(
        "If an account exists for this email, a new recovery code is on its way.",
      );
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "We couldn't send a new recovery code. Try again.",
      );
    } finally {
      setBusy(false);
      setResendCaptchaRequested(false);
      resetCaptcha();
    }
  }

  async function updateRecoveredPassword(
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();
    setError("");
    setMessage("");
    if (!isPasswordValid(password, 6)) {
      setError(
        "Your password needs at least 6 characters, one uppercase letter, one lowercase letter, and one number.",
      );
      return;
    }
    if (password !== passwordConfirmation) {
      setError("The passwords don't match. Check both fields and try again.");
      return;
    }

    setBusy(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      setRecoveryStep("done");
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "We couldn't update your password. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function signInWithProvider(
    provider: "github",
  ): Promise<void> {
    setError("");
    setBusy(true);
    try {
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${window.location.origin}${
            isSignup ? "/account?mode=signup" : "/onboarding"
          }`,
        },
      });
      if (oauthError) {
        setError(oauthError.message);
      }
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "We couldn't start provider sign-in. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function verifyEmailOtpCode(code: string): Promise<void> {
    if (otpVerificationInProgress.current || !/^\d{6}$/.test(code)) return;
    otpVerificationInProgress.current = true;
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const { data, error: verifyError } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token: code,
        type: "signup",
      });
      if (verifyError) throw verifyError;
      if (!data.session) {
        throw new Error(
          "The verification code was accepted but no account session was created. Try signing up again.",
        );
      }
      setAwaitingEmailOtp(false);
      setAwaitingSignupDetails(true);
      setOauthSignup(false);
      setPassword("");
      setTermsAccepted(false);
    } catch (caughtError) {
      setEmailOtp("");
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "We couldn't verify that code. Check it and try again.",
      );
    } finally {
      setBusy(false);
      otpVerificationInProgress.current = false;
    }
  }

  async function completeSignup(
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();
    setError("");
    setMessage("");
    if (!oauthSignup && !isPasswordValid(password)) {
      setError(
        "Meet all password requirements: 8 characters, an uppercase letter, a lowercase letter, and a number.",
      );
      return;
    }
    if (!termsAccepted) {
      setError("Agree to the Terms of Service and Privacy Policy to continue.");
      return;
    }

    setBusy(true);
    try {
      let user: User | null;
      if (oauthSignup) {
        const { data, error: userError } = await supabase.auth.getUser();
        if (userError) throw userError;
        user = data.user;
      } else {
        const { data, error: passwordError } = await supabase.auth.updateUser({
          password,
        });
        if (passwordError) throw passwordError;
        user = data.user;
      }
      if (!user) {
        throw new Error("We couldn't confirm your account. Please try again.");
      }
      await loadOrCreateProfile(user);
      navigate("/onboarding", { replace: true });
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "We couldn't finish creating your account. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function resendEmailOtp(): Promise<void> {
    if (resendCooldown > 0 || busy) return;
    setError("");
    setMessage("");
    const token = requireCaptchaToken();
    if (!token) return;
    setBusy(true);
    try {
      const { error: resendError } = await supabase.auth.resend({
        type: "signup",
        email: email.trim(),
        options: { captchaToken: token },
      });
      if (resendError) throw resendError;
      setResendCooldown(60);
      setMessage("A new verification code is on its way.");
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "We couldn't resend the code. Wait a moment and try again.",
      );
    } finally {
      setBusy(false);
      setResendCaptchaRequested(false);
      resetCaptcha();
    }
  }

  return (
    <main className="account-page page-width">
      <section aria-labelledby="account-title" className="account-card">
        <h1 id="account-title">
          {recoveryStep === "email"
            ? "Reset password"
            : recoveryStep === "otp"
              ? "Check your email"
              : recoveryStep === "password"
                ? "New password"
                : recoveryStep === "done"
                  ? "Password updated"
                  : requestingLoginOtp
                    ? "Sign in with email"
                    : awaitingEmailOtp || awaitingLoginOtp
                    ? awaitingLoginOtp
                      ? "Sign in with email"
                      : "Verify your email"
                    : awaitingSignupDetails
                      ? "Choose a password"
                      : isSignup
                        ? "Welcome to SoloKit"
                        : "Welcome Back"}
        </h1>
        <p className="account-intro" style={{ textAlign: "center" }}>
          {recoveryStep === "email"
            ? "Enter the email address for your account."
            : recoveryStep === "otp"
              ? "Enter the 6-digit recovery code from your email."
              : recoveryStep === "password"
                ? "Choose a password you have not used before."
                : recoveryStep === "done"
                  ? "Your password has been changed."
                  : requestingLoginOtp
                    ? "Enter your email to receive a one-time sign-in code."
                    : awaitingEmailOtp || awaitingLoginOtp
                    ? (
                        <>
                          Enter the{" "}
                          {awaitingLoginOtp ? "sign-in" : "verification"} code
                          sent to <strong>{email}</strong>.
                        </>
                      )
                    : awaitingSignupDetails
                      ? "Set a password and accept our terms to finish creating your account."
                      : isSignup
                        ? "Use your email to create a SoloKit account."
                        : "Enter your credentials to sign in"}
        </p>

        {!awaitingEmailOtp &&
          !awaitingLoginOtp &&
          !requestingLoginOtp &&
          !awaitingSignupDetails &&
          recoveryStep === null && (
          <div aria-label="Continue with a provider" className="oauth-actions">
            <PrimaryCTA
              arrow={false}
              className="settings-button github-signin"
              disabled={busy}
              onClick={() => void signInWithProvider("github")}
              variant="secondary"
            >
              <svg
                aria-hidden="true"
                className="github-signin-icon"
                fill="currentColor"
                height="20"
                viewBox="-1 -1 26 26"
                width="20"
              >
                <path d="M12 .9a11.1 11.1 0 0 0-3.51 21.63c.56.1.76-.24.76-.54v-2.1c-3.1.67-3.76-1.32-3.76-1.32-.5-1.28-1.24-1.62-1.24-1.62-1.01-.7.08-.69.08-.69 1.12.08 1.71 1.15 1.71 1.15 1 .1.76 2.24 2.6 1.68.1-.73.39-1.23.7-1.52-2.48-.28-5.09-1.24-5.09-5.52 0-1.22.44-2.22 1.15-3-.12-.28-.5-1.42.11-2.96 0 0 .94-.3 3.05 1.15a10.6 10.6 0 0 1 5.55 0c2.11-1.45 3.04-1.15 3.04-1.15.61 1.54.23 2.68.11 2.96.72.78 1.15 1.78 1.15 3 0 4.29-2.61 5.23-5.1 5.51.4.35.75 1.03.75 2.08v3.08c0 .3.2.65.77.54A11.1 11.1 0 0 0 12 .9Z" />
              </svg>
              {isSignup ? "Sign up with GitHub" : "Continue with GitHub"}
            </PrimaryCTA>
            {!isSignup && (
              <PrimaryCTA
                arrow={false}
                className="settings-button github-signin otp-request"
                disabled={busy}
                onClick={beginLoginOtpRequest}
                variant="secondary"
              >
                <svg
                  aria-hidden="true"
                  className="otp-request-icon"
                  fill="none"
                  height="16"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.8"
                  viewBox="0 0 24 24"
                  width="16"
                >
                  <circle cx="8" cy="15" r="4" />
                  <path d="m10.9 12.1 8.6-8.6 2 2-2 2 1.5 1.5-2 2-1.5-1.5-3.8 3.8" />
                </svg>
                Request an OTP
              </PrimaryCTA>
            )}
          </div>
        )}

        {!awaitingEmailOtp &&
          !awaitingLoginOtp &&
          !requestingLoginOtp &&
          !awaitingSignupDetails &&
          recoveryStep === null && (
          <div aria-hidden="true" className="account-divider">
            <span>Or</span>
          </div>
        )}

        {requestingLoginOtp ? (
          <form
            className="settings-form"
            onSubmit={(event) => {
              event.preventDefault();
              void requestLoginOtp();
            }}
          >
            <label className="settings-field">
              <span>Email address</span>
              <input
                autoComplete="email"
                autoFocus
                onChange={(event) => setEmail(event.target.value)}
                ref={emailInputRef}
                required
                type="email"
                value={email}
              />
            </label>
            {renderCaptcha()}
            <StatusMessage error={error} message={message} />
            <PrimaryCTA
              arrow={false}
              className="settings-button account-submit"
              disabled={busy || !captchaToken}
              type="submit"
              variant="primary"
            >
              {busy ? "Sending code..." : "Send OTP"}
            </PrimaryCTA>
          </form>
        ) : awaitingEmailOtp || awaitingLoginOtp ? (
          <form
            className="settings-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (awaitingLoginOtp) {
                void verifyLoginOtpCode(emailOtp);
              } else {
                void verifyEmailOtpCode(emailOtp);
              }
            }}
          >
            <EmailOtpInput
              disabled={busy}
              onChange={setEmailOtp}
              onComplete={(code) => {
                if (awaitingLoginOtp) {
                  void verifyLoginOtpCode(code);
                } else {
                  void verifyEmailOtpCode(code);
                }
              }}
              value={emailOtp}
            />
            {resendCaptchaRequested && renderCaptcha()}
            <StatusMessage error={error} message={message} />
            <PrimaryCTA
              arrow={false}
              className="settings-button account-submit"
              disabled={busy}
              type="submit"
              variant="primary"
            >
              {busy
                ? "Verifying..."
                : awaitingLoginOtp
                  ? "Sign in"
                  : "Verify email"}
            </PrimaryCTA>
            <PrimaryCTA
              arrow={false}
              className="settings-text-button otp-resend"
              disabled={
                busy ||
                resendCooldown > 0 ||
                (resendCaptchaRequested && !captchaToken)
              }
              onClick={() => {
                if (!resendCaptchaRequested) {
                  setError("");
                  setMessage("");
                  setResendCaptchaRequested(true);
                } else if (awaitingLoginOtp) {
                  void resendLoginOtp();
                } else {
                  void resendEmailOtp();
                }
              }}
              variant="ghost"
            >
              {resendCooldown > 0
                ? `Resend code in ${resendCooldown}s`
                : resendCaptchaRequested
                  ? captchaToken
                    ? "Resend code"
                    : "Complete security check"
                  : "Resend code"}
            </PrimaryCTA>
          </form>
        ) : awaitingSignupDetails ? (
          <form
            className="settings-form"
            onSubmit={(event) => void completeSignup(event)}
          >
            {!oauthSignup && (
              <label className="settings-field">
                <span>Password</span>
                <input
                  autoComplete="new-password"
                  aria-describedby="signup-password-requirements"
                  minLength={8}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  type="password"
                  value={password}
                />
                <PasswordRequirements
                  id="signup-password-requirements"
                  password={password}
                />
              </label>
            )}
            <label className="signup-consent">
              <input
                checked={termsAccepted}
                onChange={(event) => setTermsAccepted(event.target.checked)}
                required
                type="checkbox"
              />
              <span>
                I agree to the{" "}
                <a href="/terms" rel="noopener noreferrer" target="_blank">
                  Terms of Service
                </a>{" "}
                and{" "}
                <a href="/privacy" rel="noopener noreferrer" target="_blank">
                  Privacy Policy
                </a>
                .
              </span>
            </label>
            <StatusMessage error={error} />
            <PrimaryCTA
              arrow={false}
              className="settings-button account-submit"
              disabled={busy || !termsAccepted}
              type="submit"
              variant="primary"
            >
              {busy ? "Creating account..." : "Create account"}
            </PrimaryCTA>
          </form>
        ) : recoveryStep === "email" ? (
          <form
            className="settings-form"
            onSubmit={(event) => {
              event.preventDefault();
              void sendPasswordReset();
            }}
          >
            <label className="settings-field">
              <span>Email address</span>
              <input
                autoComplete="email"
                autoFocus
                onChange={(event) => setEmail(event.target.value)}
                ref={emailInputRef}
                required
                type="email"
                value={email}
              />
            </label>
            {renderCaptcha()}
            <StatusMessage error={error} message={message} />
            <PrimaryCTA
              arrow={false}
              className="settings-button account-submit"
              disabled={busy || !captchaToken}
              type="submit"
              variant="primary"
            >
              {busy ? "Sending code..." : "Send recovery code"}
            </PrimaryCTA>
          </form>
        ) : recoveryStep === "otp" ? (
          <form
            className="settings-form"
            onSubmit={(event) => {
              event.preventDefault();
              void verifyRecoveryOtpCode(recoveryOtp);
            }}
          >
            <p className="otp-destination">
              Enter the 6-digit recovery code sent to <strong>{email}</strong>.
            </p>
            <EmailOtpInput
              disabled={busy}
              onChange={setRecoveryOtp}
              onComplete={(code) => void verifyRecoveryOtpCode(code)}
              value={recoveryOtp}
            />
            {resendCaptchaRequested && renderCaptcha()}
            <p className="otp-help">
              If an account exists for this address, a code has been sent. Check
              your spam folder if it does not arrive.
            </p>
            <StatusMessage error={error} message={message} />
            <PrimaryCTA
              arrow={false}
              className="settings-button account-submit"
              disabled={busy}
              type="submit"
              variant="primary"
            >
              {busy ? "Verifying..." : "Verify recovery code"}
            </PrimaryCTA>
            <PrimaryCTA
              arrow={false}
              className="settings-text-button otp-resend"
              disabled={
                busy ||
                resendCooldown > 0 ||
                (resendCaptchaRequested && !captchaToken)
              }
              onClick={() => {
                if (!resendCaptchaRequested) {
                  setError("");
                  setMessage("");
                  setResendCaptchaRequested(true);
                } else {
                  void resendRecoveryOtp();
                }
              }}
              variant="ghost"
            >
              {resendCooldown > 0
                ? `Send another code in ${resendCooldown}s`
                : resendCaptchaRequested
                  ? captchaToken
                    ? "Send another code"
                    : "Complete security check"
                  : "Resend code"}
            </PrimaryCTA>
          </form>
        ) : recoveryStep === "password" ? (
          <form
            className="settings-form"
            onSubmit={(event) => void updateRecoveredPassword(event)}
          >
            <label className="settings-field">
              <span>New password</span>
              <input
                autoComplete="new-password"
                aria-describedby="recovery-password-requirements"
                minLength={6}
                onChange={(event) => setPassword(event.target.value)}
                required
                type="password"
                value={password}
              />
              <PasswordRequirements
                id="recovery-password-requirements"
                minimumLength={6}
                password={password}
              />
            </label>
            <label className="settings-field">
              <span>Confirm new password</span>
              <input
                autoComplete="new-password"
                onChange={(event) => setPasswordConfirmation(event.target.value)}
                required
                type="password"
                value={passwordConfirmation}
              />
            </label>
            <StatusMessage error={error} />
            <PrimaryCTA
              arrow={false}
              className="settings-button account-submit"
              disabled={busy}
              type="submit"
              variant="primary"
            >
              {busy ? "Updating password..." : "Update password"}
            </PrimaryCTA>
          </form>
        ) : recoveryStep === "done" ? (
          <PrimaryCTA className="account-submit" to="/onboarding">
            Continue to SoloKit
          </PrimaryCTA>
        ) : (
          <form
            className="settings-form"
            onSubmit={(event) => void submit(event)}
          >
            <label className="settings-field">
              <span>Email address</span>
              <input
                autoComplete="email"
                onChange={(event) => setEmail(event.target.value)}
                ref={emailInputRef}
                required
                type="email"
                value={email}
              />
            </label>
            {!isSignup && (
              <label className="settings-field">
                <span>Password</span>
                <input
                  autoComplete="current-password"
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  type="password"
                  value={password}
                />
              </label>
            )}
            {renderCaptcha()}
            <StatusMessage error={error} message={message} />
            <PrimaryCTA
              arrow={false}
              className="settings-button account-submit"
              disabled={busy || !captchaToken}
              type="submit"
              variant="primary"
            >
              {busy
                ? isSignup
                  ? "Sending code..."
                  : "Please wait..."
                : isSignup
                  ? "Send verification code"
                  : "Sign in"}
            </PrimaryCTA>
            {!isSignup && (
              <PrimaryCTA
                arrow={false}
                className="settings-text-button"
                disabled={busy}
                onClick={beginPasswordReset}
                variant="ghost"
              >
                Forgot password?
              </PrimaryCTA>
            )}
          </form>
        )}

        {recoveryStep === null &&
          !requestingLoginOtp &&
          !awaitingEmailOtp &&
          !awaitingLoginOtp && (
          <p className="account-legal">
            By continuing, you agree to our{" "}
            <Link to="/terms">Terms of Service</Link> and{" "}
            <Link to="/privacy">Privacy Policy</Link>.
          </p>
        )}
      </section>
    </main>
  );
}

export function ResetPasswordPage(): ReactElement {
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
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

        if (tokenHash) {
          const { data, error: verifyError } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: "recovery",
          });
          if (verifyError) throw verifyError;
          expectedAccessToken = data.session?.access_token ?? null;
        } else if (isRecoveryLink) {
          expectedAccessToken = hashParams.get("access_token");
          if (!expectedAccessToken || !hashParams.get("refresh_token")) {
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
          data.session.access_token !== expectedAccessToken
        ) {
          throw new Error(
            "This password reset link is invalid or has expired. Request a new one to continue.",
          );
        }

        if (active) {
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

  async function updatePassword(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError("");
    if (!isPasswordValid(password, 6)) {
      setError(
        "Your password needs at least 6 characters, one uppercase letter, one lowercase letter, and one number.",
      );
      return;
    }
    if (password !== passwordConfirmation) {
      setError("The passwords don't match. Check both fields and try again.");
      return;
    }

    setBusy(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      setCompleted(true);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "We couldn't update your password. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <AccountLoadingSkeleton label="Verifying password reset link..." />;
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
          <PrimaryCTA className="account-submit" to="/onboarding">
            Continue to SoloKit
          </PrimaryCTA>
        ) : ready ? (
          <form className="settings-form" onSubmit={(event) => void updatePassword(event)}>
            <label className="settings-field">
              <span>New password</span>
              <input
                autoComplete="new-password"
                aria-describedby="reset-password-requirements"
                minLength={6}
                onChange={(event) => setPassword(event.target.value)}
                required
                type="password"
                value={password}
              />
              <PasswordRequirements
                id="reset-password-requirements"
                minimumLength={6}
                password={password}
              />
            </label>
            <label className="settings-field">
              <span>Confirm new password</span>
              <input
                autoComplete="new-password"
                onChange={(event) => setPasswordConfirmation(event.target.value)}
                required
                type="password"
                value={passwordConfirmation}
              />
            </label>
            <StatusMessage error={error} />
            <PrimaryCTA
              arrow={false}
              className="settings-button account-submit"
              disabled={busy}
              type="submit"
              variant="primary"
            >
              {busy ? "Updating password..." : "Update password"}
            </PrimaryCTA>
          </form>
        ) : (
          <>
            <StatusMessage error={error} />
            <PrimaryCTA
              className="account-submit"
              to="/account"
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

function OnboardingPage(): ReactElement {
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadOnboarding(): Promise<void> {
      const { data, error: userError } = await supabase.auth.getUser();
      if (!active) return;
      if (userError || !data.user) {
        if (userError && userError.name !== "AuthSessionMissingError") {
          setError(userError.message);
        } else {
          navigate("/account?mode=signup", { replace: true });
        }
        setLoading(false);
        return;
      }

      try {
        const accountProfile = await loadOrCreateProfile(data.user);
        if (!active) return;
        if (accountProfile.onboarding_completed) {
          navigate("/settings/profile", { replace: true });
          return;
        }
        setUser(data.user);
        setProfile(accountProfile);
        setDisplayName(accountProfile.display_name ?? "");
      } catch (caughtError) {
        if (active) {
          setError(
            caughtError instanceof Error
              ? caughtError.message
              : "We couldn't load your profile. Try again.",
          );
        }
      }
      if (active) setLoading(false);
    }
    void loadOnboarding();
    return () => {
      active = false;
    };
  }, [navigate]);

  async function completeOnboarding(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!user || !profile) return;
    const name = displayName.trim();
    if (!name || name.length > 80) {
      setError("Enter a display name between 1 and 80 characters.");
      return;
    }

    setBusy(true);
    setError("");
    const { data, error: updateError } = await supabase
      .from("profiles")
      .update({
        display_name: name,
        onboarding_completed: true,
        updated_at: new Date().toISOString(),
      })
      .eq("id", user.id)
      .select("*")
      .single();
    setBusy(false);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setProfile(data);
    notifyProfileUpdated();
    navigate("/settings/profile", { replace: true });
  }

  if (loading) {
    return <AccountLoadingSkeleton label="Preparing your profile..." />;
  }
  if (!user || !profile) {
    return (
      <main className="account-page page-width">
        <section className="account-card">
          <p className="eyebrow">PROFILE SETUP</p>
          <h1>We couldn’t load your profile.</h1>
          <StatusMessage error={error} />
          <PrimaryCTA
            arrow={false}
            className="settings-button"
            onClick={() => window.location.reload()}
            variant="secondary"
          >
            Try again
          </PrimaryCTA>
        </section>
      </main>
    );
  }

  return (
    <main className="account-page page-width">
      <section aria-labelledby="onboarding-title" className="account-card">
        <p className="eyebrow">ONE QUICK STEP</p>
        <h1 id="onboarding-title">What should we call you?</h1>
        <p className="account-intro">
          Choose a display name for your SoloKit profile. You can change it
          any time in your account settings.
        </p>
        <form
          className="settings-form"
          onSubmit={(event) => void completeOnboarding(event)}
        >
          <label className="settings-field">
            <span>Display name</span>
            <input
              autoComplete="name"
              autoFocus
              maxLength={80}
              onChange={(event) => setDisplayName(event.target.value)}
              required
              value={displayName}
            />
          </label>
          <StatusMessage error={error} />
          <PrimaryCTA
            arrow={false}
            className="settings-button account-submit"
            disabled={busy}
            type="submit"
            variant="primary"
          >
            {busy ? "Saving profile..." : "Continue"}
          </PrimaryCTA>
        </form>
      </section>
    </main>
  );
}

function SettingsPage(): ReactElement {
  const location = useLocation();
  const navigate = useNavigate();
  const activeSection = (location.pathname.split("/")[2] ?? "profile") as SettingsPath;
  const validSections: SettingsPath[] = [
    "profile",
    "billing",
    "appearance",
    "danger",
  ];
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [authError, setAuthError] = useState("");
  async function signOutFromSettings(): Promise<void> {
    setSigningOut(true);
    try {
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) {
        console.error("Could not sign out.", signOutError);
        showToast({
          title: "Could not sign out",
          message: signOutError.message,
          variant: "error",
        });
        return;
      }
      navigate("/", { replace: true });
    } catch (caughtError) {
      console.error("Could not sign out.", caughtError);
      showToast({
        title: "Could not sign out",
        message:
          caughtError instanceof Error
            ? caughtError.message
            : "Could not sign out. Try again.",
        variant: "error",
      });
    } finally {
      setSigningOut(false);
    }
  }

  useEffect(() => {
    let active = true;
    async function loadUser(): Promise<void> {
      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession();
      if (!active) return;
      if (sessionError) {
        setAuthError(sessionError.message);
        setLoading(false);
        return;
      }
      if (!sessionData.session) {
        navigate(
          `/account?mode=login&redirectTo=${encodeURIComponent(location.pathname)}`,
          { replace: true },
        );
        return;
      }

      const { data, error: userError } = await supabase.auth.getUser();
      if (!active) return;
      if (userError) {
        setAuthError(userError.message);
      } else if (data.user) {
        try {
          const accountProfile = await loadOrCreateProfile(data.user);
          if (!active) return;
          if (!accountProfile.onboarding_completed) {
            navigate("/onboarding", { replace: true });
            return;
          }
          setProfile(accountProfile);
        } catch (caughtError) {
          setAuthError(
            caughtError instanceof Error
              ? caughtError.message
              : "Could not load your profile.",
          );
        }
        setUser(data.user);
      }
      setLoading(false);
    }
    void loadUser();
    return () => {
      active = false;
    };
  }, [location.pathname, navigate]);

  if (!validSections.includes(activeSection)) {
    return <Navigate replace to="/settings/profile" />;
  }
  if (loading) {
    return (
      <AccountLoadingSkeleton
        label="Loading your account..."
        variant="settings"
      />
    );
  }
  if (authError) {
    return (
      <main className="settings-loading page-width">
        <p className="eyebrow">Could not load your account</p>
        <StatusMessage error={authError} />
        <PrimaryCTA arrow={false} onClick={() => window.location.reload()}>
          Try again
        </PrimaryCTA>
      </main>
    );
  }
  if (!user) return <Navigate replace to="/account?mode=login" />;

  return (
    <main className="settings-page page-width">
      <div className="settings-layout">
        <aside className="settings-sidebar">
          <nav aria-label="Account settings" className="settings-nav">
            <p className="settings-nav-heading">GENERAL</p>
            <NavLink end to="/settings/profile">
              <SettingsMenuIcon name="profile" />
              <span>Profile &amp; account</span>
            </NavLink>
            <NavLink to="/settings/billing">
              <SettingsMenuIcon name="billing" />
              <span>Billing &amp; plans</span>
            </NavLink>
            <NavLink to="/settings/appearance">
              <SettingsMenuIcon name="appearance" />
              <span>Appearance</span>
            </NavLink>
            <p className="settings-nav-heading settings-nav-heading--secondary">ACCOUNT</p>
            <NavLink className="settings-nav-link--danger" to="/settings/danger">
              <SettingsMenuIcon name="danger" />
              <span>Danger zone</span>
            </NavLink>
            <p className="settings-nav-heading settings-nav-heading--secondary">
              SESSION
            </p>
            <PrimaryCTA
              arrow={false}
              className="settings-nav-action settings-nav-action--danger"
              disabled={signingOut}
              onClick={() => void signOutFromSettings()}
              variant="ghost"
            >
              <SettingsMenuIcon name="signout" />
              <span>{signingOut ? "Signing out..." : "Sign out"}</span>
            </PrimaryCTA>
          </nav>
        </aside>
        <section className="settings-content">
          {activeSection === "profile" && (
            profile && (
              <ProfileSettings
                onProfileChange={setProfile}
                onUserChange={setUser}
                profile={profile}
                user={user}
              />
            )
          )}
          {activeSection === "billing" && <BillingSettings />}
          {activeSection === "appearance" && <AppearanceSettingsPage />}
          {activeSection === "danger" && (
            <DangerSettings onDeleted={() => navigate("/account?mode=signup")} />
          )}
        </section>
      </div>
    </main>
  );
}

function ProfileSettings({
  user,
  profile,
  onProfileChange,
  onUserChange,
}: {
  user: User;
  profile: Profile;
  onProfileChange: (profile: Profile) => void;
  onUserChange: (user: User) => void;
}): ReactElement {
  const [displayName, setDisplayName] = useState(profile.display_name ?? "");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [credentialDialog, setCredentialDialog] = useState<
    "name" | "email" | "password" | null
  >(null);
  const credentialDialogRef = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [identities, setIdentities] = useState<UserIdentity[]>(
    user.identities ?? [],
  );
  const [totpFactors, setTotpFactors] = useState<
    Array<{ id: string; friendly_name?: string | null }>
  >([]);
  const [pendingFactor, setPendingFactor] = useState<{
    id: string;
    qrCode: string;
    secret: string;
  } | null>(null);
  const [verificationCode, setVerificationCode] = useState("");

  useEffect(() => {
    const dialog = credentialDialogRef.current;
    if (!dialog) return;
    if (credentialDialog && !dialog.open) dialog.showModal();
    else if (!credentialDialog && dialog.open) dialog.close();
  }, [credentialDialog]);

  useEffect(() => {
    let active = true;
    void supabase.auth.mfa.listFactors().then(({ data, error: factorError }) => {
      if (!active) return;
      if (factorError) {
        setError(factorError.message);
        return;
      }
      setTotpFactors(
        data.totp
          .filter((factor) => factor.status === "verified")
          .map(({ id, friendly_name }) => ({ id, friendly_name })),
      );
    });
    return () => {
      active = false;
    };
  }, []);

  async function updateDisplayName(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const name = displayName.trim();
    if (!name || name.length > 80) {
      setError("Enter a display name between 1 and 80 characters.");
      return;
    }

    setBusy("name");
    setError("");
    setMessage("");
    const { data, error: updateError } = await supabase
      .from("profiles")
      .update({
        display_name: name,
        updated_at: new Date().toISOString(),
      })
      .eq("id", user.id)
      .select("*")
      .single();
    setBusy("");
    if (updateError) {
      setError(updateError.message);
      return;
    }
    onProfileChange(data);
    notifyProfileUpdated();
    setMessage("Your display name has been saved.");
    setCredentialDialog(null);
  }

  function beginNameEdit(): void {
    setError("");
    setMessage("");
    setDisplayName(profile.display_name ?? "");
    setCredentialDialog("name");
  }

  async function uploadAvatar(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const allowedTypes: Record<string, string> = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
    };
    if (!(file.type in allowedTypes)) {
      setError("Choose a JPG, PNG, or WebP image.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError("The image must be 2 MB or smaller.");
      return;
    }

    setBusy("avatar");
    setError("");
    setMessage("");
    const path = `${user.id}/avatar.${allowedTypes[file.type]}`;
    const { error: uploadError } = await supabase.storage
      .from("avatars")
      .upload(path, file, { upsert: true, contentType: file.type });
    if (uploadError) {
      setBusy("");
      setError(uploadError.message);
      return;
    }
    const { data: publicUrl } = supabase.storage.from("avatars").getPublicUrl(path);
    const avatarUrl = `${publicUrl.publicUrl}?v=${Date.now()}`;
    const { data, error: updateError } = await supabase
      .from("profiles")
      .update({ avatar_url: avatarUrl, updated_at: new Date().toISOString() })
      .eq("id", user.id)
      .select("*")
      .single();
    setBusy("");
    if (updateError) {
      setError(`The upload completed, but the profile could not be updated: ${updateError.message}`);
      return;
    }
    onProfileChange(data);
    notifyProfileUpdated();
    setMessage("Your profile photo has been updated.");
  }

  async function requestEmailChange(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setBusy("email");
    setError("");
    setMessage("");
    const { error: updateError } = await supabase.auth.updateUser({
      email: newEmail.trim(),
    });
    setBusy("");
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setMessage("Check your email inboxes to confirm the address change.");
    setNewEmail("");
    setCredentialDialog(null);
  }

  async function updatePassword(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!isPasswordValid(newPassword)) {
      setError(
        "Meet all password requirements: 8 characters, an uppercase letter, a lowercase letter, and a number.",
      );
      return;
    }
    if (newPassword !== passwordConfirm) {
      setError("Those passwords do not match.");
      return;
    }
    setBusy("password");
    setError("");
    setMessage("");
    const { error: updateError } = await supabase.auth.updateUser({
      password: newPassword,
    });
    setBusy("");
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setNewPassword("");
    setPasswordConfirm("");
    setMessage("Your password has been changed.");
    setCredentialDialog(null);
  }

  async function resendVerification(): Promise<void> {
    if (!user.email) return;
    setBusy("verification");
    setError("");
    setMessage("");
    const { error: resendError } = await supabase.auth.resend({
      type: "signup",
      email: user.email,
    });
    setBusy("");
    if (resendError) {
      setError(resendError.message);
      return;
    }
    setMessage("A new verification link is on its way.");
  }

  async function linkProvider(provider: "github"): Promise<void> {
    setBusy(`link-${provider}`);
    setError("");
    setMessage("");
    try {
      const { error: linkError } = await supabase.auth.linkIdentity({
        provider,
        options: { redirectTo: `${window.location.origin}/settings/profile` },
      });
      if (linkError) setError(getIdentityLinkError(linkError.message));
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? getIdentityLinkError(caughtError.message)
          : "Could not start GitHub linking. Try again.",
      );
    } finally {
      setBusy("");
    }
  }

  async function unlinkProvider(identity: UserIdentity): Promise<void> {
    if (identities.length <= 1) {
      setError("Add another sign-in method before disconnecting this one.");
      return;
    }
    setBusy(`unlink-${identity.provider}`);
    setError("");
    setMessage("");
    try {
      const { error: unlinkError } = await supabase.auth.unlinkIdentity(identity);
      if (unlinkError) {
        setError(unlinkError.message);
        return;
      }
      const { data, error: refreshError } = await supabase.auth.getUser();
      if (refreshError) {
        setError(refreshError.message);
        return;
      }
      setIdentities(data.user.identities ?? []);
      onUserChange(data.user);
      setMessage(`${identity.provider} has been unlinked.`);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : `Could not unlink ${identity.provider}. Try again.`,
      );
    } finally {
      setBusy("");
    }
  }

  async function beginTwoFactorSetup(): Promise<void> {
    setBusy("mfa");
    setError("");
    setMessage("");
    const { data, error: enrollError } = await supabase.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: "SoloKit authenticator",
    });
    setBusy("");
    if (enrollError) {
      setError(enrollError.message);
      return;
    }
    setPendingFactor({
      id: data.id,
      qrCode: data.totp.qr_code,
      secret: data.totp.secret,
    });
  }

  async function verifyTwoFactor(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!pendingFactor) return;
    setBusy("verify-mfa");
    setError("");
    const { data: challenge, error: challengeError } =
      await supabase.auth.mfa.challenge({ factorId: pendingFactor.id });
    if (challengeError) {
      setBusy("");
      setError(challengeError.message);
      return;
    }
    const { error: verifyError } = await supabase.auth.mfa.verify({
      factorId: pendingFactor.id,
      challengeId: challenge.id,
      code: verificationCode.trim(),
    });
    setBusy("");
    if (verifyError) {
      setError(verifyError.message);
      return;
    }
    setTotpFactors((factors) => [
      ...factors,
      { id: pendingFactor.id, friendly_name: "SoloKit authenticator" },
    ]);
    setPendingFactor(null);
    setVerificationCode("");
    setMessage("Two-factor authentication is enabled.");
  }

  async function removeTwoFactor(factorId: string): Promise<void> {
    setBusy("remove-mfa");
    setError("");
    const { error: unenrollError } = await supabase.auth.mfa.unenroll({
      factorId,
    });
    setBusy("");
    if (unenrollError) {
      setError(unenrollError.message);
      return;
    }
    setTotpFactors((factors) => factors.filter((factor) => factor.id !== factorId));
    setMessage("Two-factor authentication has been removed.");
  }

  const avatarUrl = profile.avatar_url;

  return (
    <div className="settings-section">
      <StatusMessage error={credentialDialog ? "" : error} message={message} />
      <section className="settings-panel">
        <div className="settings-panel-heading">
          <h3>Profile photo</h3>
          <p>JPG, PNG, or WebP. Maximum file size: 2 MB.</p>
        </div>
        <div className="avatar-row">
          {avatarUrl ? (
            <img className="profile-avatar" src={avatarUrl} alt="Your profile" />
          ) : (
            <span aria-hidden="true" className="profile-avatar profile-avatar--empty">
              {(displayName || user.email || "?").slice(0, 1).toUpperCase()}
            </span>
          )}
          <label className="primary-cta primary-cta--secondary settings-button settings-file-button">
            {busy === "avatar" ? "Uploading..." : "Upload photo"}
            <input
              accept="image/jpeg,image/png,image/webp"
              disabled={Boolean(busy)}
              onChange={(event) => void uploadAvatar(event)}
              type="file"
            />
          </label>
        </div>
      </section>

      <section className="settings-panel settings-account-summary">
        <div className="settings-panel-heading">
          <h3>Account details</h3>
          <p>View and update your account information.</p>
        </div>
        <div className="settings-account-row">
          <div className="settings-account-row-copy">
            <span>Display name</span>
            <strong>{profile.display_name || "Not set"}</strong>
          </div>
          <PrimaryCTA
            arrow={false}
            className="settings-button"
            disabled={Boolean(busy)}
            onClick={beginNameEdit}
            variant="secondary"
          >
            Change name
          </PrimaryCTA>
        </div>
        <div className="settings-account-row">
          <div className="settings-account-row-copy">
            <span>Email</span>
            <div className="settings-account-email-value">
              <strong>{user.email || "No email address"}</strong>
              <small className="settings-inline-status">
                <span
                  className={`status-dot${user.email_confirmed_at ? " is-confirmed" : ""}`}
                />
                {user.email_confirmed_at ? "Verified" : "Not verified"}
              </small>
            </div>
          </div>
          <div className="settings-account-row-actions">
            {!user.email_confirmed_at && (
              <PrimaryCTA
                arrow={false}
                className="settings-text-button"
                disabled={Boolean(busy)}
                onClick={() => void resendVerification()}
                variant="ghost"
              >
                {busy === "verification" ? "Sending..." : "Resend verification"}
              </PrimaryCTA>
            )}
            <PrimaryCTA
              arrow={false}
              className="settings-button"
              disabled={Boolean(busy)}
              onClick={() => {
                setNewEmail("");
                setError("");
                setMessage("");
                setCredentialDialog("email");
              }}
              variant="secondary"
            >
              Change email
            </PrimaryCTA>
          </div>
        </div>
        <div className="settings-account-row">
          <div className="settings-account-row-copy">
            <span>Password</span>
            <strong>Update the password you use to sign in.</strong>
          </div>
          <PrimaryCTA
            arrow={false}
            className="settings-button"
            disabled={Boolean(busy)}
            onClick={() => {
              setNewPassword("");
              setPasswordConfirm("");
              setError("");
              setMessage("");
              setCredentialDialog("password");
            }}
            variant="secondary"
          >
            Reset password
          </PrimaryCTA>
        </div>
      </section>

      <dialog
        aria-labelledby="credential-dialog-title"
        className="settings-dialog"
        onClick={(event) => {
          const dialog = event.currentTarget;
          const bounds = dialog.getBoundingClientRect();
          if (
            event.target === dialog &&
            (event.clientX < bounds.left ||
              event.clientX > bounds.right ||
              event.clientY < bounds.top ||
              event.clientY > bounds.bottom)
          ) {
            dialog.close();
          }
        }}
        onClose={() => setCredentialDialog(null)}
        ref={credentialDialogRef}
      >
        {credentialDialog && (
          <>
            <div className="settings-dialog-heading">
              <h2 id="credential-dialog-title">
                {credentialDialog === "name"
                  ? "Change display name"
                  : credentialDialog === "email"
                    ? "Change email address"
                    : "Reset password"}
              </h2>
              <button
                aria-label="Close dialog"
                className="settings-dialog-close"
                onClick={() => credentialDialogRef.current?.close()}
                type="button"
              >
                ×
              </button>
            </div>
            <StatusMessage error={credentialDialog ? error : ""} />
            {credentialDialog === "name" ? (
              <form className="settings-form" onSubmit={(event) => void updateDisplayName(event)}>
                <p className="settings-dialog-description">
                  Choose the name shown on your SoloKit account.
                </p>
                <label className="settings-field">
                  <span>Display name</span>
                  <input
                    autoComplete="name"
                    autoFocus
                    maxLength={80}
                    onChange={(event) => setDisplayName(event.target.value)}
                    required
                    value={displayName}
                  />
                </label>
                <div className="settings-dialog-actions">
                  <PrimaryCTA
                    arrow={false}
                    className="settings-button"
                    disabled={Boolean(busy)}
                    onClick={() => credentialDialogRef.current?.close()}
                    type="button"
                    variant="ghost"
                  >
                    Cancel
                  </PrimaryCTA>
                  <PrimaryCTA
                    arrow={false}
                    className="settings-button"
                    disabled={Boolean(busy)}
                    type="submit"
                    variant="primary"
                  >
                    {busy === "name" ? "Saving..." : "Save name"}
                  </PrimaryCTA>
                </div>
              </form>
            ) : credentialDialog === "email" ? (
              <form className="settings-form" onSubmit={(event) => void requestEmailChange(event)}>
                <p className="settings-dialog-description">
                  We’ll email you instructions to confirm the new address.
                </p>
                <label className="settings-field">
                  <span>New email</span>
                  <input
                    autoComplete="email"
                    autoFocus
                    onChange={(event) => setNewEmail(event.target.value)}
                    required
                    type="email"
                    value={newEmail}
                  />
                </label>
                <div className="settings-dialog-actions">
                  <PrimaryCTA
                    arrow={false}
                    className="settings-button"
                    disabled={Boolean(busy)}
                    onClick={() => credentialDialogRef.current?.close()}
                    type="button"
                    variant="ghost"
                  >
                    Cancel
                  </PrimaryCTA>
                  <PrimaryCTA arrow={false} className="settings-button" disabled={Boolean(busy)} type="submit" variant="primary">
                    {busy === "email" ? "Sending..." : "Send confirmation"}
                  </PrimaryCTA>
                </div>
              </form>
            ) : (
              <form className="settings-form" onSubmit={(event) => void updatePassword(event)}>
                <p className="settings-dialog-description">
                  Use at least 8 characters, including uppercase and lowercase letters and a number.
                </p>
                <label className="settings-field">
                  <span>New password</span>
                  <input
                    autoComplete="new-password"
                    aria-describedby="profile-password-requirements"
                    autoFocus
                    minLength={8}
                    onChange={(event) => setNewPassword(event.target.value)}
                    required
                    type="password"
                    value={newPassword}
                  />
                  <PasswordRequirements id="profile-password-requirements" password={newPassword} />
                </label>
                <label className="settings-field">
                  <span>Confirm new password</span>
                  <input
                    autoComplete="new-password"
                    minLength={8}
                    onChange={(event) => setPasswordConfirm(event.target.value)}
                    required
                    type="password"
                    value={passwordConfirm}
                  />
                </label>
                <div className="settings-dialog-actions">
                  <PrimaryCTA
                    arrow={false}
                    className="settings-button"
                    disabled={Boolean(busy)}
                    onClick={() => credentialDialogRef.current?.close()}
                    type="button"
                    variant="ghost"
                  >
                    Cancel
                  </PrimaryCTA>
                  <PrimaryCTA arrow={false} className="settings-button" disabled={Boolean(busy)} type="submit" variant="primary">
                    {busy === "password" ? "Updating..." : "Save password"}
                  </PrimaryCTA>
                </div>
              </form>
            )}
          </>
        )}
      </dialog>

      <section className="settings-panel">
        <div className="settings-panel-heading">
          <h3>Two-factor authentication</h3>
          <p>Use an authenticator app for an extra sign-in check.</p>
        </div>
        {totpFactors.map((factor) => (
          <div className="settings-connection" key={factor.id}>
            <span><strong>{factor.friendly_name || "Authenticator app"}</strong><small>Active</small></span>
            <PrimaryCTA
              arrow={false}
              className="settings-text-button is-danger"
              disabled={Boolean(busy)}
              onClick={() => void removeTwoFactor(factor.id)}
              variant="ghost"
            >
              Remove
            </PrimaryCTA>
          </div>
        ))}
        {pendingFactor ? (
          <form className="settings-form mfa-setup" onSubmit={(event) => void verifyTwoFactor(event)}>
            <img alt="Scan this code with your authenticator app" src={pendingFactor.qrCode} />
            <p>Or enter this setup key manually: <code>{pendingFactor.secret}</code></p>
            <label className="settings-field">
              <span>6-digit verification code</span>
              <input
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={8}
                onChange={(event) => setVerificationCode(event.target.value.replace(/\s/g, ""))}
                pattern="[0-9]{6,8}"
                required
                value={verificationCode}
              />
            </label>
            <PrimaryCTA arrow={false} className="settings-button" disabled={Boolean(busy)} type="submit" variant="primary">
              {busy === "verify-mfa" ? "Verifying..." : "Verify and enable"}
            </PrimaryCTA>
          </form>
        ) : totpFactors.length === 0 ? (
          <PrimaryCTA
            arrow={false}
            className="settings-button"
            disabled={Boolean(busy)}
            onClick={() => void beginTwoFactorSetup()}
            variant="secondary"
          >
            {busy === "mfa" ? "Preparing..." : "Set up authenticator"}
          </PrimaryCTA>
        ) : null}
      </section>

      <section className="settings-panel">
        <div className="settings-panel-heading">
          <h3>Connected accounts</h3>
          <p>Connect an identity provider for faster sign-in.</p>
        </div>
        {(["github"] as const).map((provider) => {
          const identity = identities.find((item) => item.provider === provider);
          return (
            <div className="settings-connection" key={provider}>
              <span><strong>GitHub</strong><small>{identity ? "Connected" : "Not connected"}</small></span>
              {identity ? (
                <PrimaryCTA
                  arrow={false}
                  className="settings-button"
                  disabled={Boolean(busy)}
                  onClick={() => void unlinkProvider(identity)}
                  variant="secondary"
                >
                  Unlink
                </PrimaryCTA>
              ) : (
                <PrimaryCTA
                  arrow={false}
                  className="settings-button github-connect"
                  disabled={Boolean(busy)}
                  onClick={() => void linkProvider(provider)}
                  variant="secondary"
                >
                  <svg
                    aria-hidden="true"
                    className="github-connect-icon"
                    fill="currentColor"
                    viewBox="-1 -1 26 26"
                  >
                    <path d="M12 .9a11.1 11.1 0 0 0-3.51 21.63c.56.1.76-.24.76-.54v-2.1c-3.1.67-3.76-1.32-3.76-1.32-.5-1.28-1.24-1.62-1.24-1.62-1.01-.7.08-.69.08-.69 1.12.08 1.71 1.15 1.71 1.15 1 .1.76 2.24 2.6 1.68.1-.73.39-1.23.7-1.52-2.48-.28-5.09-1.24-5.09-5.52 0-1.22.44-2.22 1.15-3-.12-.28-.5-1.42.11-2.96 0 0 .94-.3 3.05 1.15a10.6 10.6 0 0 1 5.55 0c2.11-1.45 3.04-1.15 3.04-1.15.61 1.54.23 2.68.11 2.96.72.78 1.15 1.78 1.15 3 0 4.29-2.61 5.23-5.1 5.51.4.35.75 1.03.75 2.08v3.08c0 .3.2.65.77.54A11.1 11.1 0 0 0 12 .9Z" />
                  </svg>
                  {busy === `link-${provider}` ? "Connecting..." : "Connect"}
                </PrimaryCTA>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}

function BillingSettings(): ReactElement {
  return (
    <div className="settings-section">
      <section className="settings-panel billing-panel">
        <div>
          <span className="card-label">ACCOUNT BILLING</span>
          <h3>Billing isn’t connected yet</h3>
          <p>
            No payment provider is configured, so SoloKit can’t verify a plan
            or open a customer portal from this account.
          </p>
        </div>
        <PrimaryCTA to="/pricing">Compare plans</PrimaryCTA>
      </section>
      <section className="settings-panel">
        <div className="settings-panel-heading">
          <h3>Customer portal</h3>
          <p>
            Portal access becomes available after billing is connected and a
            subscription exists.
          </p>
        </div>
        <PrimaryCTA arrow={false} className="settings-button" disabled variant="secondary">
          Portal not configured
        </PrimaryCTA>
      </section>
    </div>
  );
}

function AppearanceSettingsPage(): ReactElement {
  const [settings, setSettings] = useState(getAppearanceSettings);
  const [error, setError] = useState("");

  useEffect(() => {
    const resolvedTheme =
      settings.theme === "system"
        ? window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light"
        : settings.theme;
    document.documentElement.dataset.theme = resolvedTheme;
    document.documentElement.dataset.density = settings.density;
    document.documentElement.dataset.textScale = settings.textScale;
    window.dispatchEvent(
      new CustomEvent("solokit-theme-change", { detail: settings.theme }),
    );
    try {
      window.localStorage.setItem("solokit-theme", settings.theme);
      window.localStorage.setItem("solokit-density", settings.density);
      window.localStorage.setItem("solokit-text-scale", settings.textScale);
      window.localStorage.setItem("solokit-ai-enabled", String(settings.aiEnabled));
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? `Preferences changed for this visit but could not be saved: ${caughtError.message}`
          : "Preferences changed for this visit but could not be saved.",
      );
    }
  }, [settings]);

  useEffect(() => {
    function syncTheme(event: Event): void {
      const selectedTheme = (
        event as CustomEvent<AppearanceSettings["theme"]>
      ).detail;
      if (
        selectedTheme !== "light" &&
        selectedTheme !== "dark" &&
        selectedTheme !== "system"
      ) {
        return;
      }
      setSettings((current) =>
        current.theme === selectedTheme
          ? current
          : { ...current, theme: selectedTheme },
      );
    }
    window.addEventListener("solokit-theme-change", syncTheme);
    return () => window.removeEventListener("solokit-theme-change", syncTheme);
  }, []);

  function update<K extends keyof AppearanceSettings>(
    key: K,
    value: AppearanceSettings[K],
  ): void {
    setError("");
    setSettings((current) => ({ ...current, [key]: value }));
  }

  return (
    <div className="settings-section">
      <StatusMessage error={error} />
      <section className="settings-panel">
        <fieldset className="settings-choice-group settings-preference-row">
          <legend>Color theme</legend>
          <p>Choose a palette or follow your device setting.</p>
          <div className="settings-choice-row">
            {(["light", "dark", "system"] as const).map((theme) => (
              <label className="settings-choice" key={theme}>
                <input
                  checked={settings.theme === theme}
                  name="theme"
                  onChange={() => update("theme", theme)}
                  type="radio"
                  value={theme}
                />
                <span>
                  {theme === "light"
                    ? "Light"
                    : theme === "dark"
                      ? "Dark"
                      : "System"}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </section>
      <section className="settings-panel">
        <fieldset className="settings-choice-group settings-preference-row">
          <legend>Interface density</legend>
          <p>Set the amount of space and detail in the interface.</p>
          <div className="settings-choice-row">
            {([
              ["normal", "Normal", "Comfortable spacing"],
              ["compact", "Compact", "More content per screen"],
              ["simple", "Simple", "Fewer decorative details"],
            ] as const).map(([density, label, description]) => (
              <label className="settings-choice settings-choice--card" key={density}>
                <input
                  checked={settings.density === density}
                  name="density"
                  onChange={() => update("density", density)}
                  type="radio"
                  value={density}
                />
                <span><strong>{label}</strong><small>{description}</small></span>
              </label>
            ))}
          </div>
        </fieldset>
      </section>
      <section className="settings-panel">
        <fieldset className="settings-choice-group settings-preference-row">
          <legend>Text size</legend>
          <p>Scale text for easier reading.</p>
          <div className="settings-choice-row">
            {([
              ["normal", "Standard"],
              ["large", "Larger"],
            ] as const).map(([textScale, label]) => (
              <label className="settings-choice" key={textScale}>
                <input
                  checked={settings.textScale === textScale}
                  name="text-scale"
                  onChange={() => update("textScale", textScale)}
                  type="radio"
                  value={textScale}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </section>
      <section className="settings-panel settings-toggle-panel">
        <div className="settings-panel-heading">
          <h3>AI features</h3>
          <p>Remember whether AI tools should be available on this device.</p>
        </div>
        <Switch
          ariaLabel="Enable AI features"
          checked={settings.aiEnabled}
          onChange={(enabled) => update("aiEnabled", enabled)}
        />
      </section>
    </div>
  );
}

function DangerSettings({
  onDeleted,
}: {
  onDeleted: () => void;
}): ReactElement {
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function deleteAccount(): Promise<void> {
    if (confirmation !== "DELETE") return;
    setBusy(true);
    setError("");
    const { error: deleteError } = await supabase.functions.invoke("delete-account");
    if (deleteError) {
      setBusy(false);
      let detail = deleteError.message;
      if (deleteError.context instanceof Response) {
        try {
          const responseBody: unknown = await deleteError.context.clone().json();
          if (
            typeof responseBody === "object" &&
            responseBody !== null &&
            "error" in responseBody &&
            typeof responseBody.error === "string"
          ) {
            detail = responseBody.error;
          }
        } catch {
          detail = deleteError.message;
        }
      }
      setError(
        `Account deletion did not complete successfully: ${detail} Some associated data may already have been removed. Retry or contact support if this continues.`,
      );
      return;
    }
    const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
    if (signOutError) {
      setBusy(false);
      setError(`Account deleted, but this device could not sign out: ${signOutError.message}`);
      return;
    }
    onDeleted();
  }

  return (
    <div className="settings-section">
      <StatusMessage error={error} />
      <section className="settings-panel danger-panel">
        <div className="settings-panel-heading">
          <h3>Delete account</h3>
          <p>
            This permanently removes your SoloKit account and profile photo.
            This action cannot be undone.
          </p>
        </div>
        <label className="settings-field">
          <span>Type DELETE to confirm</span>
          <input
            autoComplete="off"
            onChange={(event) => setConfirmation(event.target.value)}
            value={confirmation}
          />
        </label>
        <PrimaryCTA
          arrow={false}
          className="settings-button"
          disabled={busy || confirmation !== "DELETE"}
          onClick={() => void deleteAccount()}
          variant="danger"
        >
          {busy ? "Deleting account..." : "Delete my account"}
        </PrimaryCTA>
      </section>
      <p className="settings-footnote">
        Account deletion requires the deployed <code>delete-account</code>{" "}
        Supabase function. If it is unavailable, no account changes are made.
      </p>
    </div>
  );
}

export { AccountPage, OnboardingPage, SettingsPage };
