import {
  lazy,
  Suspense,
  useEffect,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
} from "react";
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useParams,
} from "react-router-dom";
import AccountLoadingSkeleton from "./components/AccountLoadingSkeleton";
import PrimaryCTA from "./components/PrimaryCTA";
import SiteDock from "./components/SiteDock";
import ToastHost from "./components/ToastHost";

const AccountPage = lazy(() => import("./pages/auth/AuthRoutes"));
const ResetPasswordPage = lazy(() =>
  import("./pages/auth/ResetPassword").then(({ ResetLink }) => ({ default: ResetLink })),
);
const SettingsPage = lazy(() => import("./pages/settings/settings"));

type GuideCategory = {
  slug: string;
  title: string;
  description: string;
  number: string;
};

const guideCategories: GuideCategory[] = [
  {
    slug: "anti-slop-and-aesthetics",
    title: "Anti-slop and aesthetics",
    description: "Make interfaces feel considered, useful, and unmistakably human.",
    number: "01",
  },
  {
    slug: "ai-models-tokening-and-caching",
    title: "AI models, tokens, and caching",
    description: "Choose models and manage context without wasting time or budget.",
    number: "02",
  },
  {
    slug: "markdown-context-and-rules",
    title: "Markdown context and rules",
    description: "Give coding tools focused instructions they can actually follow.",
    number: "03",
  },
  {
    slug: "brand-kits-and-design-tokens",
    title: "Brand kits and design tokens",
    description: "Turn a visual direction into a consistent, reusable system.",
    number: "04",
  },
  {
    slug: "ui-mechanics",
    title: "UI mechanics",
    description: "Build controls that respond clearly to every user action.",
    number: "05",
  },
  {
    slug: "ux-and-spatial-layout",
    title: "UX and spatial layout",
    description: "Make the important thing easy to find on every screen size.",
    number: "06",
  },
  {
    slug: "components",
    title: "Components",
    description: "Compose reliable interfaces from small, accessible building blocks.",
    number: "07",
  },
  {
    slug: "security",
    title: "Security",
    description: "Protect accounts and data by designing for trust from the start.",
    number: "08",
  },
  {
    slug: "deploying",
    title: "Deploying",
    description: "Move from a working build to a stable, observable release.",
    number: "09",
  },
  {
    slug: "cold-scaling-and-google-seo",
    title: "Cold scaling and Google SEO",
    description: "Help new visitors and search engines understand your product.",
    number: "10",
  },
  {
    slug: "accessibility-and-inclusive-design",
    title: "Accessibility and inclusive design",
    description: "Make your product usable with different bodies, senses, and tools.",
    number: "11",
  },
  {
    slug: "state-management-and-data-fetching",
    title: "State management and data fetching",
    description: "Keep interfaces and server data in sync without surprises.",
    number: "12",
  },
  {
    slug: "error-handling-logging-and-debugging",
    title: "Error handling, logging, and debugging",
    description: "Find the cause of failures and help people recover from them.",
    number: "13",
  },
  {
    slug: "monetization-billing-and-webhooks",
    title: "Monetization, billing, and webhooks",
    description: "Handle plans and payment events deliberately and safely.",
    number: "14",
  },
];

