import type { ReactElement, ReactNode } from "react";
import { Link } from "react-router-dom";

type SettingsSection =
  | "profile"
  | "ai-features"
  | "billing"
  | "login"
  | "multi-factor"
  | "sessions"
  | "cookies"
  | "personalization"
  | "accessibility"
  | "appearance"
  | "danger";

type AccountLoadingSkeletonProps = {
  label?: string;
  variant?: "auth" | "card" | "reset" | "settings";
  mode?: "login" | "signup" | "onboarding";
  section?: SettingsSection;
};

function SkeletonLine({ className = "" }: { className?: string }): ReactElement {
  return <span className={`account-skeleton${className ? ` ${className}` : ""}`} />;
}

function SkeletonHeading(): ReactElement {
  return (
    <div className="account-skeleton-panel-heading">
      <SkeletonLine className="account-skeleton-line--medium" />
      <SkeletonLine className="account-skeleton-line--wide" />
    </div>
  );
}

function SkeletonPanel({ children }: { children: ReactNode }): ReactElement {
  return <section className="settings-panel account-skeleton-panel">{children}</section>;
}

function SkeletonRow(): ReactElement {
  return (
    <div className="settings-account-row">
      <div className="account-skeleton-row-copy">
        <SkeletonLine className="account-skeleton-line--short" />
        <SkeletonLine className="account-skeleton-line--wide" />
      </div>
      <SkeletonLine className="account-skeleton-control account-skeleton-control--small" />
    </div>
  );
}

