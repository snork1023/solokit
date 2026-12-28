import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import {
  Link,
  Navigate,
  NavLink,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import { ChevronDown, Eye, KeyRound, Mail, Pencil, Slash } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { AuthError, User, UserIdentity } from "@supabase/supabase-js";
import AccountLoadingSkeleton, { AccountAuthFormSkeleton } from "../components/AccountLoadingSkeleton";
import AuthAnimation from "../components/AuthAnimation";
import OtpInput from "../components/OtpInput";
import PrimaryCTA from "../components/PrimaryCTA";
import Switch from "../components/Switch";
import { supabase } from "../lib/supabase";
import { showToast } from "../components/toast";
import type { Profile } from "../types/database";

type SettingsPath = "profile" | "billing" | "appearance" | "danger";
type ProviderMethod = "github" | "otp" | "passkey";
type AppearanceSettings = {
  theme: "light" | "dark" | "system";
  density: "normal" | "compact" | "simple";
  textScale: "normal" | "large";
  aiEnabled: boolean;
};

const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY;
const MAX_DISPLAY_NAME_LENGTH = 20;
const ACCEPTED_TERMS_VERSION = "2026-12-21";
const LAST_PROVIDER_KEY = "solokit-last-sign-in-method";
const PENDING_GITHUB_KEY = "solokit-pending-github-sign-in";
const UNDERAGE_DELETION_KEY = "solokit-underage-account-deleted";

function readUnderageDeletion(): string | null {
  try {
    const storedValue = window.sessionStorage.getItem(UNDERAGE_DELETION_KEY);
    return storedValue === "true" ? null : storedValue;
  } catch {
    return null;
  }
}

function setUnderageDeletion(userId?: string): void {
  try {
    if (userId) window.sessionStorage.setItem(UNDERAGE_DELETION_KEY, userId);
    else window.sessionStorage.removeItem(UNDERAGE_DELETION_KEY);
  } catch {
    return;
  }
}

function readLastProvider(): ProviderMethod | null {
  try {
    const method = window.localStorage.getItem(LAST_PROVIDER_KEY);
    return method === "github" || method === "otp" || method === "passkey"
      ? method
      : null;
  } catch {
    return null;
  }
}

function saveLastProvider(method: ProviderMethod | null): void {
  try {
    if (method) window.localStorage.setItem(LAST_PROVIDER_KEY, method);
    else window.localStorage.removeItem(LAST_PROVIDER_KEY);
  } catch {
    return;
  }
}

function setPendingGithub(pending: boolean): void {
  try {
    if (pending) window.sessionStorage.setItem(PENDING_GITHUB_KEY, "github");
    else window.sessionStorage.removeItem(PENDING_GITHUB_KEY);
  } catch {
    return;
  }
}

function consumePendingGithub(): boolean {
  try {
    const pending = window.sessionStorage.getItem(PENDING_GITHUB_KEY) === "github";
    window.sessionStorage.removeItem(PENDING_GITHUB_KEY);
    return pending;
  } catch {
    return false;
  }
}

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

function getPasswordError(password: string, minimumLength = 6): string | null {
  if (password.length < minimumLength) {
    return `Your password must be at least ${minimumLength} characters.`;
  }
  const hasUppercase = /[A-Z]/.test(password);
  const hasLowercase = /[a-z]/.test(password);
  if (!hasUppercase && !hasLowercase) {
    return "Your password must include uppercase and lowercase letters.";
  }
  if (!hasUppercase) return "Your password must include an uppercase letter.";
  if (!hasLowercase) return "Your password must include a lowercase letter.";
  if (!/\d/.test(password)) return "Your password must include a number.";
  return null;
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
  const [checkedPassword, setCheckedPassword] = useState<string | null>(null);

  useEffect(() => {
    if (!password) {
      setCheckedPassword(null);
      return;
    }
    const timer = window.setTimeout(() => setCheckedPassword(password), 600);
    return () => window.clearTimeout(timer);
  }, [password]);

  const message = !password
    ? null
    : password === checkedPassword
      ? getPasswordError(password, minimumLength)
      : "Password not strong enough.";

  return (
    <small aria-live="polite" className="password-feedback" id={id}>
      {message && <><span aria-hidden="true">!</span><span>{message}</span></>}
    </small>
  );
}

function isInvalidOtp(error: AuthError): boolean {
  return (
    error.code === "otp_expired" ||
    error.code === "otp_invalid" ||
    error.code === "invalid_token" ||
    (!error.code && (error.status === 400 || error.status === 403))
  );
}

type DropdownOption = { label: string; value: string };

function CustomDropdown({
  id,
  label,
  invalid,
  options,
  onChange,
  placeholder,
  value,
}: {
  id: string;
  label: string;
  invalid: boolean;
  options: DropdownOption[];
  onChange: (value: string) => void;
  placeholder: string;
  value: string;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<"up" | "down">("down");
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const selectedOption = options.find((option) => option.value === value);
  const filteredOptions = options.filter((option) =>
    option.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  const listboxId = `${id}-listbox`;

  function updatePlacement(): void {
    const bounds = rootRef.current?.getBoundingClientRect();
    if (!bounds) return;
    const estimatedHeight = Math.min(224, filteredOptions.length * 34 + 10);
    const spaceBelow = window.innerHeight - bounds.bottom - 8;
    const spaceAbove = bounds.top - 8;
    setPlacement(
      spaceBelow < estimatedHeight && spaceAbove > spaceBelow ? "up" : "down",
    );
  }

  useEffect(() => {
    if (!open) return;
    function closeOnOutsideClick(event: MouseEvent): void {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    updatePlacement();
    document.addEventListener("mousedown", closeOnOutsideClick);
    window.addEventListener("resize", updatePlacement);
    window.addEventListener("scroll", updatePlacement, true);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick);
      window.removeEventListener("resize", updatePlacement);
      window.removeEventListener("scroll", updatePlacement, true);
    };
  }, [filteredOptions.length, open]);

  useEffect(() => {
    if (!open || filteredOptions.length === 0) return;
    const activeOption = document.getElementById(`${id}-option-${activeIndex}`);
    activeOption?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [activeIndex, filteredOptions.length, id, open]);

  function openDropdown(initialQuery = ""): void {
    const selectedIndex = options.findIndex((option) => option.value === value);
    setQuery(initialQuery);
    setActiveIndex(initialQuery ? 0 : Math.max(0, selectedIndex));
    setOpen(true);
  }

  function closeDropdown(): void {
    setOpen(false);
    setQuery("");
  }

  function selectOption(option: DropdownOption): void {
    onChange(option.value);
    closeDropdown();
  }

  function handleKeyboard(event: React.KeyboardEvent<HTMLElement>): void {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        openDropdown();
        return;
      }
      if (filteredOptions.length === 0) return;
      setActiveIndex((index) =>
        event.key === "ArrowDown"
          ? (index + 1) % filteredOptions.length
          : (index - 1 + filteredOptions.length) % filteredOptions.length,
      );
    } else if (event.key === "Enter") {
      if (open && filteredOptions[activeIndex]) {
        event.preventDefault();
        selectOption(filteredOptions[activeIndex]);
      }
    } else if (event.key === "Escape" || event.key === "Tab") {
      if (open) closeDropdown();
    } else if (event.key === "Backspace" && open) {
      event.preventDefault();
      setQuery((currentQuery) => currentQuery.slice(0, -1));
      setActiveIndex(0);
    } else if (event.key === "Home" && open) {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === "End" && open && filteredOptions.length > 0) {
      event.preventDefault();
      setActiveIndex(filteredOptions.length - 1);
    } else if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey && event.key !== " ") {
      event.preventDefault();
      if (!open) openDropdown(event.key);
      else {
        setQuery((currentQuery) => currentQuery + event.key);
        setActiveIndex(0);
      }
    }
  }

  return (
    <div className="birthday-dropdown" ref={rootRef}>
      <button
        aria-activedescendant={open && filteredOptions.length > 0 ? `${id}-option-${activeIndex}` : undefined}
        aria-controls={listboxId}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-invalid={invalid}
        aria-label={query ? `${label}, filtering by ${query}` : label}
        className={selectedOption ? "birthday-dropdown-trigger" : "birthday-dropdown-trigger is-placeholder"}
        onClick={() => open ? closeDropdown() : openDropdown()}
        onKeyDown={handleKeyboard}
        type="button"
      >
        <span>{selectedOption?.label ?? placeholder}</span>
        <ChevronDown aria-hidden="true" size={16} />
      </button>
      {open && (
        <div className={`birthday-dropdown-menu is-${placement}`}>
          <div aria-label={label} className="birthday-dropdown-options" id={listboxId} role="listbox">
            {filteredOptions.length > 0 && (
              <span
                aria-hidden="true"
                className="birthday-dropdown-indicator"
                style={{ transform: `translateY(${activeIndex * 34}px)` }}
              />
            )}
            {filteredOptions.map((option, index) => (
              <button
                aria-selected={option.value === value}
                className={index === activeIndex ? "is-active" : undefined}
                id={`${id}-option-${index}`}
                key={option.value}
                onClick={() => selectOption(option)}
                onMouseEnter={() => setActiveIndex(index)}
                role="option"
                tabIndex={-1}
                type="button"
              >
                {option.label}
              </button>
            ))}
            {filteredOptions.length === 0 && (
              <p className="birthday-dropdown-empty">No matches</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function isMissingAccountOtpError(error: AuthError): boolean {
  const detail = `${error.code ?? ""} ${error.message}`;
  return /user_not_found|email_not_found|(?:user|account).*(?:not found|does not exist)|signups? (?:not allowed|disabled)|otp signup/i.test(detail);
}

function hasEmailIdentity(user: User): boolean {
  return (
    user.app_metadata.provider === "email" ||
    user.app_metadata.providers?.includes("email") === true ||
    user.identities?.some((identity) => identity.provider === "email") === true
  );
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
  const normalizedMetadataName = typeof metadataName === "string" ? metadataName.trim() : "";
  const displayName = normalizedMetadataName && normalizedMetadataName.length <= MAX_DISPLAY_NAME_LENGTH
    ? normalizedMetadataName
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

function AccountShell({ children }: { children: ReactNode }): ReactElement {
  return (
    <main className="account-shell">
      <div className="account-auth-pane">
        <div className="account-auth-inner">
          <Link aria-label="SoloKit home" className="account-brand" to="/">
            <img alt="" aria-hidden="true" src="/logo.svg" />
          </Link>
          {children}
        </div>
      </div>
      <AuthAnimation />
    </main>
  );
}

const AUTH_PATHS = {
  login: "/auth/login",
  loginPassword: "/auth/login/password",
  loginCode: "/auth/login/code",
  loginVerify: "/auth/login/verify",
  signup: "/auth/signup",
  signupVerify: "/auth/signup/verify",
  reset: "/auth/reset",
  resetVerify: "/auth/reset/verify",
  resetPassword: "/auth/reset/password",
  resetDone: "/auth/reset/done",
  mfa: "/auth/mfa",
  onboarding: "/auth/onboarding",
  onboardingSecurity: "/auth/onboarding/security",
  onboardingProfile: "/auth/onboarding/profile",
} as const;

const KNOWN_AUTH_PATHS = new Set<string>(Object.values(AUTH_PATHS));

// Maps the old ?mode= URLs (and anything unknown) to a real path. The other
// query params and the hash are kept because Supabase returns OAuth data there.
function getLegacyAuthRedirect(search: string, hash: string): string {
  const params = new URLSearchParams(search);
  const mode = params.get("mode");
  params.delete("mode");
  const pathname =
    mode === "signup"
      ? AUTH_PATHS.signup
      : mode === "onboarding"
        ? AUTH_PATHS.onboarding
        : AUTH_PATHS.login;
  const query = params.toString();
  return `${pathname}${query ? `?${query}` : ""}${hash}`;
}

function AccountPage(): ReactElement {
  const location = useLocation();
  const reduceMotion = useReducedMotion();
  const path = location.pathname.replace(/\/+$/, "");

  if (!KNOWN_AUTH_PATHS.has(path)) {
    return <Navigate replace to={getLegacyAuthRedirect(location.search, location.hash)} />;
  }

  const isOnboarding = path.startsWith(AUTH_PATHS.onboarding);
  const isSignup = path.startsWith(AUTH_PATHS.signup);
  return (
    <AccountShell>
      <AnimatePresence initial={false} mode="wait">
        <motion.div
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          initial={{ opacity: 0 }}
          key={isOnboarding ? "onboarding" : isSignup ? "signup" : "login"}
          transition={{ duration: reduceMotion ? 0 : 0.12 }}
        >
          {/* path is a prop so the form that is fading out keeps its own screen */}
          {isOnboarding ? <OnboardingPage /> : <AccountForm isSignup={isSignup} path={path} />}
        </motion.div>
      </AnimatePresence>
    </AccountShell>
  );
}

function AccountForm({ isSignup, path }: { isSignup: boolean; path: string }): ReactElement {
  const navigate = useNavigate();
  // useNavigate() changes identity when the path changes, so effects that must
  // run only once read it from a ref.
  const navigateRef = useRef(navigate);
  const emailInputRef = useRef<HTMLInputElement>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [lastProvider, setLastProvider] = useState<ProviderMethod | null>(readLastProvider);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaTheme, setCaptchaTheme] =
    useState<TurnstileTheme>(getTurnstileTheme);
  const [showPassword, setShowPassword] = useState(false);
  const [otpStatus, setOtpStatus] = useState<"idle" | "error" | "success">("idle");
  const [profileRetryUser, setProfileRetryUser] = useState<User | null>(null);
  const [mfaChallenge, setMfaChallenge] = useState<{
    challengeId: string;
    factorId: string;
  } | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [resendCaptchaRequested, setResendCaptchaRequested] = useState(false);
  const [emailOtp, setEmailOtp] = useState("");
  const [recoveryOtp, setRecoveryOtp] = useState("");
  const [recoveryVerified, setRecoveryVerified] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const turnstileRef = useRef<TurnstileInstance | null>(null);
  const otpVerificationInProgress = useRef(false);
  const recoveryOtpVerificationInProgress = useRef(false);

  // The URL is the only source of truth for which screen is showing.
  const passwordStep = path === AUTH_PATHS.loginPassword;
  const awaitingLoginOtp =
    path === AUTH_PATHS.loginVerify || path === AUTH_PATHS.signupVerify;
  const passwordLogin =
    !isSignup && path !== AUTH_PATHS.loginCode && path !== AUTH_PATHS.loginVerify;
  const recoveryStep =
    path === AUTH_PATHS.reset
      ? "email"
      : path === AUTH_PATHS.resetVerify
        ? "otp"
        : path === AUTH_PATHS.resetPassword
          ? "password"
          : path === AUTH_PATHS.resetDone
            ? "done"
            : null;
  const onMfaStep = path === AUTH_PATHS.mfa;

  function rememberProvider(method: ProviderMethod | null): void {
    setLastProvider(method);
    setPendingGithub(false);
    saveLastProvider(method);
  }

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
    setRecoveryVerified(false);
    setPasswordConfirmation("");
    navigate(AUTH_PATHS.reset);
  }

  function changeEmail(): void {
    resetCaptcha();
    navigate(isSignup ? AUTH_PATHS.signup : AUTH_PATHS.loginCode);
  }

  // Clears per-screen input on every path change, including browser back/forward.
  useEffect(() => {
    setPassword("");
    setPasswordConfirmation("");
    setShowPassword(false);
    setEmailOtp("");
    setRecoveryOtp("");
    setOtpStatus("idle");
    setResendCaptchaRequested(false);
    setError("");
    setMessage("");
  }, [path]);

  useEffect(() => {
    let active = true;
    async function checkExistingSession(): Promise<void> {
      try {
        const { data, error: authError } = await supabase.auth.getUser();
        if (!active) return;
        if (authError && authError.name !== "AuthSessionMissingError") {
          setError(authError.message);
          return;
        }
        const githubCallback = consumePendingGithub();
        if (!data.user) return;
        if (githubCallback) {
          setLastProvider("github");
          saveLastProvider("github");
        }
        navigateRef.current(AUTH_PATHS.onboarding, { replace: true });
      } catch (caughtError) {
        if (active) {
          setError(
            caughtError instanceof Error
              ? caughtError.message
              : "We couldn't check your account. Try again.",
          );
        }
      } finally {
        if (active) setCheckingSession(false);
      }
    }

    void checkExistingSession();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    function syncLastProvider(event: StorageEvent): void {
      if (event.key === LAST_PROVIDER_KEY || event.key === null) {
        setLastProvider(readLastProvider());
      }
    }
    window.addEventListener("storage", syncLastProvider);
    return () => window.removeEventListener("storage", syncLastProvider);
  }, []);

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
    if (!passwordLogin) {
      await requestLoginOtp();
      return;
    }
    setError("");
    setMessage("");
    if (!passwordStep) {
      navigate(AUTH_PATHS.loginPassword);
      return;
    }

    const token = requireCaptchaToken();
    if (!token) return;

    setBusy(true);
    try {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
        options: { captchaToken: token },
      });
      if (signInError) throw signInError;
      rememberProvider(null);
      await continueWithUser(data.user);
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
      navigate(AUTH_PATHS.resetVerify);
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

    const verifyPath = isSignup ? AUTH_PATHS.signupVerify : AUTH_PATHS.loginVerify;
    setBusy(true);
    try {
      const { error: otpError } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: {
          captchaToken: token,
          shouldCreateUser: isSignup ? true : false,
        },
      });
      if (otpError && !isSignup && isMissingAccountOtpError(otpError)) {
        navigate(verifyPath);
        setResendCooldown(60);
        setMessage("If an account exists for this email, a sign-in code is on its way.");
        return;
      }
      if (otpError) throw otpError;
      navigate(verifyPath);
      setResendCooldown(60);
      setMessage(
        isSignup
          ? "Check your email for a verification code."
          : "If an account exists for this email, a sign-in code is on its way.",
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

  async function continueWithUser(user: User): Promise<void> {
    setProfileRetryUser(user);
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
      setMfaCode("");
      setProfileRetryUser(null);
      navigate(AUTH_PATHS.mfa, { replace: true });
      return;
    }
    setProfileRetryUser(null);
    navigate(AUTH_PATHS.onboarding, { replace: true });
  }

  async function verifyLoginMfa(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!mfaChallenge) return;
    setBusy(true);
    setError("");
    const { error: verifyError } = await supabase.auth.mfa.verify({
      challengeId: mfaChallenge.challengeId,
      factorId: mfaChallenge.factorId,
      code: mfaCode.replace(/\s/g, ""),
    });
    if (verifyError) {
      setBusy(false);
      setError(verifyError.message);
      return;
    }
    setBusy(false);
    navigate(AUTH_PATHS.onboarding, { replace: true });
  }

  async function verifyLoginOtpCode(code: string): Promise<void> {
    if (otpVerificationInProgress.current || !/^\d{6}$/.test(code)) return;
    otpVerificationInProgress.current = true;
    setError("");
    setMessage("");
    setBusy(true);
    let invalidCode = false;
    try {
      const { data, error: verifyError } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token: code,
        type: "email",
      });
      if (verifyError) {
        invalidCode = isInvalidOtp(verifyError);
        if (invalidCode) setOtpStatus("error");
        throw verifyError;
      }
      if (!data.session) {
        throw new Error(
          "The code was accepted but no sign-in session was created. Request a new code and try again.",
        );
      }
      rememberProvider("otp");
      setOtpStatus("success");
      await new Promise<void>((resolve) => window.setTimeout(resolve, 600));
      await continueWithUser(data.session.user);
    } catch (caughtError) {
      if (invalidCode) setEmailOtp("");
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
          shouldCreateUser: isSignup ? true : false,
        },
      });
      if (otpError && !isSignup && isMissingAccountOtpError(otpError)) {
        setEmailOtp("");
        setOtpStatus("idle");
        setResendCooldown(60);
        setMessage("If an account exists for this email, a new sign-in code is on its way.");
        return;
      }
      if (otpError) throw otpError;
      setEmailOtp("");
      setOtpStatus("idle");
      setResendCooldown(60);
      setMessage(
        isSignup
          ? "A new verification code is on its way."
          : "If an account exists for this email, a new sign-in code is on its way.",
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
    let invalidCode = false;
    try {
      const { data, error: verifyError } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token: code,
        type: "recovery",
      });
      if (verifyError) {
        invalidCode = isInvalidOtp(verifyError);
        if (invalidCode) setOtpStatus("error");
        throw verifyError;
      }
      if (!data.session) {
        throw new Error("The recovery code could not be verified. Request a new code and try again.");
      }
      rememberProvider(null);
      setOtpStatus("success");
      await new Promise<void>((resolve) => window.setTimeout(resolve, 600));
      setRecoveryVerified(true);
      navigate(AUTH_PATHS.resetPassword, { replace: true });
    } catch (caughtError) {
      if (invalidCode) setRecoveryOtp("");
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
      setOtpStatus("idle");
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
    const passwordError = getPasswordError(password);
    if (passwordError) {
      setError(passwordError);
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
      navigate(AUTH_PATHS.resetDone, { replace: true });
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
    setPendingGithub(true);
    try {
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${window.location.origin}/auth${isSignup ? "?mode=signup" : ""}`, // kept: already allowed in Supabase
        },
      });
      if (oauthError) {
        setPendingGithub(false);
        setError(oauthError.message);
      }
    } catch (caughtError) {
      setPendingGithub(false);
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "We couldn't start provider sign-in. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function signInWithPasskey(): Promise<void> {
    setError("");
    setMessage("");
    const token = requireCaptchaToken();
    if (!token) return;
    setBusy(true);
    try {
      const { data, error: passkeyError } = await supabase.auth.signInWithPasskey({
        options: { captchaToken: token },
      });
      if (passkeyError) throw passkeyError;
      if (!data?.user || !data.session) {
        throw new Error("We couldn't sign you in with that passkey. Try again.");
      }
      rememberProvider("passkey");
      await continueWithUser(data.user);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "We couldn't sign you in with a passkey. Try again.",
      );
    } finally {
      setBusy(false);
      resetCaptcha();
    }
  }

  if (checkingSession) {
    return <AccountAuthFormSkeleton mode={isSignup ? "signup" : "login"} />;
  }

  // Later steps rely on in-memory data, which a refresh or a typed URL lacks.
  const emailStep = isSignup ? AUTH_PATHS.signup : AUTH_PATHS.loginCode;
  if (awaitingLoginOtp && !email) return <Navigate replace to={emailStep} />;
  if (passwordStep && !email) return <Navigate replace to={AUTH_PATHS.login} />;
  if (recoveryStep === "otp" && !email) return <Navigate replace to={AUTH_PATHS.reset} />;
  if ((recoveryStep === "password" || recoveryStep === "done") && !recoveryVerified) {
    return <Navigate replace to={AUTH_PATHS.reset} />;
  }
  if (onMfaStep && !mfaChallenge && !profileRetryUser) {
    return <Navigate replace to={AUTH_PATHS.login} />;
  }

  return (
      <section aria-labelledby="account-title" className="account-card account-auth-form">
        <StatusMessage error={error} message={message} />
        <div className="account-heading">
        <h1 id="account-title">
          {recoveryStep === "email"
            ? "Reset password"
            : recoveryStep === "otp"
              ? "Check your email"
              : recoveryStep === "password"
                ? "New password"
                : recoveryStep === "done"
                  ? "Password updated"
                  : profileRetryUser
                    ? "Continue to your account"
                  : mfaChallenge
                    ? "Verify your identity"
                  : awaitingLoginOtp
                    ? "Check your email"
                    : passwordLogin
                      ? "Log in"
                      : isSignup ? "Create your account" : "Log in with a code"}
        </h1>
        </div>
        <p className="account-intro">
          {recoveryStep === "email"
            ? "Enter the email address for your account."
            : recoveryStep === "otp"
              ? <>If an account exists for <strong>{email}</strong>, enter the code sent to your email.</>
              : recoveryStep === "password"
                ? "Choose a password you have not used before."
                : recoveryStep === "done"
                  ? "Your password has been changed."
                  : profileRetryUser
                    ? "We couldn't load your account details."
                  : mfaChallenge
                    ? "Enter the code from your authenticator app."
                  : awaitingLoginOtp
                    ? isSignup ? (
                        <>
                          Enter the 6-digit code sent to <strong>{email}</strong>.
                        </>
                      ) : (
                        <>
                          If an account exists for <strong>{email}</strong>, enter its 6-digit code.
                        </>
                      )
                    : passwordLogin
                      ? "Welcome back to SoloKit."
                      : isSignup ? "Create your SoloKit account." : "We'll email you a sign-in code."}
        </p>

        {!profileRetryUser &&
          !mfaChallenge &&
          !awaitingLoginOtp &&
          (isSignup || passwordLogin) &&
          recoveryStep === null && (
          <div aria-label="Continue with a provider" className="oauth-actions">
            <PrimaryCTA
              arrow={false}
              className="settings-button auth-provider-button"
              disabled={busy}
              onClick={() => void signInWithProvider("github")}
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
            {!isSignup && passwordLogin && (
              <>
                <PrimaryCTA
                  arrow={false}
                  className="settings-button auth-provider-button"
                  disabled={busy}
                  onClick={() => {
                    resetCaptcha();
                    navigate(AUTH_PATHS.loginCode);
                  }}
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
              </>
            )}
          </div>
        )}

        {!profileRetryUser &&
          !mfaChallenge &&
          !awaitingLoginOtp &&
          (isSignup || passwordLogin) &&
          recoveryStep === null && (
          <div aria-hidden="true" className="account-divider">
            <span>Or</span>
          </div>
        )}

        {profileRetryUser ? (
          <div className="settings-form">
            <PrimaryCTA
              arrow={false}
              className="settings-button account-submit"
              disabled={busy}
              onClick={() => {
                setError("");
                setBusy(true);
                void continueWithUser(profileRetryUser)
                  .catch(() => setError("We couldn't load your account. Try again."))
                  .finally(() => setBusy(false));
              }}
              variant="primary"
            >
              {busy ? "Loading..." : "Try again"}
            </PrimaryCTA>
          </div>
        ) : mfaChallenge ? (
          <form className="settings-form" onSubmit={(event) => void verifyLoginMfa(event)}>
            <label className="settings-field">
              <span>Authenticator code</span>
              <input
                autoComplete="one-time-code"
                autoFocus
                inputMode="numeric"
                maxLength={8}
                onChange={(event) => setMfaCode(event.target.value.replace(/\s/g, ""))}
                pattern="[0-9]{6,8}"
                required
                value={mfaCode}
              />
            </label>
            <PrimaryCTA
              arrow={false}
              className="settings-button account-submit"
              disabled={busy}
              type="submit"
              variant="primary"
            >
              {busy ? "Verifying..." : "Continue"}
            </PrimaryCTA>
          </form>
        ) : awaitingLoginOtp ? (
          <form
            className="settings-form account-otp-form"
            onSubmit={(event) => {
              event.preventDefault();
              void verifyLoginOtpCode(emailOtp);
            }}
          >
            <OtpInput
              disabled={busy}
              onChange={(value) => {
                setOtpStatus("idle");
                setEmailOtp(value);
              }}
              onComplete={(code) => void verifyLoginOtpCode(code)}
              status={otpStatus}
              value={emailOtp}
            />
            {resendCaptchaRequested && renderCaptcha()}
            <PrimaryCTA
              arrow={false}
              className="settings-button account-submit"
              disabled={busy}
              type="submit"
              variant="primary"
            >
              {busy ? "Verifying..." : "Continue"}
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
                  void resendLoginOtp();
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
            <PrimaryCTA
              arrow={false}
              className="settings-text-button"
              disabled={busy}
              onClick={changeEmail}
              variant="ghost"
            >
              Wrong email?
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
            <PrimaryCTA
              arrow={false}
              className="settings-button account-submit"
              disabled={busy || !captchaToken}
              type="submit"
              variant="primary"
            >
              {busy ? "Sending code..." : "Send recovery code"}
            </PrimaryCTA>
            <p className="account-flow-link">
              Remembered your password?{" "}
              <PrimaryCTA
                arrow={false}
                className="settings-text-button"
                disabled={busy}
                onClick={() => {
                  resetCaptcha();
                  navigate(AUTH_PATHS.loginPassword);
                }}
                variant="ghost"
              >
                Log in
              </PrimaryCTA>
            </p>
          </form>
        ) : recoveryStep === "otp" ? (
          <form
            className="settings-form account-otp-form"
            onSubmit={(event) => {
              event.preventDefault();
              void verifyRecoveryOtpCode(recoveryOtp);
            }}
          >
            <OtpInput
              disabled={busy}
              onChange={(value) => {
                setOtpStatus("idle");
                setRecoveryOtp(value);
              }}
              onComplete={(code) => void verifyRecoveryOtpCode(code)}
              status={otpStatus}
              value={recoveryOtp}
            />
            {resendCaptchaRequested && renderCaptcha()}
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
            <p className="account-flow-link">
              Wrong email?{" "}
              <PrimaryCTA
                arrow={false}
                className="settings-text-button"
                disabled={busy}
                onClick={() => {
                  resetCaptcha();
                  navigate(AUTH_PATHS.reset);
                }}
                variant="ghost"
              >
                Change email
              </PrimaryCTA>
            </p>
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
          <PrimaryCTA className="account-submit" to={AUTH_PATHS.onboarding}>
            Continue to SoloKit
          </PrimaryCTA>
        ) : (
          <form
            className="settings-form"
            onSubmit={(event) => void submit(event)}
          >
            <div className="settings-field">
              <label htmlFor="account-login-email">Email address</label>
              <div className="account-input-wrap">
                <input
                  autoComplete="email"
                  id="account-login-email"
                  onChange={(event) => setEmail(event.target.value)}
                  readOnly={passwordLogin && passwordStep}
                  ref={emailInputRef}
                  required
                  type="email"
                  value={email}
                />
                {passwordLogin && passwordStep && (
                  <PrimaryCTA
                    aria-label="Edit email address"
                    arrow={false}
                    className="account-input-action"
                    disabled={busy}
                    onClick={() => {
                      navigate(AUTH_PATHS.login);
                      resetCaptcha();
                      emailInputRef.current?.focus();
                    }}
                    title="Edit email address"
                    variant="ghost"
                  >
                    <Pencil aria-hidden="true" size={17} />
                  </PrimaryCTA>
                )}
              </div>
            </div>
            {passwordLogin && passwordStep && (
              <div className="settings-field account-password-reveal">
                <div className="account-field-heading">
                  <label htmlFor="account-login-password">Password</label>
                  <PrimaryCTA
                    arrow={false}
                    className="settings-text-button account-forgot-password"
                    disabled={busy}
                    onClick={beginPasswordReset}
                    variant="ghost"
                  >
                    Forgot password?
                  </PrimaryCTA>
                </div>
                <div className="account-input-wrap">
                  <input
                    autoComplete="current-password"
                    autoFocus
                    id="account-login-password"
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    type={showPassword ? "text" : "password"}
                    value={password}
                  />
                  <PrimaryCTA
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    arrow={false}
                    className="account-input-action"
                    disabled={busy}
                    onClick={() => setShowPassword((visible) => !visible)}
                    title={showPassword ? "Hide password" : "Show password"}
                    variant="ghost"
                  >
                    <span className="account-password-icon">
                      <Eye aria-hidden="true" size={20} />
                      <Slash aria-hidden="true" className={`account-password-slash${showPassword ? " is-visible" : ""}`} size={20} />
                    </span>
                  </PrimaryCTA>
                </div>
              </div>
            )}
            {renderCaptcha()}
            <PrimaryCTA
              arrow={false}
              className="settings-button account-submit"
              disabled={busy || ((!passwordLogin || passwordStep) && !captchaToken)}
              type="submit"
              variant="primary"
            >
              {busy ? (passwordLogin ? "Logging in..." : "Sending code...") : passwordLogin && passwordStep ? "Log in" : "Continue"}
            </PrimaryCTA>
          </form>
        )}

        {!profileRetryUser && !mfaChallenge && !awaitingLoginOtp &&
          recoveryStep === null && (isSignup || passwordLogin) && (
          <p className="account-switch">
            {isSignup ? "Already have an account? " : "Don't have an account? "}
            <Link to={isSignup ? AUTH_PATHS.login : AUTH_PATHS.signup}>
              {isSignup ? "Log in" : "Create your account"}
            </Link>
          </p>
        )}

        {recoveryStep === null &&
          !mfaChallenge &&
          !awaitingLoginOtp && (
          <p className="account-legal">
            By continuing, you agree to our{" "}
            <Link to="/terms">Terms of Service</Link> and{" "}
            <Link to="/privacy">Privacy Policy</Link>.
          </p>
        )}
      </section>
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

  async function updatePassword(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError("");
    const passwordError = getPasswordError(password);
    if (passwordError) {
      setError(passwordError);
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

function OnboardingPage(): ReactElement {
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [birthMonth, setBirthMonth] = useState("");
  const [birthDay, setBirthDay] = useState("");
  const [birthYear, setBirthYear] = useState("");
  const [birthDateError, setBirthDateError] = useState("");
  const [underageDeleted, setUnderageDeleted] = useState(Boolean(readUnderageDeletion()));
  const [signOutFailed, setSignOutFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const currentYear = new Date().getUTCFullYear();
  const daysInMonth = birthMonth && birthYear
    ? new Date(Date.UTC(Number(birthYear), Number(birthMonth), 0)).getUTCDate()
    : 31;
  const setupStep = profile?.account_setup_completed ? 2 : 1;
  const needsPassword = Boolean(user && hasEmailIdentity(user));

  useEffect(() => {
    let active = true;
    async function loadOnboarding(): Promise<void> {
      const deletedUserId = readUnderageDeletion();
      const { data, error: userError } = await supabase.auth.getUser();
      if (!active) return;
      if (data.user && deletedUserId && data.user.id !== deletedUserId) {
        setUnderageDeletion();
        setUnderageDeleted(false);
      } else if (underageDeleted || deletedUserId) {
        setUnderageDeleted(true);
        setLoading(false);
        return;
      }
      if (userError || !data.user) {
        if (userError && userError.name !== "AuthSessionMissingError") {
          setError(userError.message);
        } else {
          navigateRef.current(AUTH_PATHS.signup, { replace: true });
        }
        setLoading(false);
        return;
      }

      try {
        const accountProfile = await loadOrCreateProfile(data.user);
        if (!active) return;
        if (accountProfile.onboarding_completed) {
          navigateRef.current("/settings/profile", { replace: true });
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
  }, [underageDeleted]);

  // The saved profile decides the step; the URL follows it.
  useEffect(() => {
    if (!profile) return;
    navigateRef.current(
      profile.account_setup_completed
        ? AUTH_PATHS.onboardingProfile
        : AUTH_PATHS.onboardingSecurity,
      { replace: true },
    );
  }, [profile]);

  async function clearDeletedSession(): Promise<boolean> {
    setBusy(true);
    setError("");
    try {
      const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
      if (signOutError) throw signOutError;
      setSignOutFailed(false);
      return true;
    } catch {
      setSignOutFailed(true);
      setError("Your account was deleted, but this device could not finish signing out. Try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function leaveDeletedAccount(): Promise<void> {
    if (!await clearDeletedSession()) return;
    setUnderageDeletion();
    navigate("/", { replace: true });
  }

  async function completeAccountSetup(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!user || !profile) return;
    const passwordValidationError = needsPassword ? getPasswordError(password) : null;
    if (passwordValidationError) {
      setError(passwordValidationError);
      return;
    }
    if (!termsAccepted) {
      setError("Agree to the Terms of Service and Privacy Policy to continue.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      if (needsPassword) {
        const { error: updatePasswordError } = await supabase.auth.updateUser({ password });
        if (updatePasswordError) throw updatePasswordError;
      }
      const { data: setupResult, error: setupError } = await supabase.functions.invoke<{ status: "completed" }>(
        "complete-account-setup",
        {
          body: {
            acceptedTerms: true,
            termsVersion: ACCEPTED_TERMS_VERSION,
          },
        },
      );
      if (setupError) throw setupError;
      if (setupResult?.status !== "completed") {
        throw new Error("Account setup could not be confirmed. Try again.");
      }
      const updatedProfile = await loadOrCreateProfile(user);
      setPassword("");
      setShowPassword(false);
      setProfile(updatedProfile);
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "We couldn't save your account setup. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function completeOnboarding(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!user || !profile) return;
    const name = displayName.trim();
    if (!name || name.length > MAX_DISPLAY_NAME_LENGTH) {
      setError(`Enter a display name between 1 and ${MAX_DISPLAY_NAME_LENGTH} characters.`);
      return;
    }
    if (!birthMonth || !birthDay || !birthYear || Number(birthDay) > daysInMonth) {
      setBirthDateError("Enter a valid date of birth.");
      return;
    }

    setBusy(true);
    setError("");
    setBirthDateError("");
    try {
      const { data, error: setupError } = await supabase.functions.invoke<{ status: "completed" | "underage_deleted" }>(
        "complete-onboarding",
        {
          body: {
            displayName: name,
            birthDate: `${birthYear}-${birthMonth.padStart(2, "0")}-${birthDay.padStart(2, "0")}`,
          },
        },
      );
      if (setupError) {
        let detail = setupError.message;
        if (setupError.context instanceof Response) {
          try {
            const responseBody: unknown = await setupError.context.clone().json();
            if (typeof responseBody === "object" && responseBody !== null && "error" in responseBody && typeof responseBody.error === "string") {
              detail = responseBody.error;
            }
          } catch {
            detail = setupError.message;
          }
          if (setupError.context.status === 400 && detail.toLowerCase().includes("date of birth")) {
            setBirthDateError(detail);
            return;
          }
        }
        throw new Error(detail);
      }
      if (data?.status === "underage_deleted") {
        setUnderageDeletion(user.id);
        setUnderageDeleted(true);
        setPendingGithub(false);
        saveLastProvider(null);
        return;
      }
      if (data?.status !== "completed") throw new Error("Account setup could not be confirmed. Try again.");
      notifyProfileUpdated();
      navigate("/settings/profile", { replace: true });
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "We couldn't complete account setup. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <AccountAuthFormSkeleton mode="onboarding" />;
  }
  if (underageDeleted) {
    return (
      <section aria-labelledby="minimum-age-title" className="account-card">
        <h1 id="minimum-age-title">You must be 13 or older</h1>
        <p className="account-intro">Your account has been deleted because SoloKit is for people aged 13 and over.</p>
        <StatusMessage error={error} />
        <PrimaryCTA
          arrow={false}
          className="account-submit"
          disabled={busy}
          onClick={() => void leaveDeletedAccount()}
          variant="primary"
        >
          {busy ? "Signing out..." : signOutFailed ? "Retry return home" : "Return home"}
        </PrimaryCTA>
      </section>
    );
  }
  if (!user || !profile) {
    return (
      <section className="account-card">
        <p className="eyebrow">PROFILE SETUP</p>
        <h1>We couldn't load your profile.</h1>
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
    );
  }

  return (
      <section aria-labelledby="onboarding-title" className="account-card">
        <div aria-label={`Step ${setupStep} of 2`} className="account-progress" role="progressbar" aria-valuemax={2} aria-valuemin={1} aria-valuenow={setupStep}>
          <span className="is-complete" />
          <span className={setupStep === 2 ? "is-complete" : ""} />
        </div>
        <p className="eyebrow">STEP {setupStep} OF 2</p>
        <h1 id="onboarding-title">
          {setupStep === 1 ? "Secure your account" : "Welcome to SoloKit"}
        </h1>
        <p className="account-intro">
          {setupStep === 1
            ? needsPassword
              ? "Create a password and accept the terms to continue."
              : "Accept the terms to continue setting up your account."
            : "Choose a display name and confirm your age to finish setting up your account."}
        </p>
        {setupStep === 1 ? (
          <form className="settings-form" onSubmit={(event) => void completeAccountSetup(event)}>
            {needsPassword && (
              <div className="settings-field account-password-reveal">
                <label htmlFor="onboarding-password">Password</label>
                <div className="account-input-wrap">
                  <input
                    autoComplete="new-password"
                    aria-describedby="onboarding-password-requirements"
                    autoFocus
                    id="onboarding-password"
                    minLength={6}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    type={showPassword ? "text" : "password"}
                    value={password}
                  />
                  <PrimaryCTA
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    arrow={false}
                    className="account-input-action"
                    disabled={busy}
                    onClick={() => setShowPassword((visible) => !visible)}
                    title={showPassword ? "Hide password" : "Show password"}
                    variant="ghost"
                  >
                    <span className="account-password-icon">
                      <Eye aria-hidden="true" size={20} />
                      <Slash aria-hidden="true" className={`account-password-slash${showPassword ? " is-visible" : ""}`} size={20} />
                    </span>
                  </PrimaryCTA>
                </div>
                <PasswordRequirements id="onboarding-password-requirements" password={password} />
              </div>
            )}
            <label className="signup-consent">
              <input
                checked={termsAccepted}
                onChange={(event) => setTermsAccepted(event.target.checked)}
                required
                type="checkbox"
              />
              <span>
                I agree to the <a href="/terms" rel="noopener noreferrer" target="_blank">Terms of Service</a> and <a href="/privacy" rel="noopener noreferrer" target="_blank">Privacy Policy</a>.
              </span>
            </label>
            <StatusMessage error={error} />
            <PrimaryCTA arrow={false} className="settings-button account-submit" disabled={busy || !termsAccepted} type="submit" variant="primary">
              {busy ? "Saving..." : "Continue"}
            </PrimaryCTA>
          </form>
        ) : (
        <form
          className="settings-form"
          onSubmit={(event) => void completeOnboarding(event)}
        >
          <label className="settings-field">
            <span>Display name</span>
            <input
              autoComplete="name"
              autoFocus
              maxLength={MAX_DISPLAY_NAME_LENGTH}
              onChange={(event) => setDisplayName(event.target.value)}
              required
              value={displayName}
            />
          </label>
          <fieldset aria-describedby="birthdate-error" className="settings-field birthday-field">
            <legend>Date of birth</legend>
            <div className="birthday-grid">
              <CustomDropdown
                id="birth-month"
                invalid={Boolean(birthDateError)}
                label="Birth month"
                onChange={(nextMonth) => {
                  if (nextMonth && birthYear && Number(birthDay) > new Date(Date.UTC(Number(birthYear), Number(nextMonth), 0)).getUTCDate()) setBirthDay("");
                  setBirthMonth(nextMonth);
                  setBirthDateError("");
                }}
                options={["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"].map((month, index) => ({
                  label: month,
                  value: String(index + 1),
                }))}
                placeholder="Month"
                value={birthMonth}
              />
              <CustomDropdown
                id="birth-day"
                invalid={Boolean(birthDateError)}
                label="Birth day"
                onChange={(nextDay) => {
                  setBirthDay(nextDay);
                  setBirthDateError("");
                }}
                options={Array.from({ length: daysInMonth }, (_, index) => ({
                  label: String(index + 1),
                  value: String(index + 1),
                }))}
                placeholder="Day"
                value={birthDay}
              />
              <CustomDropdown
                id="birth-year"
                invalid={Boolean(birthDateError)}
                label="Birth year"
                onChange={(nextYear) => {
                  if (nextYear && birthMonth && Number(birthDay) > new Date(Date.UTC(Number(nextYear), Number(birthMonth), 0)).getUTCDate()) setBirthDay("");
                  setBirthYear(nextYear);
                  setBirthDateError("");
                }}
                options={Array.from({ length: currentYear - 1899 }, (_, index) => ({
                  label: String(currentYear - index),
                  value: String(currentYear - index),
                }))}
                placeholder="Year"
                value={birthYear}
              />
            </div>
            <span className="birthday-error" id="birthdate-error" role="alert">{birthDateError}</span>
          </fieldset>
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
        )}
      </section>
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
          `${AUTH_PATHS.login}?redirectTo=${encodeURIComponent(location.pathname)}`,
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
            navigate(AUTH_PATHS.onboarding, { replace: true });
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
        section={activeSection}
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
  if (!user) return <Navigate replace to={AUTH_PATHS.login} />;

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
            <DangerSettings onDeleted={() => navigate(AUTH_PATHS.signup)} />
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
    if (!name || name.length > MAX_DISPLAY_NAME_LENGTH) {
      setError(`Enter a display name between 1 and ${MAX_DISPLAY_NAME_LENGTH} characters.`);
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

  async function requireRecentMfa(): Promise<boolean> {
    const { data: assurance, error: assuranceError } =
      await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (assuranceError) {
      setError(assuranceError.message);
      return false;
    }
    if (assurance.currentLevel === "aal2" || assurance.nextLevel !== "aal2") return true;
    setError("Verify your authenticator by signing out and signing in again before changing account security.");
    return false;
  }

  async function requestEmailChange(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!await requireRecentMfa()) return;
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
    if (!await requireRecentMfa()) return;
    const passwordError = getPasswordError(newPassword);
    if (passwordError) {
      setError(passwordError);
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

  async function addPasskey(): Promise<void> {
    if (!await requireRecentMfa()) return;
    setBusy("passkey");
    setError("");
    setMessage("");
    try {
      const { error: passkeyError } = await supabase.auth.registerPasskey();
      if (passkeyError) throw passkeyError;
      setMessage("Your passkey is ready to use the next time you log in.");
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "We couldn't add your passkey. Try again.",
      );
    } finally {
      setBusy("");
    }
  }

  async function linkProvider(provider: "github"): Promise<void> {
    if (!await requireRecentMfa()) return;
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
    if (!await requireRecentMfa()) return;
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
    if (totpFactors.length > 0 && !await requireRecentMfa()) return;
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
    if (!await requireRecentMfa()) return;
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
                  Choose the name shown on your SoloKit account, up to {MAX_DISPLAY_NAME_LENGTH} characters.
                </p>
                <label className="settings-field">
                  <span>Display name</span>
                  <input
                    autoComplete="name"
                    autoFocus
                    maxLength={MAX_DISPLAY_NAME_LENGTH}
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
                  Use at least 6 characters, including uppercase and lowercase letters and a number.
                </p>
                <label className="settings-field">
                  <span>New password</span>
                  <input
                    autoComplete="new-password"
                    aria-describedby="profile-password-requirements"
                    autoFocus
                    minLength={6}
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
                    minLength={6}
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
          <h3>Passkeys</h3>
          <p>Use your device or password manager to log in without a password.</p>
        </div>
        <PrimaryCTA
          arrow={false}
          className="settings-button"
          disabled={Boolean(busy)}
          onClick={() => void addPasskey()}
          variant="secondary"
        >
          {busy === "passkey" ? "Adding passkey..." : "Add passkey"}
        </PrimaryCTA>
      </section>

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
    </div>
  );
}

export { AccountPage, OnboardingPage, SettingsPage };