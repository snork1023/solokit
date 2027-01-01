import type { ReactElement } from "react";
import "../pages/Contact.css";

export default function ContactLoadingSkeleton(): ReactElement {
  return (
    <main aria-busy="true" aria-live="polite" className="page-width contact-page">
      <span className="sr-only">Loading contact page...</span>
      <div aria-hidden="true" className="contact-frame">
        <div className="contact-info">
          <span className="account-skeleton contact-skeleton-heading" />
          <div className="contact-skeleton-copy">
            <span className="account-skeleton" />
            <span className="account-skeleton account-skeleton-line--wide" />
          </div>
          <div className="contact-channels">
            {[0, 1, 2].map((item) => (
              <div className="contact-skeleton-channel" key={item}>
                <span className="account-skeleton contact-skeleton-icon" />
                <div className="contact-skeleton-channel-copy">
                  <span className="account-skeleton account-skeleton-line--medium" />
                  <span className="account-skeleton account-skeleton-line--wide" />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="contact-form">
          <span className="account-skeleton contact-skeleton-input" />
          <span className="account-skeleton contact-skeleton-input" />
          <span className="account-skeleton contact-skeleton-message" />
          <span className="account-skeleton contact-skeleton-captcha" />
          <span className="account-skeleton contact-skeleton-input" />
        </div>
      </div>
    </main>
  );
}
