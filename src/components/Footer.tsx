import type { ReactElement } from 'react';
import { Link } from 'react-router-dom';
import './Footer.css';

export function Footer(): ReactElement {
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div className="footer-brand">
          <Link aria-label="SoloKit home" className="wordmark" to="/">
            <img alt="" aria-hidden="true" className="wordmark-logo" src="/logo.svg" />
            <span>SoloKit</span>
          </Link>

          <p className="footer-tagline">
            The definitive guide for modern developers.
          </p>

          <div className="footer-meta">
            <span>© 2026 getsolokit.dev</span>
            <span className="footer-dot" aria-hidden="true">·</span>
            <Link to="/privacy">Privacy</Link>
            <span className="footer-dot" aria-hidden="true">·</span>
            <Link to="/terms">Terms</Link>
          </div>
        </div>

        <nav className="footer-links" aria-label="Footer navigation">
          <div className="footer-col">
            <h2>Product</h2>
            <Link to="/docs">Documentation</Link>
            <Link to="/components">Components</Link>
            <Link to="/promptlab">PromptLab</Link>
            <a
              href="https://github.com/snork1023/solokit/commits/main"
              rel="noreferrer"
              target="_blank"
            >
              Changelog
            </a>
          </div>

          <div className="footer-col">
            <h2>Pro</h2>
            <Link to="/pricing#pro">SoloKit Pro</Link>
            <Link to="/pricing#pro">What's included</Link>
            <Link to="/pricing">Pricing</Link>
          </div>

          <div className="footer-col">
            <h2>Legal</h2>
            <Link to="/privacy">Privacy</Link>
            <Link to="/terms">Terms</Link>
            <Link to="/cookies">Cookie Policy</Link>
          </div>

          <div className="footer-col">
            <h2>Company</h2>
            <Link to="/">About</Link>
            <a
              href="https://github.com/snork1023/solokit"
              rel="noreferrer"
              target="_blank"
            >
              GitHub
            </a>
            <a
              href="https://github.com/snork1023/solokit/issues"
              rel="noreferrer"
              target="_blank"
            >
              Contact
            </a>
          </div>
        </nav>
      </div>
    </footer>
  );
}