function SettingsSkeleton({ section, label }: { section: SettingsSection; label: string }): ReactElement {
  const navGroups = [2, 3, 1, 2, 2, 1];
  return (
    <main aria-busy="true" aria-live="polite" className="settings-page page-width">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="settings-layout">
        <aside className="settings-sidebar">
          <div className="settings-sidebar-card">
            <div className="settings-nav account-skeleton-settings-nav">
              <div className="settings-nav-list">
                {navGroups.map((count, group) => (
                  <div className="settings-nav-group" key={group}>
                    <SkeletonLine className="settings-nav-heading account-skeleton-line--short" />
                    {Array.from({ length: count }, (_, index) => (
                      <SkeletonLine className="account-skeleton-nav" key={index} />
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </aside>
        <section className="settings-content">
          <div className="settings-section">
            {section === "profile" && (
              <>
                <SkeletonPanel>
                  <SkeletonHeading />
                  <SkeletonRow /><SkeletonRow /><SkeletonRow />
                </SkeletonPanel>
                <SkeletonPanel><SkeletonHeading /><SkeletonLine className="account-skeleton-control account-skeleton-control--small" /></SkeletonPanel>
                <SkeletonPanel><SkeletonHeading /><SkeletonLine className="account-skeleton-control account-skeleton-control--small" /></SkeletonPanel>
                <SkeletonPanel><SkeletonHeading /><SkeletonRow /></SkeletonPanel>
              </>
            )}
            {section === "login" && (
              <>
                <SkeletonPanel><SkeletonHeading /><SkeletonRow /></SkeletonPanel>
                <SkeletonPanel>
                  <SkeletonHeading />
                  {[0, 1, 2].map((provider) => (
                    <div className="account-skeleton-connection" key={provider}>
                      <SkeletonLine className="account-skeleton-line--medium" />
                      <SkeletonLine className="account-skeleton-control account-skeleton-control--small" />
                    </div>
                  ))}
                </SkeletonPanel>
              </>
            )}
            {section === "multi-factor" && (
              <>
                <SkeletonPanel>
                  <SkeletonHeading />
                  <SkeletonRow />
                </SkeletonPanel>
                <SkeletonPanel><SkeletonHeading /><SkeletonRow /></SkeletonPanel>
              </>
            )}
            {section === "sessions" && (
              <SkeletonPanel>
                <SkeletonHeading />
                <SkeletonLine className="account-skeleton-line--wide" />
                <div className="account-skeleton-choice-row">
                  <SkeletonLine className="account-skeleton-control account-skeleton-control--small" />
                  <SkeletonLine className="account-skeleton-control account-skeleton-control--small" />
                </div>
              </SkeletonPanel>
            )}
            {section === "billing" && (
              <>
                <SkeletonPanel><SkeletonLine className="account-skeleton-line--eyebrow" /><SkeletonHeading /><SkeletonLine className="account-skeleton-control account-skeleton-control--small" /></SkeletonPanel>
                <SkeletonPanel><SkeletonHeading /><SkeletonLine className="account-skeleton-control account-skeleton-control--small" /></SkeletonPanel>
              </>
            )}
            {(section === "cookies" || section === "personalization") && (
              <SkeletonPanel>
                <div className="account-skeleton-toggle-row">
                  <SkeletonHeading />
                  <SkeletonLine className="account-skeleton-control account-skeleton-toggle" />
                </div>
                <SkeletonLine className="account-skeleton-line--wide" />
              </SkeletonPanel>
            )}
            {section === "ai-features" && (
              <SkeletonPanel>
                <SkeletonHeading />
                <SkeletonLine className="account-skeleton-line--wide" />
              </SkeletonPanel>
            )}
            {section === "appearance" && (
              <>
                {[3, 3, 2].map((count, group) => (
                  <SkeletonPanel key={group}>
                    <SkeletonHeading />
                    <div className="account-skeleton-choice-row">
                      {Array.from({ length: count }, (_, index) => <SkeletonLine className={`account-skeleton-control${group === 1 ? " account-skeleton-choice--large" : " account-skeleton-control--small"}`} key={index} />)}
                    </div>
                  </SkeletonPanel>
                ))}
                {section === "appearance" && (
                  <SkeletonPanel>
                    <div className="account-skeleton-toggle-row">
                      <SkeletonHeading />
                      <SkeletonLine className="account-skeleton-control account-skeleton-toggle" />
                    </div>
                  </SkeletonPanel>
                )}
              </>
            )}
            {section === "accessibility" && (
              <>
                {[0, 1].map((toggle) => (
                  <SkeletonPanel key={toggle}>
                    <div className="account-skeleton-toggle-row">
                      <SkeletonHeading />
                      <SkeletonLine className="account-skeleton-control account-skeleton-toggle" />
                    </div>
                  </SkeletonPanel>
                ))}
              </>
            )}
            {section === "danger" && (
              <SkeletonPanel>
                <SkeletonHeading />
                <SkeletonLine className="account-skeleton-line--short" />
                <SkeletonLine className="account-skeleton-control" />
                <SkeletonLine className="account-skeleton-control account-skeleton-control--small" />
              </SkeletonPanel>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

export function AccountAuthFormSkeleton({ mode }: { mode: "login" | "signup" | "onboarding" }): ReactElement {
  if (mode === "onboarding") {
    return (
      <div aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading account setup...</span>
        <div className="account-skeleton-auth-form account-skeleton-onboarding">
          <div aria-hidden="true" className="account-progress account-skeleton-progress">
            <SkeletonLine />
            <SkeletonLine />
          </div>
          <SkeletonLine className="account-skeleton-line--short account-skeleton-eyebrow" />
          <h1 className="account-skeleton-auth-heading">Setting up your account</h1>
          <SkeletonLine className="account-skeleton-line--wide" />
          <div aria-hidden="true" className="settings-form">
            <div className="settings-field">
              <SkeletonLine className="account-skeleton-line--short" />
              <SkeletonLine className="account-skeleton-control" />
              <SkeletonLine className="account-skeleton-line--medium" />
            </div>
            <div className="account-skeleton-consent">
              <SkeletonLine className="account-skeleton-checkbox" />
              <SkeletonLine className="account-skeleton-line--wide" />
            </div>
            <SkeletonLine className="account-skeleton-control account-skeleton-auth-button" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div aria-busy="true" aria-live="polite">
      <span className="sr-only">Checking your account...</span>
      <div className="account-skeleton-auth-form">
        <h1 className="account-skeleton-auth-heading">
          {mode === "login" ? "Log in" : "Create your account"}
        </h1>
        <div aria-hidden="true" className="account-skeleton-auth-placeholders">
          <SkeletonLine className="account-skeleton-line--wide" />
          <div className="oauth-actions account-skeleton-auth-providers">
            {Array.from({ length: mode === "login" ? 3 : 1 }, (_, index) => <SkeletonLine className="account-skeleton-control account-skeleton-auth-button" key={index} />)}
          </div>
          <SkeletonLine className="account-skeleton-divider" />
          <div className="settings-form">
            <div className="settings-field"><SkeletonLine className="account-skeleton-line--short" /><SkeletonLine className="account-skeleton-control" /></div>
            <SkeletonLine className="account-skeleton-control account-skeleton-captcha" />
            <SkeletonLine className="account-skeleton-control account-skeleton-auth-button" />
          </div>
          <SkeletonLine className="account-skeleton-line--medium account-skeleton-centered" />
          <SkeletonLine className="account-skeleton-line--wide account-skeleton-centered" />
        </div>
      </div>
    </div>
  );
}

function AuthSkeleton({ mode, label }: { mode: "login" | "signup" | "onboarding"; label: string }): ReactElement {
  return (
    <main aria-busy="true" aria-live="polite" className="account-shell">
      <span className="sr-only">{label}</span>
      <div className="account-auth-pane">
        <div className="account-auth-inner">
          <Link aria-label="SoloKit home" className="account-brand" to="/">
            <img alt="" aria-hidden="true" src="/logo.svg" />
          </Link>
          <AccountAuthFormSkeleton mode={mode} />
        </div>
      </div>
      <div aria-hidden="true" className="account-skeleton-scene">
        <div className="account-skeleton-scene-content">
          <div className="account-skeleton-scene-viewport">
            <div className="account-showcase-grid">
              {Array.from({ length: 4 }, (_, index) => (
                <div className="account-showcase-item" key={index}>
                  <SkeletonLine className="account-skeleton-showcase" />
                </div>
              ))}
            </div>
            <div className="account-skeleton-scene-copy">
              <SkeletonLine className="account-skeleton-scene-title" />
            </div>
          </div>
          <div className="account-skeleton-scene-controls">
            <SkeletonLine className="account-skeleton-nav" /><SkeletonLine className="account-skeleton-nav" /><SkeletonLine className="account-skeleton-nav" /><SkeletonLine className="account-skeleton-nav" />
          </div>
        </div>
      </div>
    </main>
  );
}

export default function AccountLoadingSkeleton({
  label = "Loading your account...",
  variant = "card",
  mode = "login",
  section = "profile",
}: AccountLoadingSkeletonProps): ReactElement {
  if (variant === "auth") return <AuthSkeleton label={label} mode={mode} />;
  if (variant === "settings") return <SettingsSkeleton label={label} section={section} />;

  return (
    <main aria-busy="true" aria-live="polite" className="account-page page-width">
      <span className="sr-only">{label}</span>
      <section aria-hidden="true" className="account-card account-skeleton-card">
        <SkeletonLine className="account-skeleton-line--eyebrow" />
        <SkeletonLine className="account-skeleton-line--title" />
        <SkeletonLine className="account-skeleton-line--wide account-skeleton-centered" />
        <div className="settings-form">
          {Array.from({ length: variant === "reset" ? 2 : 1 }, (_, index) => (
            <div className="settings-field" key={index}>
              <SkeletonLine className="account-skeleton-line--short" />
              <SkeletonLine className="account-skeleton-control" />
            </div>
          ))}
          <SkeletonLine className="account-skeleton-control account-skeleton-auth-button" />
        </div>
      </section>
    </main>
  );
}
