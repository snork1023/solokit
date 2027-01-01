import { useEffect, useState, type FormEvent, type ReactElement, type ReactNode } from "react";
import { Eye, Slash } from "lucide-react";
import PrimaryCTA from "../../../components/PrimaryCTA";
import { supabase } from "../../../lib/supabase";
import { errorMessage, getPasswordError, showError } from "./authActions";

export function PasswordRequirements({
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

// Password input with a show/hide button.
export function PasswordInput({
  id,
  label,
  value,
  onChange,
  autoComplete,
  disabled,
  minLength,
  maxLength,
  describedBy,
  headingAction,
  children,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "current-password" | "new-password";
  disabled: boolean;
  minLength?: number;
  maxLength?: number;
  describedBy?: string;
  headingAction?: ReactNode;
  children?: ReactNode;
}): ReactElement {
  const [visible, setVisible] = useState(false);
  const toggleLabel = visible ? "Hide password" : "Show password";

  return (
    <div className="settings-field account-password-reveal">
      {headingAction && <div className="account-field-heading">{headingAction}</div>}
      <div className="account-input-wrap">
        <input
          aria-describedby={describedBy}
          autoComplete={autoComplete}
          autoFocus
          disabled={disabled}
          id={id}
          maxLength={maxLength}
          minLength={minLength}
          onChange={(event) => onChange(event.target.value)}
          placeholder=" "
          required
          type={visible ? "text" : "password"}
          value={value}
        />
        <label htmlFor={id}>{label}</label>
        <PrimaryCTA
          aria-label={toggleLabel}
          arrow={false}
          className="account-input-action"
          disabled={disabled}
          onClick={() => setVisible((current) => !current)}
          title={toggleLabel}
          variant="ghost"
        >
          <span className="account-password-icon">
            <Eye aria-hidden="true" size={20} />
            <Slash aria-hidden="true" className={`account-password-slash${visible ? " is-visible" : ""}`} size={20} />
          </span>
        </PrimaryCTA>
      </div>
      {children}
    </div>
  );
}

// "New password + confirm", shared by the code-based and email-link resets.
export function NewPasswordForm({
  idPrefix,
  onDone,
}: {
  idPrefix: string;
  onDone: () => void;
}): ReactElement {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const passwordError = getPasswordError(password);
    if (passwordError) return showError(passwordError);
    if (password !== confirmation) {
      return showError("The passwords don't match. Check both fields and try again.");
    }

    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      onDone();
    } catch (caughtError) {
      showError(errorMessage(caughtError, "We couldn't update your password. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="settings-form" onSubmit={(event) => void submit(event)}>
      <label className="settings-field">
        <span>New password</span>
        <input
          aria-describedby={`${idPrefix}-password-requirements`}
          autoComplete="new-password"
          minLength={6}
          onChange={(event) => setPassword(event.target.value)}
          placeholder=" "
          required
          type="password"
          value={password}
        />
        <PasswordRequirements id={`${idPrefix}-password-requirements`} minimumLength={6} password={password} />
      </label>
      <label className="settings-field">
        <span>Confirm new password</span>
        <input
          autoComplete="new-password"
          onChange={(event) => setConfirmation(event.target.value)}
          placeholder=" "
          required
          type="password"
          value={confirmation}
        />
      </label>
      <PrimaryCTA arrow={false} className="settings-button account-submit" disabled={busy} type="submit" variant="primary">
        {busy ? "Updating password..." : "Update password"}
      </PrimaryCTA>
    </form>
  );
}
