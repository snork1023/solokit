import { useEffect, useRef, useState, type FormEvent, type ReactElement } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import type { User, UserIdentity } from "@supabase/supabase-js";
import AccountLoadingSkeleton from "../../components/AccountLoadingSkeleton";
import DeleteAccount from "../../components/DeleteAccount";
import KeyReveal from "../../components/KeyReveal";
import PrimaryCTA from "../../components/PrimaryCTA";
import Scrub from "../../components/scrub";
import Segment from "../../components/segment";
import SettingsSidebar from "../../components/SettingsSidebar";
import Switch from "../../components/Switch";
import { MAX_TEXT_SIZE, MIN_TEXT_SIZE, readTextSize, TEXT_SIZE_STEP } from "../../lib/displayPreferences";
import { supabase } from "../../lib/supabase";
import type { Profile } from "../../types/database";
import { AUTH_PATHS } from "../auth/paths";
import RequireAuth from "../auth/RequireAuth";
import { getPasswordError } from "../auth/shared/authActions";
import { PasswordRequirements } from "../auth/shared/PasswordFields";
import { MAX_DISPLAY_NAME_LENGTH, notifyProfileUpdated } from "../auth/shared/profile";
import { StatusMessage } from "../auth/shared/StatusMessage";
import SessionSettings from "./SessionSettings";

type SettingsPath =
  | "profile" | "danger" | "login" | "multi-factor" | "sessions"
  | "billing" | "cookies" | "personalization" | "accessibility" | "appearance" | "ai-features";

export default function Settings(): ReactElement {
  const location = useLocation();
  const navigate = useNavigate();
  const activeSection = (location.pathname.split("/")[2] ?? "profile") as SettingsPath;
  const validSections: SettingsPath[] = [
    "profile",
    "ai-features",
    "billing",
    "appearance",
    "danger",
    "login",
    "multi-factor",
    "sessions",
    "cookies",
    "personalization",
    "accessibility",
  ];
  if (!validSections.includes(activeSection)) {
    return <Navigate replace to="/settings/profile" />;
  }
  if (activeSection === "danger") {
    return <Navigate replace to="/settings/profile" />;
  }

  return (
    <RequireAuth
      fallback={
        <AccountLoadingSkeleton
          label="Loading your account..."
          section={activeSection}
          variant="settings"
        />
      }
    >
      {({ user, profile, setUser, setProfile }) => (
        <main className="settings-page page-width">
          <div className="settings-layout">
            <SettingsSidebar />
            <section className="settings-content">
              {(activeSection === "profile" || activeSection === "login" || activeSection === "multi-factor") && (
                <ProfileSettings
                  key={activeSection}
                  onDeleted={() => navigate(AUTH_PATHS.signup, { replace: true })}
                  onProfileChange={setProfile}
                  onUserChange={setUser}
                  profile={profile}
                  section={activeSection}
                  user={user}
                />
              )}
              {activeSection === "billing" && <BillingSettings />}
              {activeSection === "ai-features" && (
                <div className="settings-section">
                  <section className="settings-panel">
                    <div className="settings-panel-heading">
                      <h3>AI features</h3>
                      <p>AI feature settings are not available yet.</p>
                    </div>
                  </section>
                </div>
              )}
              {(activeSection === "appearance" || activeSection === "accessibility") && (
                <AppearanceSettings section={activeSection} />
              )}
              {activeSection === "sessions" && <SessionSettings />}
              {activeSection === "cookies" && (
                <PrivacyPreferenceSettings kind="cookies" profile={profile} onProfileChange={setProfile} />
              )}
              {activeSection === "personalization" && (
                <PrivacyPreferenceSettings kind="personalization" profile={profile} onProfileChange={setProfile} />
              )}
            </section>
          </div>
        </main>
      )}
    </RequireAuth>
  );
}
// ---- Profile & account ----

function getIdentityLinkError(message: string): string {
  if (/manual linking.*(disabled|not enabled)/i.test(message)) {
    return "GitHub linking is disabled in Supabase Auth. Enable manual identity linking in your project's Authentication settings, then try again.";
  }
  return message;
}

