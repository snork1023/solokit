import { useEffect, useRef, useState, type ReactElement } from "react";
import { Monitor, Smartphone } from "lucide-react";
import { useNavigate } from "react-router-dom";
import PrimaryCTA from "../../components/PrimaryCTA";
import { supabase } from "../../lib/supabase";
import type { Database } from "../../types/database";
import { StatusMessage } from "../auth/shared/StatusMessage";

type AccountSession = Database["public"]["Functions"]["list_account_sessions"]["Returns"][number];
type PendingAction = { kind: "others" } | { kind: "session"; session: AccountSession };

function describeDevice(agent: string | null): { name: string; mobile: boolean } {
  if (!agent) return { name: "Unknown browser or device", mobile: false };
  const browser = /Edg(?:A|iOS)?\//.test(agent) ? "Edge"
    : /OPR\//.test(agent) ? "Opera"
    : /(?:Firefox|FxiOS)\//.test(agent) ? "Firefox"
    : /(?:Chrome|CriOS)\//.test(agent) ? "Chrome"
    : /Safari\//.test(agent) ? "Safari" : "Unknown browser";
  const os = /iPhone|iPad|iPod/.test(agent) ? "iOS"
    : /Android/.test(agent) ? "Android"
    : /Windows/.test(agent) ? "Windows"
    : /Mac OS/.test(agent) ? "macOS"
    : /Linux/.test(agent) ? "Linux" : "unknown device";
  return { name: `${browser} on ${os}`, mobile: /Mobile|Android|iPhone|iPad|iPod/.test(agent) };
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unknown date" : date.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default function SessionSettings(): ReactElement {
  const navigate = useNavigate();
  const [sessions, setSessions] = useState<AccountSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState<PendingAction | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError("");
    void supabase.rpc("list_account_sessions").then(({ data, error: listError }) => {
      if (!active) return;
      if (listError) setLoadError(listError.message);
      else setSessions(data);
      setLoading(false);
    }, () => {
      if (!active) return;
      setLoadError("Could not load sessions. Check your connection and try again.");
      setLoading(false);
    });
    return () => { active = false; };
  }, [reload]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (pending && !dialog.open) dialog.showModal();
    else if (!pending && dialog.open) dialog.close();
  }, [pending]);

  async function signOutThisDevice(): Promise<void> {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
      if (signOutError) throw signOutError;
      navigate("/", { replace: true });
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Could not sign out. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmSignOut(): Promise<void> {
    if (!pending) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (pending.kind === "others") {
        const { error: signOutError } = await supabase.auth.signOut({ scope: "others" });
        if (signOutError) throw signOutError;
      } else {
        const { data, error: revokeError } = await supabase.rpc("revoke_account_session", {
          target_session_id: pending.session.id,
        });
        if (revokeError) throw revokeError;
        if (!data) throw new Error("That session is no longer available. Refresh the list and try again.");
      }
      setPending(null);
      setMessage("Sign-out requested. Existing access may continue until its access token expires.");
      setReload((current) => current + 1);
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Could not sign out the session. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function requestSignOut(action: PendingAction): void {
    setError("");
    setMessage("");
    setPending(action);
  }

  return (
    <div className="settings-section">
      <StatusMessage error={error} message={message} />
      <section className="settings-panel settings-account-summary">
        <div className="settings-session-heading">
          <div className="settings-panel-heading">
            <h3>Sessions</h3>
            <p>Review sign-ins to your account. Browser and device details are approximate, and expired sessions may still appear.</p>
          </div>
          <PrimaryCTA arrow={false} disabled={loading || busy} onClick={() => setReload((current) => current + 1)} variant="secondary">
            Refresh
          </PrimaryCTA>
        </div>
        {loading ? (
          <div aria-live="polite" className="settings-session-state" role="status">Loading sessions...</div>
        ) : loadError ? (
          <div className="settings-session-state">
            <p role="alert">Could not load sessions: {loadError}</p>
            <PrimaryCTA arrow={false} onClick={() => setReload((current) => current + 1)} variant="secondary">Try again</PrimaryCTA>
          </div>
        ) : sessions.length === 0 ? (
          <div className="settings-session-state">No sessions were found. Use Refresh to check again.</div>
        ) : (
          <ul className="settings-session-list">
            {sessions.map((session) => {
              const device = describeDevice(session.user_agent);
              const Icon = device.mobile ? Smartphone : Monitor;
              return (
                <li className="settings-account-row" key={session.id}>
                  <div className="settings-session-details">
                    <Icon aria-hidden="true" size={20} />
                    <div className="settings-account-row-copy">
                      <strong>{device.name}{session.is_current && " (this session)"}</strong>
                      <span>Signed in {formatDate(session.created_at)}</span>
                      {session.refreshed_at && <span>Last refreshed {formatDate(session.refreshed_at)}</span>}
                    </div>
                  </div>
                  {!session.is_current && (
                    <PrimaryCTA arrow={false} aria-label={`Sign out ${device.name}, signed in ${formatDate(session.created_at)}`} className="settings-button" disabled={busy} onClick={() => requestSignOut({ kind: "session", session })} variant="secondary">
                      Sign out
                    </PrimaryCTA>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section className="settings-panel">
        <div className="settings-panel-heading">
          <h3>Sign out</h3>
          <p>Signing out prevents a session from renewing. Its existing access token can remain valid until it expires.</p>
        </div>
        <div className="settings-account-row-actions">
          <PrimaryCTA arrow={false} className="settings-button" disabled={busy} onClick={() => requestSignOut({ kind: "others" })} variant="secondary">
            Sign out other sessions
          </PrimaryCTA>
          <PrimaryCTA arrow={false} className="settings-button" disabled={busy} onClick={() => void signOutThisDevice()} variant="secondary">
            {busy && !pending ? "Signing out..." : "Sign out this device"}
          </PrimaryCTA>
        </div>
      </section>
      <dialog aria-labelledby="session-signout-title" className="settings-dialog" onCancel={(event) => { if (busy) event.preventDefault(); }} onClose={() => setPending(null)} ref={dialogRef}>
        <div>
          <div className="settings-dialog-heading">
            <h2 id="session-signout-title">Sign out {pending?.kind === "others" ? "other sessions" : "this session"}?</h2>
          </div>
          <p className="settings-dialog-description">
            {pending?.kind === "others" ? "Your current session will remain signed in." : "This session will need to sign in again."} Existing access can continue until its access token expires.
          </p>
          {error && <p className="settings-dialog-error" role="alert">{error}</p>}
          <div className="settings-dialog-actions">
            <PrimaryCTA arrow={false} disabled={busy} onClick={() => setPending(null)} variant="ghost">Cancel</PrimaryCTA>
            <PrimaryCTA arrow={false} disabled={busy} onClick={() => void confirmSignOut()} variant="danger">
              {busy ? "Signing out..." : "Sign out"}
            </PrimaryCTA>
          </div>
        </div>
      </dialog>
    </div>
  );
}