const guideTopics: Record<string, string[]> = {
  "anti-slop-and-aesthetics": [
    "Anatomy of AI slop",
    "Cognitive overload",
    "The human touch checklist",
    "Generic to polished",
  ],
  "ai-models-tokening-and-caching": [
    "AI coding explained",
    "Token economics",
    "Context windows",
    "AI hallucinations",
    "Prompt caching strategies",
    "Diff-based editing workflows",
  ],
  "markdown-context-and-rules": [
    "The 4-file project blueprint",
    "File maps (IOF)",
    "Enforcing rules via markdown",
    "Using tasks.md and plan.md",
  ],
  "brand-kits-and-design-tokens": [
    "15-minute brand kit integration",
    "Semantic color tokens",
    "The 60-30-10 color ratio",
    "Automated asset pipelines",
  ],
  "ui-mechanics": [
    "Optical alignment",
    "Concentric border radii",
    "Elevation and depth",
    "Tabular figures",
    "Dark vs. light luminance",
  ],
  "ux-and-spatial-layout": [
    "Fluid breakpoints",
    "Triangular eye-tracking",
    "Safe-triangle hover menus",
    "Thumb-zone ergonomics",
    "Optimistic UI and skeleton loaders",
    "Progressive disclosure and empty states",
  ],
  components: [
    "Top navbars",
    "Command palettes",
    "Multi-step forms",
    "Hero sections",
    "Dense data tables and toast notifications",
  ],
  security: [
    "Server-side validation",
    "Environment secret management",
    "API protection and payload sanitization",
    "Supabase RLS traps",
    "Prompt injection and webhook verification",
    "The pre-launch security audit",
  ],
  deploying: [
    "Git survival guide",
    "Package manager hygiene",
    "Environment variable syncing",
    "Zero-config hosting and migrations",
    "Custom domains and SSL",
    "Production databases and auth",
    "Post-launch monitoring and cost caps",
  ],
  "cold-scaling-and-google-seo": [
    "Eliminating lorem ipsum",
    "The indexing trap",
    "No text fluff",
    "Subdomain architecture",
    "Sitemaps and OpenGraph",
    "Programmatic SEO",
  ],
  "accessibility-and-inclusive-design": [
    "Keyboard navigation",
    "Focus rings and ARIA",
    "Color contrast",
    "Accessible modals",
    "The pre-launch accessibility audit",
  ],
  "state-management-and-data-fetching": [
    "Client vs. server state",
    "Optimistic updates",
    "Secure browser storage",
    "Preventing waterfall requests",
  ],
  "error-handling-logging-and-debugging": [
    "Stack traces and error boundaries",
    "Sentry monitoring",
    "Systematic debugging prompts",
    "Cleaning up code",
    "Async failures and network timeouts",
  ],
  "monetization-billing-and-webhooks": [
    "Payment checkouts",
    "Webhook idempotency",
    "Server-side entitlement gating",
    "Subscription lifecycle",
  ],
};

function topicSlug(topic: string): string {
  return topic
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const freeComponents = [
  ["Responsive navbar", "A small-screen-ready header with clear actions and keyboard access."],
  ["Hero section", "A focused introduction with one primary action and useful context."],
  ["Feature grid", "A scannable way to explain the value of a product."],
  ["Alert banner", "A visible, accessible message for important updates."],
  ["Pricing display", "A clear comparison of plans and what each one includes."],
];

const proComponents = [
  ["Command palette", "Keyboard-driven navigation and actions."],
  ["Dense data table", "Sorting, selection, and bulk actions for real workflows."],
  ["Multi-step form", "A guided flow that preserves answers between steps."],
  ["File upload dropzone", "A clear upload flow with progress and error states."],
  ["Accessible modal", "A dialog designed for keyboard and screen-reader use."],
  ["Interactive pricing table", "Plan comparisons that make differences easy to scan."],
];

const promptExamples = [
  ["Schema to CRUD", "Turn a data model into a consistent starting point for app features."],
  ["Security review", "Check authorization, validation, and data handling before launch."],
  ["Supabase RLS", "Draft least-privilege policies from the shape of your tables."],
  ["Systematic debugging", "Trace a bug from its symptoms to a testable root cause."],
  ["Dead code sweep", "Find unused code and remove it without disturbing active behavior."],
];

function ScrollToTop(): null {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (hash) {
      requestAnimationFrame(() => {
        document.querySelector(hash)?.scrollIntoView();
      });
      return;
    }

    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [pathname, hash]);

  return null;
}

function SiteFooter(): ReactElement {
  return (
    <footer className="site-footer">
      <div className="footer-main">
        <div className="footer-brand">
          <Link aria-label="SoloKit home" className="wordmark" to="/">
            <img alt="" aria-hidden="true" className="wordmark-logo" src="/logo.svg" />
            <span>SoloKit</span>
          </Link>
          <p>The definitive guide for modern developers.</p>
        </div>
        <div className="footer-links">
          <div>
            <h2>Product</h2>
            <Link to="/docs">Documentation</Link>
            <Link to="/components">Components</Link>
            <Link to="/promptlab">PromptLab</Link>
            <a href="https://github.com/snork1023/solokit/commits/main" rel="noreferrer" target="_blank">Changelog</a>
          </div>
          <div>
            <h2>Pro</h2>
            <Link to="/pricing#pro">SoloKit Pro</Link>
            <Link to="/pricing#pro">What's included</Link>
            <Link to="/pricing">Pricing</Link>
          </div>
          <div>
            <h2>Legal</h2>
            <Link to="/privacy">Privacy</Link>
            <Link to="/terms">Terms</Link>
            <Link to="/cookies">Cookie Policy</Link>
          </div>
          <div>
            <h2>Company</h2>
            <Link to="/">About</Link>
            <a href="https://github.com/snork1023/solokit" rel="noreferrer" target="_blank">GitHub</a>
            <a href="https://github.com/snork1023/solokit/issues" rel="noreferrer" target="_blank">Contact</a>
          </div>
        </div>
        <span className="footer-expression" aria-hidden="true">&gt;_</span>
      </div>
      <div className="footer-bottom">
        <span>© 2026 getsolokit.dev. Made with &lt;3</span>
      </div>
    </footer>
  );
}