function ProfileSettings({
  user,
  profile,
  onProfileChange,
  onUserChange,
  onDeleted,
  section,
}: {
  user: User;
  profile: Profile;
  onProfileChange: (profile: Profile) => void;
  onUserChange: (user: User) => void;
  onDeleted: () => void;
  section: "profile" | "login" | "multi-factor";
}): ReactElement {
  const navigate = useNavigate();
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
  const [factorsLoaded, setFactorsLoaded] = useState(false);
  const [factorLoadError, setFactorLoadError] = useState("");
  const [pendingFactor, setPendingFactor] = useState<{
    id: string;
    qrCode: string;
    secret: string;
  } | null>(null);
  const [verificationCode, setVerificationCode] = useState("");
  const [mfaDialogOpen, setMfaDialogOpen] = useState(false);
  const [mfaStep, setMfaStep] = useState<"setup" | "verify">("setup");
  const mfaDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = credentialDialogRef.current;
    if (!dialog) return;
    if (credentialDialog && !dialog.open) dialog.showModal();
    else if (!credentialDialog && dialog.open) dialog.close();
  }, [credentialDialog]);

  useEffect(() => {
    const dialog = mfaDialogRef.current;
    if (!dialog) return;
    if (mfaDialogOpen && !dialog.open) dialog.showModal();
    else if (!mfaDialogOpen && dialog.open) dialog.close();
  }, [mfaDialogOpen]);

  useEffect(() => {
    let active = true;
    if (section !== "multi-factor") return;
    setFactorsLoaded(false);
    setFactorLoadError("");
    void supabase.auth.mfa.listFactors().then(({ data, error: factorError }) => {
      if (!active) return;
      if (factorError) {
        setError(factorError.message);
        setFactorLoadError(factorError.message);
        setFactorsLoaded(true);
        return;
      }
      setTotpFactors(
        data.totp
          .filter((factor) => factor.status === "verified")
          .map(({ id, friendly_name }) => ({ id, friendly_name })),
      );
      setFactorsLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [section]);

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
        options: { redirectTo: `${window.location.origin}/settings/login` },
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
    setMfaStep("setup");
    setMfaDialogOpen(true);
    try {
      const { data, error: enrollError } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "SoloKit authenticator",
      });
      if (enrollError) throw enrollError;
      setPendingFactor({
        id: data.id,
        qrCode: data.totp.qr_code,
        secret: data.totp.secret,
      });
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Could not start setup. Try again.");
    } finally {
      setBusy("");
    }
  }

  async function verifyTwoFactor(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!pendingFactor) return;
    setBusy("verify-mfa");
    setError("");
    try {
      const { data: challenge, error: challengeError } =
        await supabase.auth.mfa.challenge({ factorId: pendingFactor.id });
      if (challengeError) throw challengeError;
      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId: pendingFactor.id,
        challengeId: challenge.id,
        code: verificationCode.trim(),
      });
      if (verifyError) throw verifyError;
      setTotpFactors((factors) => [
        ...factors,
        { id: pendingFactor.id, friendly_name: "SoloKit authenticator" },
      ]);
      setPendingFactor(null);
      setVerificationCode("");
      setMfaDialogOpen(false);
      setMessage("Two-factor authentication is enabled.");
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Could not verify the code. Try again.");
    } finally {
      setBusy("");
    }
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

  async function cancelTwoFactorSetup(): Promise<void> {
    if (busy) return;
    if (!pendingFactor) {
      setMfaDialogOpen(false);
      setError("");
      return;
    }
    setBusy("cancel-mfa");
    setError("");
    try {
      const { error: unenrollError } = await supabase.auth.mfa.unenroll({ factorId: pendingFactor.id });
      if (unenrollError) throw unenrollError;
      setPendingFactor(null);
      setVerificationCode("");
      setMfaDialogOpen(false);
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Could not cancel setup. Try again.");
    } finally {
      setBusy("");
    }
  }

  async function signOut(): Promise<void> {
    setBusy("sign-out");
    setError("");
    setMessage("");
    try {
      const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
      if (signOutError) throw signOutError;
      navigate("/", { replace: true });
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Could not sign out. Try again.");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="settings-section">
      <StatusMessage error={credentialDialog || mfaDialogOpen ? "" : error} message={message} />
      {section === "profile" && <section className="settings-panel settings-account-summary">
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
            <span>Sign out</span>
            <strong>End your signed-in session on this device.</strong>
          </div>
          <PrimaryCTA
            arrow={false}
            className="settings-button"
            disabled={Boolean(busy)}
            onClick={() => void signOut()}
            variant="secondary"
          >
            {busy === "sign-out" ? "Signing out..." : "Sign out"}
          </PrimaryCTA>
        </div>
      </section>}
      {section === "profile" && (
        <DeleteAccount email={user.email ?? ""} onDeleted={onDeleted} />
      )}
      {section === "login" && <section className="settings-panel settings-account-summary">
        <div className="settings-panel-heading">
          <h3>Login</h3>
          <p>Manage how you sign in.</p>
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
      </section>}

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
              {credentialDialog === "name" && <button
                aria-label="Close dialog"
                className="settings-dialog-close"
                onClick={() => credentialDialogRef.current?.close()}
                type="button"
              >
                ×
              </button>}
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
                    placeholder=" "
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
                    placeholder=" "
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
                    placeholder=" "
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
                    placeholder=" "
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

      {section === "multi-factor" && <section className="settings-panel settings-account-summary">
        <div className="settings-panel-heading">
          <h3>Authenticator app</h3>
        </div>
        {!factorsLoaded ? (
          <div aria-busy="true" aria-label="Loading authenticator settings" className="account-skeleton-factor-row">
            <div className="account-skeleton-row-copy">
              <span className="account-skeleton account-skeleton-line--short" />
              <span className="account-skeleton account-skeleton-line--medium" />
            </div>
            <span className="account-skeleton account-skeleton-control account-skeleton-control--small" />
          </div>
        ) : (
          <div className="settings-account-row">
            <div className="settings-account-row-copy">
              <span>Enable 2FA on sign-in</span>
              <strong>{factorLoadError ? "Unavailable" : totpFactors.length ? "Enabled" : "Not enabled"}</strong>
            </div>
            <PrimaryCTA
              arrow={false}
              className="settings-button"
              disabled={Boolean(factorLoadError) || Boolean(busy) || totpFactors.length > 0}
              onClick={() => void beginTwoFactorSetup()}
              variant="secondary"
            >
              {busy === "mfa" ? "Setting up..." : "Set up 2FA"}
            </PrimaryCTA>
          </div>
        )}
        {totpFactors.length > 1 && <p className="settings-footnote">Remove authenticators individually to turn verification off.</p>}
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
      </section>}

      {section === "multi-factor" && <dialog
        aria-labelledby="mfa-dialog-title"
        className="settings-dialog"
        onCancel={(event) => {
          event.preventDefault();
          void cancelTwoFactorSetup();
        }}
        onClick={(event) => {
          const bounds = event.currentTarget.getBoundingClientRect();
          if (event.target === event.currentTarget &&
            (event.clientX < bounds.left || event.clientX > bounds.right ||
              event.clientY < bounds.top || event.clientY > bounds.bottom)) {
            void cancelTwoFactorSetup();
          }
        }}
        ref={mfaDialogRef}
      >
        <div className="settings-dialog-heading">
          <h2 id="mfa-dialog-title">Set up an authenticator</h2>
        </div>
        {error && <p className="settings-dialog-error" role="alert">{error}</p>}
        {!pendingFactor ? (
          <>
            <p className="settings-dialog-description">
              {busy === "mfa" ? "Preparing your setup code..." : "Cancel and try again."}
            </p>
            <div className="settings-dialog-actions">
              <PrimaryCTA arrow={false} className="settings-button" disabled={Boolean(busy)} onClick={() => void cancelTwoFactorSetup()} variant="ghost">
                Cancel
              </PrimaryCTA>
            </div>
          </>
        ) : mfaStep === "setup" ? (
          <div className="settings-form mfa-setup">
            <p className="settings-dialog-description">Step 1 of 2: Scan this QR code with your authenticator app, or enter the setup key manually.</p>
            <img alt="QR code for your authenticator app" src={pendingFactor.qrCode} />
            <span className="mfa-key-label">Setup key</span>
            <KeyReveal label="setup key" value={pendingFactor.secret} />
            <div className="settings-dialog-actions">
              <PrimaryCTA arrow={false} className="settings-button" disabled={Boolean(busy)} onClick={() => void cancelTwoFactorSetup()} variant="ghost">
                {busy === "cancel-mfa" ? "Cancelling..." : "Cancel"}
              </PrimaryCTA>
              <PrimaryCTA arrow={false} className="settings-button" disabled={Boolean(busy)} onClick={() => { setError(""); setMfaStep("verify"); }} variant="primary">
                I've set it up
              </PrimaryCTA>
            </div>
          </div>
        ) : (
          <form className="settings-form mfa-setup" onSubmit={(event) => void verifyTwoFactor(event)}>
            <p className="settings-dialog-description">Step 2 of 2: Enter the code shown in your authenticator app to finish setup.</p>
            <label className="settings-field">
              <span>Verification code</span>
              <input
                autoComplete="one-time-code"
                autoFocus
                inputMode="numeric"
                maxLength={8}
                onChange={(event) => setVerificationCode(event.target.value.replace(/\s/g, ""))}
                pattern="[0-9]{6,8}"
                placeholder=" "
                required
                value={verificationCode}
              />
            </label>
            <div className="settings-dialog-actions">
              <PrimaryCTA arrow={false} className="settings-button" disabled={Boolean(busy)} onClick={() => void cancelTwoFactorSetup()} variant="ghost">
                {busy === "cancel-mfa" ? "Cancelling..." : "Cancel"}
              </PrimaryCTA>
              <PrimaryCTA arrow={false} className="settings-button" disabled={Boolean(busy)} onClick={() => { setError(""); setMfaStep("setup"); }} variant="ghost">
                Back
              </PrimaryCTA>
              <PrimaryCTA arrow={false} className="settings-button" disabled={Boolean(busy)} type="submit" variant="primary">
                {busy === "verify-mfa" ? "Verifying..." : "Verify and enable"}
              </PrimaryCTA>
            </div>
          </form>
        )}
      </dialog>}

      {section === "multi-factor" && <section className="settings-panel settings-account-summary">
        <div className="settings-panel-heading">
          <h3>Passkeys</h3>
        </div>
        <div className="settings-account-row">
          <div className="settings-account-row-copy">
            <span>Passkeys</span>
            <strong>Sign in with your device or password manager.</strong>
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
        </div>
      </section>}

      {section === "login" && <section className="settings-panel">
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
      </section>}
    </div>
  );
}

