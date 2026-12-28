import type { ReactElement, ReactNode } from "react";
import { Link } from "react-router-dom";

export default function AuthCard({
  title,
  intro,
  legal = false,
  children,
}: {
  title: string;
  intro: ReactNode;
  legal?: boolean;
  children: ReactNode;
}): ReactElement {
  return (
    <section aria-labelledby="account-title" className="account-card account-auth-form">
      <div className="account-heading">
        <h1 id="account-title">{title}</h1>
      </div>
      <p className="account-intro">{intro}</p>
      {children}
      {legal && (
        <p className="account-legal">
          By continuing, you agree to our <Link to="/terms">Terms of Service</Link> and{" "}
          <Link to="/privacy">Privacy Policy</Link>.
        </p>
      )}
    </section>
  );
}