function SiteLayout({ children }: { children: ReactElement }): ReactElement {
  const { pathname } = useLocation();
  const isAccountPage =
    pathname === "/auth" || pathname.startsWith("/auth/") || pathname === "/account";

  useEffect(() => {
    if (!isAccountPage) return;
    let savedTheme: string | null = null;
    try {
      savedTheme = window.localStorage.getItem("solokit-theme");
    } catch (error) {
      console.warn("Could not read the saved theme.", error);
    }
    const theme = savedTheme === "light" || savedTheme === "dark"
      ? savedTheme
      : window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    document.documentElement.dataset.theme = theme;
    document.getElementById("theme-color")?.setAttribute(
      "content",
      theme === "dark" ? "#18181b" : "#fafafa",
    );
    window.dispatchEvent(new CustomEvent("solokit-theme-change", { detail: theme }));
  }, [isAccountPage]);

  return (
    <>
      {!isAccountPage && <SiteDock />}
      {children}
      {!isAccountPage && <SiteFooter />}
      <ToastHost />
    </>
  );
}

function HomePage(): ReactElement {
  return (
    <main>
      <section className="hero page-width">
        <div className="hero-copy">
          <p className="eyebrow">
            FIELD NOTES FOR THE ONE-PERSON PRODUCT TEAM
          </p>
          <h1>
            Build the thing.
            <br />
            <span>Know why it works.</span>
          </h1>
          <p className="hero-description">
            For the stretch between “it runs” and “I’d ship this.” Get the
            design, engineering, and product decisions explained without the
            cargo cult.
          </p>
          <div className="hero-actions">
            <PrimaryCTA size="large" to="/docs">
              Explore the guides
            </PrimaryCTA>
            <a className="text-button" href="#components">
              See what you can build <span aria-hidden="true">↓</span>
            </a>
          </div>
          <div className="hero-proof">
            <span className="proof-expression" aria-hidden="true">
              &gt;_
            </span>
            <span>Practical notes. Real trade-offs. No magic shortcuts.</span>
          </div>
        </div>

        <div
          aria-label="A preview of a SoloKit accessibility guide"
          className="guide-preview"
          onPointerLeave={(event) => {
            event.currentTarget.style.setProperty("--tilt-x", "0deg");
            event.currentTarget.style.setProperty("--tilt-y", "0deg");
            event.currentTarget.style.setProperty("--shift-x", "0px");
            event.currentTarget.style.setProperty("--shift-y", "0px");
          }}
          onPointerMove={(event: ReactPointerEvent<HTMLDivElement>) => {
            if (event.pointerType !== "mouse") return;
            const bounds = event.currentTarget.getBoundingClientRect();
            const x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
            const y = ((event.clientY - bounds.top) / bounds.height) * 2 - 1;
            event.currentTarget.style.setProperty("--tilt-x", `${-y * 4}deg`);
            event.currentTarget.style.setProperty("--tilt-y", `${x * 5}deg`);
            event.currentTarget.style.setProperty("--shift-x", `${x * 3}px`);
            event.currentTarget.style.setProperty("--shift-y", `${y * 3}px`);
          }}
          role="img"
        >
          <div className="preview-topbar">
            <span className="preview-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span>SoloKit / field-notes / a11y</span>
            <span className="preview-menu" aria-hidden="true">
              ···
            </span>
          </div>
          <div className="preview-content">
            <div className="preview-sidebar">
              <span className="preview-sidebar-title">GUIDES</span>
              <span className="preview-side-link active">Accessibility</span>
              <span className="preview-side-link">Design tokens</span>
              <span className="preview-side-link">Error handling</span>
              <span className="preview-side-link">Security</span>
            </div>
            <div className="preview-article">
              <span className="preview-kicker">FIELD NOTE 11 / 8 MIN READ</span>
              <h2>Details are the product.</h2>
              <p>
                Accessibility is not a finishing touch. It is how more people
                can use what you make.
              </p>
              <div className="preview-code">
                <span>01</span> &lt;button type="button"&gt;
                <br />
                <span>02</span> &nbsp; Save changes
                <br />
                <span>03</span> &lt;/button&gt;
              </div>
              <div className="preview-note">
                <span aria-hidden="true">✓</span>
                <span>Start with the right HTML element.</span>
              </div>
            </div>
          </div>
          <span className="preview-watermark" aria-hidden="true">
            &gt;_
          </span>
        </div>
      </section>

      <section aria-label="What SoloKit offers" className="intro-strip page-width">
        <div>
          <span className="strip-number">14</span>
          <span>clear guide categories</span>
        </div>
        <div>
          <span className="strip-number">5</span>
          <span>starter components</span>
        </div>
        <div>
          <span className="strip-number">1</span>
          <span>hands-on brand kit</span>
        </div>
      </section>

      <section className="section-block page-width" id="components">
        <div className="section-heading">
          <div>
            <p className="eyebrow">A useful place to start</p>
            <h2>From first sketch to shipped product.</h2>
          </div>
          <Link className="subtle-link" to="/docs">
            Browse all guides <span aria-hidden="true">→</span>
          </Link>
        </div>
        <div className="feature-grid">
          <Link className="feature-card" to="/components">
            <span className="card-icon" aria-hidden="true">
              [ ]
            </span>
            <span className="card-label">01 / BUILD</span>
            <h3>Components that do the job.</h3>
            <p>
              Start with practical interface patterns made to be adapted,
              understood, and used with a keyboard.
            </p>
            <span className="card-link">
              Explore components <span aria-hidden="true">↗</span>
            </span>
          </Link>
          <Link className="feature-card" id="promptlab" to="/promptlab">
            <span className="card-icon" aria-hidden="true">
              ✳
            </span>
            <span className="card-label">02 / SHAPE</span>
            <h3>Find a visual direction.</h3>
            <p>
              Turn colors, type, and voice into a brand kit your product can
              follow consistently.
            </p>
            <span className="card-link">
              Explore brand kits <span aria-hidden="true">↗</span>
            </span>
          </Link>
          <Link className="feature-card" to="/docs/markdown-context-and-rules/overview">
            <span className="card-icon" aria-hidden="true">
              &gt;_
            </span>
            <span className="card-label">03 / THINK</span>
            <h3>Make AI work with you.</h3>
            <p>
              Give your coding tools useful context, clear rules, and a
              well-defined next step.
            </p>
            <span className="card-link">
              Explore the guides <span aria-hidden="true">↗</span>
            </span>
          </Link>
        </div>
      </section>

      <section aria-labelledby="pricing-heading" className="section-block page-width pricing-section" id="pricing">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Start for free</p>
            <h2 id="pricing-heading">Useful tools, with room to grow.</h2>
          </div>
          <Link className="subtle-link" to="/docs/monetization-billing-and-webhooks/overview">
            How plans work <span aria-hidden="true">→</span>
          </Link>
        </div>
        <div className="pricing-grid">
          <article className="price-card">
            <span className="card-label">FREE / GET STARTED</span>
            <h3>Build your foundations.</h3>
            <p className="price-amount">$0 <span>forever</span></p>
            <p>
              Full documentation, starter components and prompts, plus 10 AI
              messages each day.
            </p>
            <Link className="subtle-link" to="/docs">
              Explore the free guides <span aria-hidden="true">→</span>
            </Link>
          </article>
          <article className="price-card price-card-featured">
            <span className="card-label">SOLOKIT PRO / GO FURTHER</span>
            <h3>More tools for the work.</h3>
            <p className="price-amount">$19 <span>per month</span></p>
            <p>
              The Pro component vault, advanced prompts, private and commercial
              app licensing, and more.
            </p>
            <p className="price-options">Annual $149 · Lifetime $249</p>
            <Link className="subtle-link" to="/docs/monetization-billing-and-webhooks/overview">
              Read about billing <span aria-hidden="true">→</span>
            </Link>
          </article>
        </div>
      </section>

      <section aria-labelledby="docs-heading" className="docs-callout page-width">
        <div className="callout-expression" aria-hidden="true">
          &gt;_
        </div>
        <div>
          <p className="eyebrow">Good work starts with good foundations</p>
          <h2 id="docs-heading">A little more clarity. A lot less cargo cult.</h2>
          <p>
            Skip the buzzwords. Get plain-language explanations, real examples,
            and the trade-offs behind each decision.
          </p>
        </div>
        <PrimaryCTA to="/docs">
          Open the docs
        </PrimaryCTA>
      </section>
    </main>
  );
}