// ---- Billing & plans ----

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

function PrivacyPreferenceSettings({
  kind,
  profile,
  onProfileChange,
}: {
  kind: "cookies" | "personalization";
  profile: Profile;
  onProfileChange: (profile: Profile) => void;
}): ReactElement {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const key = kind === "cookies" ? "analytics_cookies_allowed" : "personalization_enabled";
  const value = profile[key];
  const available = typeof value === "boolean";

  async function savePreference(enabled: boolean): Promise<void> {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const { data, error: updateError } = await supabase
        .from("profiles")
        .update(kind === "cookies"
          ? { analytics_cookies_allowed: enabled }
          : { personalization_enabled: enabled })
        .eq("id", profile.id)
        .select("*")
        .single();
      if (updateError) throw updateError;
      onProfileChange(data);
      setMessage("Your preference has been saved.");
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Could not save your preference. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const isCookies = kind === "cookies";
  return (
    <div className="settings-section">
      <StatusMessage error={error} message={message} />
      <section className="settings-panel">
        <div className="settings-toggle-panel">
          <div className="settings-panel-heading">
            <h3>{isCookies ? "Optional analytics cookies" : "Help improve SoloKit"}</h3>
            <p>
              {isCookies
                ? "Save your choice for future optional analytics cookies. SoloKit does not currently use them; essential storage remains in use."
                : "Allow your data to be used to improve SoloKit when analytics is added. No analytics is currently connected."}
            </p>
          </div>
          <Switch
            ariaLabel={isCookies ? "Allow optional analytics cookies" : "Allow data use to improve SoloKit"}
            checked={value === true}
            disabled={busy || !available}
            onChange={(enabled) => void savePreference(enabled)}
          />
        </div>
        {!available && <p className="settings-footnote" role="status">This preference is unavailable until the database update is applied.</p>}
        {isCookies && <Link className="subtle-link" to="/cookies">Read the cookie policy</Link>}
      </section>
    </div>
  );
}

// ---- Appearance ----

type AppearancePreferences = {
  theme: "light" | "dark" | "system";
  density: "normal" | "compact" | "comfortable" | "simple";
  textSize: number;
  underlineLinks: boolean;
  strongFocus: boolean;
};
const appearanceDefaults: AppearancePreferences = {
  theme: "system",
  density: "normal",
  textSize: 100,
  underlineLinks: false,
  strongFocus: false,
};

function getAppearanceSettings(): AppearancePreferences {
  try {
    const density = window.localStorage.getItem("solokit-density");
    const savedTheme = window.localStorage.getItem("solokit-theme");
    return {
      theme:
        savedTheme === "light" || savedTheme === "dark" || savedTheme === "system"
          ? savedTheme
          : "system",
      density:
        density === "compact" || density === "comfortable" || density === "simple" ? density : "normal",
      textSize: readTextSize(),
      underlineLinks: window.localStorage.getItem("solokit-underline-links") === "true",
      strongFocus: window.localStorage.getItem("solokit-strong-focus") === "true",
    };
  } catch (error) {
    console.warn("Could not read appearance preferences.", error);
    return appearanceDefaults;
  }
}

function AppearanceSettings({ section }: { section: "appearance" | "accessibility" }): ReactElement {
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
    document.documentElement.style.fontSize = `${settings.textSize}%`;
    document.documentElement.style.setProperty("--text-scale-factor", String(settings.textSize / 100));
    document.documentElement.dataset.underlineLinks = String(settings.underlineLinks);
    document.documentElement.dataset.strongFocus = String(settings.strongFocus);
    window.dispatchEvent(
      new CustomEvent("solokit-theme-change", { detail: settings.theme }),
    );
    try {
      window.localStorage.setItem("solokit-theme", settings.theme);
      window.localStorage.setItem("solokit-density", settings.density);
      window.localStorage.setItem("solokit-text-size", String(settings.textSize));
      window.localStorage.setItem("solokit-underline-links", String(settings.underlineLinks));
      window.localStorage.setItem("solokit-strong-focus", String(settings.strongFocus));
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
        event as CustomEvent<AppearancePreferences["theme"]>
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

  function update<K extends keyof AppearancePreferences>(
    key: K,
    value: AppearancePreferences[K],
  ): void {
    setError("");
    setSettings((current) => ({ ...current, [key]: value }));
  }

  return (
    <div className="settings-section">
      <StatusMessage error={error} />
      {section === "accessibility" && <section className="settings-panel settings-toggle-panel">
        <div className="settings-panel-heading">
          <h3>Underline links</h3>
          <p>Make links easier to distinguish from surrounding text.</p>
        </div>
        <Switch
          ariaLabel="Underline links"
          checked={settings.underlineLinks}
          onChange={(enabled) => update("underlineLinks", enabled)}
        />
      </section>}
      {section === "accessibility" && <section className="settings-panel settings-toggle-panel">
        <div className="settings-panel-heading">
          <h3>Stronger focus indicators</h3>
          <p>Show a more prominent outline when navigating with a keyboard.</p>
        </div>
        <Switch
          ariaLabel="Use stronger focus indicators"
          checked={settings.strongFocus}
          onChange={(enabled) => update("strongFocus", enabled)}
        />
      </section>}
      {section === "appearance" && <section className="settings-panel">
        <fieldset className="settings-choice-group settings-preference-row">
          <legend>Color theme</legend>
          <p>Choose a palette or follow your device setting.</p>
          <div className="settings-choice-row">
            <Segment
              name="theme"
              onChange={(theme) => update("theme", theme)}
              options={[
                { value: "light", label: "Light" },
                { value: "dark", label: "Dark" },
                { value: "system", label: "System" },
              ]}
              value={settings.theme}
            />
          </div>
        </fieldset>
      </section>}
      {section === "appearance" && <section className="settings-panel">
        <fieldset className="settings-choice-group settings-preference-row">
          <legend>Interface density</legend>
          <p>Set the spacing of settings panels on this device.</p>
          <div className="settings-choice-row">
            <Segment
              name="density"
              onChange={(density) => update("density", density)}
              options={[
                { value: "comfortable", label: "Comfort" },
                { value: "normal", label: "Standard" },
                { value: "compact", label: "Compact" },
                ...(settings.density === "simple" ? [{ value: "simple" as const, label: "Simple" }] : []),
              ]}
              value={settings.density}
            />
          </div>
        </fieldset>
      </section>}
      {section === "appearance" && <section className="settings-panel">
        <div className="settings-text-size">
          <div className="settings-panel-heading">
            <h3>Text size</h3>
            <p>Drag left or right and release to apply, or enter a size. 1.0 is the default; choose from {(MIN_TEXT_SIZE / 100).toFixed(1)} to {(MAX_TEXT_SIZE / 100).toFixed(1)}.</p>
          </div>
          <Scrub
            max={MAX_TEXT_SIZE / 100}
            min={MIN_TEXT_SIZE / 100}
            onChange={(textSize) => update("textSize", Math.round(textSize * 100))}
            step={TEXT_SIZE_STEP / 100}
            value={settings.textSize / 100}
          />
        </div>
      </section>}
    </div>
  );
}
