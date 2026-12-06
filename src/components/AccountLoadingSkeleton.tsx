import type { ReactElement } from "react";

type AccountLoadingSkeletonProps = {
  label?: string;
  variant?: "card" | "settings";
};

function SkeletonLine({ className = "" }: { className?: string }): ReactElement {
  return <span className={`account-skeleton${className ? ` ${className}` : ""}`} />;
}

export default function AccountLoadingSkeleton({
  label = "Loading your account...",
  variant = "card",
}: AccountLoadingSkeletonProps): ReactElement {
  return (
    <main
      aria-live="polite"
      className={`account-loading account-loading--${variant} page-width`}
    >
      <span className="sr-only">{label}</span>
      {variant === "settings" ? (
        <div aria-hidden="true" className="account-loading-shell">
          <div className="account-loading-heading">
            <SkeletonLine className="account-skeleton-line--title" />
            <SkeletonLine className="account-skeleton-line--wide" />
          </div>
          <div className="account-loading-layout">
            <aside className="account-loading-sidebar">
              <SkeletonLine className="account-skeleton-nav" />
              <SkeletonLine className="account-skeleton-nav" />
              <SkeletonLine className="account-skeleton-nav" />
              <SkeletonLine className="account-skeleton-nav account-skeleton-nav--last" />
            </aside>
            <div className="account-loading-content">
              <div className="account-loading-panel">
                <SkeletonLine className="account-skeleton-line--medium" />
                <SkeletonLine className="account-skeleton-line--short" />
                <SkeletonLine className="account-skeleton-control" />
              </div>
              <div className="account-loading-panel">
                <SkeletonLine className="account-skeleton-line--medium" />
                <SkeletonLine className="account-skeleton-line--wide" />
                <SkeletonLine className="account-skeleton-control account-skeleton-control--short" />
              </div>
              <div className="account-loading-panel account-loading-panel--compact">
                <SkeletonLine className="account-skeleton-line--medium" />
                <SkeletonLine className="account-skeleton-control account-skeleton-control--short" />
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div aria-hidden="true" className="account-loading-card">
          <SkeletonLine className="account-skeleton-line--eyebrow" />
          <SkeletonLine className="account-skeleton-line--title" />
          <SkeletonLine className="account-skeleton-line--wide" />
          <SkeletonLine className="account-skeleton-line--medium" />
          <SkeletonLine className="account-skeleton-control" />
          <SkeletonLine className="account-skeleton-control" />
          <SkeletonLine className="account-skeleton-action" />
        </div>
      )}
    </main>
  );
}
