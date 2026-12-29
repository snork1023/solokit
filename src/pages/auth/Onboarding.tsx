import { useEffect, useRef, useState, type FormEvent, type ReactElement } from "react";
import { type User } from "@supabase/supabase-js";
import { useNavigate } from "react-router-dom";
import { AccountAuthFormSkeleton } from "../../components/AccountLoadingSkeleton";
import PrimaryCTA from "../../components/PrimaryCTA";
import { supabase } from "../../lib/supabase";
import { type Profile } from "../../types/database";
import { AUTH_PATHS } from "./paths";
import CustomDropdown from "../../components/Dropdown";
import TermsCheckbox from "../../components/TermsCheckbox";
import { PasswordInput, PasswordRequirements } from "./shared/PasswordFields";
import { StatusMessage } from "./shared/StatusMessage";
import { errorMessage, getPasswordError, showError } from "./shared/authActions";
import { saveLastProvider, setPendingGithub } from "./shared/authStorage";
import { hasEmailIdentity, loadOrCreateProfile, MAX_DISPLAY_NAME_LENGTH, notifyProfileUpdated } from "./shared/profile";

// ---- Loads the profile and picks the step ----

export function Onboarding(): ReactElement {
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [underageDeleted, setUnderageDeleted] = useState(Boolean(readUnderageDeletion()));
  const [signOutFailed, setSignOutFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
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

  function handleUnderage(userId: string): void {
    setUnderageDeletion(userId);
    setUnderageDeleted(true);
    setPendingGithub(false);
    saveLastProvider(null);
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
          <SecureAccountStep onComplete={setProfile} user={user} />
        ) : (
          <ProfileStep initialName={profile.display_name ?? ""} onUnderage={() => handleUnderage(user.id)} />
        )}
      </section>
  );
}

// ---- Step 1: secure the account ----

const ACCEPTED_TERMS_VERSION = "2026-12-21";

function SecureAccountStep({
  user,
  onComplete,
}: {
  user: User;
  onComplete: (profile: Profile) => void;
}): ReactElement {
  const [password, setPassword] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const needsPassword = hasEmailIdentity(user);

  
async function completeAccountSetup(
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();

    const passwordValidationError = needsPassword
      ? getPasswordError(password)
      : null;

    if (passwordValidationError) {
      showError(passwordValidationError);
      return;
    }

    if (!termsAccepted) {
      showError("Agree to the Terms of Service and Privacy Policy to continue.");
      return;
    }

    setBusy(true);

    let currentStep = "Preparing account setup";

    try {
      // 1. Update password if required
      if (needsPassword) {
        currentStep = "Updating password";

        const { error: passwordError } = await supabase.auth.updateUser({
          password,
        });

        if (passwordError) throw passwordError;
      }

      // 2. Get the latest authenticated session
      currentStep = "Getting authenticated session";

      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession();

      if (sessionError) throw sessionError;

      const accessToken = sessionData.session?.access_token;

      if (!accessToken) {
        throw new Error("Your session expired. Please sign in again.");
      }

      // 3. Call account setup Edge Function
      currentStep = "Calling complete-account-setup";

      const { data: setupResult, error: setupError } =
        await supabase.functions.invoke<{ status: "completed" }>(
          "complete-account-setup",
          {
            body: {
              acceptedTerms: true,
              termsVersion: ACCEPTED_TERMS_VERSION,
            },
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
          },
        );

      if (setupError) throw setupError;

      if (setupResult?.status !== "completed") {
        throw new Error("Account setup could not be confirmed. Try again.");
      }

      // 4. Reload updated profile
      currentStep = "Loading updated profile";

      const updatedProfile = await loadOrCreateProfile(user);

      onComplete(updatedProfile);
    } catch (caughtError) {
      console.error(`[Onboarding] ${currentStep} failed:`, caughtError);

      showError(
        `${currentStep}: ${errorMessage(
          caughtError,
          "We couldn't save your account setup. Try again.",
        )}`,
      );
    } finally {
      setBusy(false);
    }
  }


  return (
    <form className="settings-form" onSubmit={(event) => void completeAccountSetup(event)}>
      {needsPassword && (
        <PasswordInput
          autoComplete="new-password"
          describedBy="onboarding-password-requirements"
          disabled={busy}
          id="onboarding-password"
          label="Password"
          minLength={6}
          onChange={setPassword}
          value={password}
        >
          <PasswordRequirements id="onboarding-password-requirements" password={password} />
        </PasswordInput>
      )}

      <TermsCheckbox
        termsAccepted={termsAccepted}
        setTermsAccepted={setTermsAccepted}
      />

      <PrimaryCTA arrow={false} className="settings-button account-submit" disabled={busy || !termsAccepted} type="submit" variant="primary">
        {busy ? "Saving..." : "Continue"}
      </PrimaryCTA>
    </form>
  );
}

// ---- Step 2: name and age ----

function ProfileStep({
  initialName,
  onUnderage,
}: {
  initialName: string;
  onUnderage: () => void;
}): ReactElement {
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState(initialName);
  const [birthMonth, setBirthMonth] = useState("");
  const [birthDay, setBirthDay] = useState("");
  const [birthYear, setBirthYear] = useState("");
  const [birthDateError, setBirthDateError] = useState("");
  const [busy, setBusy] = useState(false);
  const currentYear = new Date().getUTCFullYear();
  const daysInMonth = birthMonth && birthYear
    ? new Date(Date.UTC(Number(birthYear), Number(birthMonth), 0)).getUTCDate()
    : 31;

  async function completeOnboarding(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const name = displayName.trim();
    if (!name || name.length > MAX_DISPLAY_NAME_LENGTH) {
      showError(`Enter a display name between 1 and ${MAX_DISPLAY_NAME_LENGTH} characters.`);
      return;
    }
    if (!birthMonth || !birthDay || !birthYear || Number(birthDay) > daysInMonth) {
      setBirthDateError("Enter a valid date of birth.");
      return;
    }

    setBusy(true);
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
        onUnderage();
        return;
      }
      if (data?.status !== "completed") throw new Error("Account setup could not be confirmed. Try again.");
      notifyProfileUpdated();
      navigate("/settings/profile", { replace: true });
    } catch (caughtError) {
      showError(errorMessage(caughtError, "We couldn't complete account setup. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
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
  );
}

// ---- Deleted-underage-account flag ----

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