function DocsPage(): ReactElement {
  return (
    <main className="page-width docs-page">
      <div className="docs-index-layout">
        <aside className="docs-sidebar" aria-label="Documentation navigation">
          <p className="docs-sidebar-label">14 guide categories</p>
          <nav>
            {guideCategories.map((guide) => (
              <div className="docs-sidebar-group" key={guide.slug}>
                <Link
                  className="docs-sidebar-category"
                  to={`/docs/${guide.slug}/overview`}
                >
                  <span>{guide.number}</span>
                  {guide.title}
                </Link>
                <div className="docs-sidebar-subdocuments">
                  {(guideTopics[guide.slug] || []).map((topic) => (
                    <Link
                      className="docs-sidebar-topic"
                      key={topic}
                      to={`/docs/${guide.slug}/${topicSlug(topic)}`}
                    >
                      {topic}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </nav>
        </aside>
        <div className="docs-index-content">
          <div className="docs-page-intro">
            <p className="eyebrow">The SoloKit field guide</p>
            <h1>Build with a clearer picture.</h1>
            <p>
              Straightforward guides for the decisions that make software easier
              to use, safer to run, and better to maintain.
            </p>
          </div>
          <div className="docs-toolbar">
            <span>14 guide categories</span>
            <span>Start anywhere. Learn as you go.</span>
          </div>
          <div className="category-grid">
            {guideCategories.map((guide) => (
              <Link
                className="category-card"
                key={guide.slug}
                to={`/docs/${guide.slug}/overview`}
              >
                <span className="category-number">{guide.number}</span>
                <h2>{guide.title}</h2>
                <p>{guide.description}</p>
                <span aria-hidden="true" className="category-arrow">
                  ↗
                </span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}

function ComponentsPage(): ReactElement {
  return (
    <main className="page-width hub-page">
      <div className="docs-page-intro">
        <p className="eyebrow">The component vault</p>
        <h1>Useful pieces. Ready to make your own.</h1>
        <p>
          Start with accessible patterns that solve familiar interface
          problems, then shape them to fit your product.
        </p>
      </div>
      <section aria-labelledby="primary-cta-heading" className="hub-section primary-cta-section">
        <div className="hub-section-heading">
          <div>
            <p className="eyebrow">Primary action</p>
            <h2 id="primary-cta-heading">A little more momentum.</h2>
          </div>
        </div>
        <p className="primary-cta-intro">
          One clear action, with a quiet specular edge and a satisfying response
          to every click.
        </p>
        <div className="primary-cta-preview-grid">
          <article className="primary-cta-preview" data-cta-theme="light">
            <p className="primary-cta-preview-label">LIGHT MODE</p>
            <div className="primary-cta-preview-actions">
              <PrimaryCTA>Get started</PrimaryCTA>
              <PrimaryCTA variant="secondary">Learn more</PrimaryCTA>
              <PrimaryCTA variant="ghost">Preview</PrimaryCTA>
              <PrimaryCTA loading>Loading</PrimaryCTA>
              <PrimaryCTA disabled>Unavailable</PrimaryCTA>
            </div>
          </article>
          <article className="primary-cta-preview" data-cta-theme="dark">
            <p className="primary-cta-preview-label">DARK MODE</p>
            <div className="primary-cta-preview-actions">
              <PrimaryCTA>Get started</PrimaryCTA>
              <PrimaryCTA variant="secondary">Learn more</PrimaryCTA>
              <PrimaryCTA variant="ghost">Preview</PrimaryCTA>
              <PrimaryCTA loading>Loading</PrimaryCTA>
              <PrimaryCTA disabled>Unavailable</PrimaryCTA>
            </div>
          </article>
        </div>
      </section>
      <section aria-labelledby="free-components-heading" className="hub-section">
        <div className="hub-section-heading">
          <div>
            <p className="eyebrow">Open to everyone</p>
            <h2 id="free-components-heading">Starter components</h2>
          </div>
          <span className="plan-badge">FREE</span>
        </div>
        <div className="hub-grid">
          {freeComponents.map(([title, description], index) => (
            <article className="hub-card" key={title}>
              <span className="category-number">{`0${index + 1}`}</span>
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </section>
      <section aria-labelledby="pro-components-heading" className="hub-section">
        <div className="hub-section-heading">
          <div>
            <p className="eyebrow">For production workflows</p>
            <h2 id="pro-components-heading">SoloKit Pro vault</h2>
          </div>
          <Link className="subtle-link" to="/pricing#pro">
            See Pro plans <span aria-hidden="true">→</span>
          </Link>
        </div>
        <div className="hub-grid">
          {proComponents.map(([title, description], index) => (
            <article className="hub-card" key={title}>
              <span className="category-number">{`P${index + 1}`}</span>
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </section>
      <p className="hub-footnote">
        Component examples are being added. Pro access will be checked against
        your account on the server before protected code is shown.
      </p>
    </main>
  );
}

function PromptLabPage(): ReactElement {
  return (
    <main className="page-width hub-page">
      <div className="docs-page-intro">
        <p className="eyebrow">PromptLab / Brief your tools</p>
        <h1>Give the next idea a better starting point.</h1>
        <p>
          Build a visual brief for your product or give your coding assistant
          clearer, safer instructions.
        </p>
      </div>
      <section aria-labelledby="brand-kit-heading" className="prompt-feature">
        <div>
          <p className="eyebrow">Brand Kit Builder</p>
          <h2 id="brand-kit-heading">A consistent look starts with a few good choices.</h2>
          <p>
            Set your identity, colors, typography, and voice. Use the resulting
            kit as a shared reference for the interfaces you build.
          </p>
          <PrimaryCTA to="/docs/brand-kits-and-design-tokens/overview">
            Read the brand-kit guide
          </PrimaryCTA>
        </div>
        <ol className="prompt-steps">
          <li><span>01</span> Brand identity</li>
          <li><span>02</span> Color palette</li>
          <li><span>03</span> Typography</li>
          <li><span>04</span> Brand voice</li>
        </ol>
      </section>
      <section aria-labelledby="prompt-vault-heading" className="hub-section">
        <div className="hub-section-heading">
          <div>
            <p className="eyebrow">Prompt vault</p>
            <h2 id="prompt-vault-heading">Useful instructions for real work.</h2>
          </div>
        </div>
        <div className="hub-grid">
          {promptExamples.map(([title, description], index) => (
            <article className="hub-card" key={title}>
              <span className="category-number">{`0${index + 1}`}</span>
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </section>
      <p className="hub-footnote">
        Prompt templates and the interactive builder are still being prepared.
        For now, the documentation links above explain the foundations.
      </p>
    </main>
  );
}

function PricingPage(): ReactElement {
  return (
    <main className="page-width hub-page">
      <div className="docs-page-intro">
        <p className="eyebrow">Simple plans</p>
        <h1>Start free. Upgrade when you need more.</h1>
        <p>
          The full guide library is free. Pro adds advanced components,
          engineering prompts, and a commercial-use license.
        </p>
      </div>
      <div className="pricing-grid pricing-page-grid">
        <article className="price-card">
          <span className="card-label">SOLOKIT FREE</span>
          <h2>Everything to get started.</h2>
          <p className="price-amount">$0 <span>forever</span></p>
          <ul className="plan-features">
            <li>All 14 documentation categories</li>
            <li>Starter components and prompts</li>
            <li>Brand Kit Builder</li>
            <li>Personal and public repository use</li>
            <li>10 AI messages per day</li>
          </ul>
          <PrimaryCTA arrow={false} to="/docs" variant="secondary">
            Explore the docs
          </PrimaryCTA>
        </article>
        <article className="price-card price-card-featured" id="pro">
          <span className="card-label">SOLOKIT PRO</span>
          <h2>More room to ship.</h2>
          <p className="price-amount">$19 <span>per month</span></p>
          <p className="price-options">Annual $149 · Lifetime $249</p>
          <ul className="plan-features">
            <li>Everything in Free</li>
            <li>Pro component vault and advanced prompts</li>
            <li>Private and commercial app license</li>
            <li>Unlimited AI messages, subject to rate limits</li>
          </ul>
          <PrimaryCTA to="/auth/signup">
            Get SoloKit Pro
          </PrimaryCTA>
        </article>
      </div>
      <aside className="license-note">
        <h2>What the Pro license allows</h2>
        <p>
          Use Pro code in private repositories and as part of public end-user
          products. Do not publish it as a standalone template or component
          library.
        </p>
        <Link className="subtle-link" to="/terms">
          Read the license terms <span aria-hidden="true">→</span>
        </Link>
      </aside>
    </main>
  );
}

function GuidePage(): ReactElement {
  const { title: slug, section } = useParams<{ title: string; section: string }>();
  const guide = guideCategories.find((category) => category.slug === slug);

  if (!guide) return <NotFoundPage />;

  const topics = guideTopics[guide.slug] || [];
  const currentTopic =
    section && section !== "overview"
      ? topics.find((topic) => topicSlug(topic) === section)
      : undefined;

  return (
    <main className="page-width guide-page">
      <nav aria-label="Breadcrumb" className="breadcrumbs">
        <Link to="/docs">Documentation</Link>
        <span aria-hidden="true">/</span>
        {currentTopic ? (
          <>
            <Link to={`/docs/${guide.slug}/overview`}>{guide.title}</Link>
            <span aria-hidden="true">/</span>
            <span>{currentTopic}</span>
          </>
        ) : (
          <span>{guide.title}</span>
        )}
      </nav>
      <div className="guide-layout">
        <aside className="docs-sidebar guide-sidebar" aria-label="Documentation navigation">
          <Link
            className={`docs-sidebar-category docs-sidebar-overview${section === "overview" || !section ? " active" : ""}`}
            to={`/docs/${guide.slug}/overview`}
          >
            <span>{guide.number}</span>
            Overview
          </Link>
          <p className="docs-sidebar-label">In this guide</p>
          <nav>
            {topics.map((topic) => {
              const topicSection = topicSlug(topic);
              return (
                <Link
                  className={`docs-sidebar-topic${section === topicSection ? " active" : ""}`}
                  key={topic}
                  to={`/docs/${guide.slug}/${topicSection}`}
                >
                  {topic}
                </Link>
              );
            })}
          </nav>
          <Link className="docs-sidebar-all" to="/docs">
            All guide categories <span aria-hidden="true">→</span>
          </Link>
        </aside>
        <article className="guide-article">
          <p className="eyebrow">
            Guide {guide.number} / {currentTopic ? "Sub-document" : "Overview"}
          </p>
          <h1>{currentTopic || guide.title}</h1>
          <p className="guide-lead">
            {currentTopic
              ? `A focused SoloKit guide for ${currentTopic.toLowerCase()}, with practical decisions and implementation guidance.`
              : guide.description}
          </p>
          {currentTopic ? (
            <>
              <div className="guide-note">
                <span className="guide-note-mark" aria-hidden="true">
                  i
                </span>
                <div>
                  <h2>What to get right</h2>
                  <p>
                    Start with the result the user needs, explain why the choice
                    matters, then apply the smallest implementation that is clear,
                    accessible, and easy to maintain.
                  </p>
                  <Link
                    className="subtle-link"
                    to={`/docs/${guide.slug}/overview`}
                  >
                    Back to {guide.title} overview <span aria-hidden="true">→</span>
                  </Link>
                </div>
              </div>
              <div className="guide-doc-nav" aria-label="More sub-documents">
                <p className="docs-sidebar-label">Continue in this guide</p>
                {topics
                  .filter((topic) => topic !== currentTopic)
                  .slice(0, 4)
                  .map((topic) => (
                    <Link
                      className="guide-doc-nav-link"
                      key={topic}
                      to={`/docs/${guide.slug}/${topicSlug(topic)}`}
                    >
                      {topic} <span aria-hidden="true">→</span>
                    </Link>
                  ))}
              </div>
            </>
          ) : (
            <div className="guide-document-grid">
              {topics.map((topic) => (
                <Link
                  className="guide-document-card"
                  key={topic}
                  to={`/docs/${guide.slug}/${topicSlug(topic)}`}
                >
                  <h2>{topic}</h2>
                  <span aria-hidden="true">Read guide →</span>
                </Link>
              ))}
            </div>
          )}
          <p className="guide-section-label">
            Current section: <span>{section || "overview"}</span>
          </p>
        </article>
      </div>
    </main>
  );
}

function PrivacyPage(): ReactElement {
  return (
    <main className="page-width simple-page">
      <p className="eyebrow">The fine print</p>
      <h1>Privacy policy</h1>
      <p>
        The full policy is being prepared before account features launch. This
        preview stores your selected theme locally in your browser and does not
        connect the account forms.
      </p>
      <Link className="subtle-link" to="/">
        Back to home <span aria-hidden="true">→</span>
      </Link>
    </main>
  );
}

function TermsPage(): ReactElement {
  return (
    <main className="page-width hub-page legal-page">
      <div className="docs-page-intro">
        <p className="eyebrow">The fine print</p>
        <h1>Terms of service</h1>
        <p>These key license terms explain how SoloKit Pro code may be used.</p>
      </div>
      <section className="license-note">
        <h2>SoloKit Pro license</h2>
        <p>
          You may use Pro code in private repositories and in public end-user
          applications. You may not publish Pro code as a standalone template
          or component library, or redistribute it as source for others to use
          independently.
        </p>
      </section>
      <p className="hub-footnote">
        This page currently summarizes the Pro source-code restriction; a
        complete terms document will be published before paid access launches.
      </p>
    </main>
  );
}

function CookiePolicyPage(): ReactElement {
  return (
    <main className="page-width simple-page">
      <p className="eyebrow">The fine print</p>
      <h1>Cookie policy</h1>
      <p>
        This preview saves your theme choice in browser local storage. It does
        not currently use advertising or analytics cookies.
      </p>
      <Link className="subtle-link" to="/privacy">
        Read the privacy policy <span aria-hidden="true">→</span>
      </Link>
    </main>
  );
}

function NotFoundPage(): ReactElement {
  return (
    <main className="page-width simple-page">
      <p className="eyebrow">404 / Not found</p>
      <h1>This page wandered off.</h1>
      <p>Try the documentation index to find your way back.</p>
      <PrimaryCTA to="/docs">Browse the docs</PrimaryCTA>
    </main>
  );
}

function RouteLoading(): ReactElement {
  const { pathname, search } = useLocation();
  if (pathname === "/auth" || pathname.startsWith("/auth/")) {
    // "?mode=" is still read for old links and the GitHub sign-in callback.
    const requestedMode = pathname.split("/")[2] ?? new URLSearchParams(search).get("mode");
    if (requestedMode === "onboarding") {
      return <AccountLoadingSkeleton label="Loading account setup..." mode="onboarding" variant="auth" />;
    }
    const mode = requestedMode === "signup" ? "signup" : "login";
    return <AccountLoadingSkeleton label="Loading account..." mode={mode} variant="auth" />;
  }
  if (pathname === "/reset-password") {
    return <AccountLoadingSkeleton label="Loading password reset..." variant="reset" />;
  }
  if (pathname.startsWith("/settings")) {
    const requestedSection = pathname.split("/")[2];
    const section = requestedSection === "billing" || requestedSection === "appearance" || requestedSection === "danger"
      ? requestedSection
      : "profile";
    return <AccountLoadingSkeleton label="Loading your account..." section={section} variant="settings" />;
  }
  return <AccountLoadingSkeleton label="Loading account..." />;
}

function LegacyAccountRedirect(): ReactElement {
  const { search, hash } = useLocation();
  return <Navigate replace to={{ pathname: "/auth", search, hash }} />;
}

function AppRouter(): ReactElement {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <SiteLayout>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/docs" element={<DocsPage />} />
          <Route path="/docs/:title/:section" element={<GuidePage />} />
          <Route path="/components" element={<ComponentsPage />} />
          <Route path="/promptlab" element={<PromptLabPage />} />
          <Route path="/pricing" element={<PricingPage />} />
          <Route path="/guides" element={<Navigate replace to="/docs" />} />
          <Route path="/guides/:slug" element={<Navigate replace to="/docs" />} />
          <Route
            path="/auth/*"
            element={
              <Suspense fallback={<RouteLoading />}>
                <AccountPage />
              </Suspense>
            }
          />
          <Route path="/account" element={<LegacyAccountRedirect />} />
          <Route
            path="/reset-password"
            element={
              <Suspense fallback={<RouteLoading />}>
                <ResetPasswordPage />
              </Suspense>
            }
          />
          <Route path="/onboarding" element={<Navigate replace to="/auth/onboarding" />} />
          <Route
            path="/settings/*"
            element={
              <Suspense fallback={<RouteLoading />}>
                <SettingsPage />
              </Suspense>
            }
          />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/cookies" element={<CookiePolicyPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </SiteLayout>
    </BrowserRouter>
  );
}

export default AppRouter;