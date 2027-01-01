import { useEffect, useRef, useState, type ReactElement } from "react";
import {
  Accessibility, Cookie, CreditCard, KeyRound, Mail,
  ALargeSmall, Monitor, Shield, ShieldCheck, Sparkles, UserRound,
} from "lucide-react";
import { NavLink } from "react-router-dom";

const groups = [
  {
    label: "User",
    links: [
      { label: "Profile", to: "/settings/profile", icon: UserRound },
      { label: "AI features", to: "/settings/ai-features", icon: Sparkles },
    ],
  },
  {
    label: "Security",
    links: [
      { label: "Login", to: "/settings/login", icon: KeyRound },
      { label: "Multi-factor", to: "/settings/multi-factor", icon: ShieldCheck },
      { label: "Sessions", to: "/settings/sessions", icon: Monitor },
    ],
  },
  {
    label: "Billing",
    links: [{ label: "Billing", to: "/settings/billing", icon: CreditCard }],
  },
  {
    label: "Data and privacy",
    links: [
      { label: "Cookies", to: "/settings/cookies", icon: Cookie },
      { label: "Personalization", to: "/settings/personalization", icon: Shield },
    ],
  },
  {
    label: "Visual",
    links: [
      { label: "Accessibility", to: "/settings/accessibility", icon: Accessibility },
      { label: "Layout", to: "/settings/appearance", icon: ALargeSmall },
    ],
  },
  {
    label: "Support",
    links: [{ label: "Contact", to: "/contact", icon: Mail }],
  },
];

export default function SettingsSidebar(): ReactElement {
  const navRef = useRef<HTMLElement>(null);
  const linksRef = useRef<HTMLDivElement>(null);
  const highlightRef = useRef<HTMLSpanElement>(null);
  const highlightedLink = useRef<HTMLElement | null>(null);
  const [overflow, setOverflow] = useState({ top: false, bottom: false, left: false, right: false });

  function clearHighlight(): void {
    highlightedLink.current = null;
    if (highlightRef.current) highlightRef.current.style.opacity = "0";
  }

  function moveHighlight(target: EventTarget | null): void {
    if (!(target instanceof Element)) return;
    const link = target.closest<HTMLElement>("[data-settings-link]");
    const container = linksRef.current;
    const highlight = highlightRef.current;
    if (!link || !container || !highlight || !container.contains(link)) return;
    if (highlightedLink.current === link) return;

    const wasVisible = highlightedLink.current !== null;
    highlightedLink.current = link;
    if (!wasVisible) highlight.style.transitionDuration = "0ms";
    const bounds = link.getBoundingClientRect();
    const containerBounds = container.getBoundingClientRect();
    highlight.style.transform = `translate3d(${bounds.left - containerBounds.left}px, ${bounds.top - containerBounds.top}px, 0)`;
    highlight.style.width = `${link.offsetWidth}px`;
    highlight.style.height = `${link.offsetHeight}px`;
    if (!wasVisible) {
      void highlight.offsetHeight;
      highlight.style.transitionDuration = "";
    }
    highlight.style.opacity = "1";
  }

  useEffect(() => {
    window.addEventListener("resize", clearHighlight);
    return () => window.removeEventListener("resize", clearHighlight);
  }, []);

  useEffect(() => {
    const nav = navRef.current;
    const links = linksRef.current;
    if (!nav || !links) return;

    function updateOverflow(): void {
      if (!nav) return;
      const next = {
        top: nav.scrollTop > 1,
        bottom: nav.scrollHeight - nav.clientHeight - nav.scrollTop > 1,
        left: nav.scrollLeft > 1,
        right: nav.scrollWidth - nav.clientWidth - nav.scrollLeft > 1,
      };
      setOverflow((current) =>
        current.top === next.top && current.bottom === next.bottom &&
        current.left === next.left && current.right === next.right ? current : next,
      );
    }

    const observer = new ResizeObserver(updateOverflow);
    observer.observe(nav);
    observer.observe(links);
    nav.addEventListener("scroll", updateOverflow, { passive: true });
    updateOverflow();
    return () => {
      observer.disconnect();
      nav.removeEventListener("scroll", updateOverflow);
    };
  }, []);

  return (
    <aside className="settings-sidebar">
      <div className={`settings-sidebar-card${overflow.top ? " has-overflow-top" : ""}${overflow.bottom ? " has-overflow-bottom" : ""}${overflow.left ? " has-overflow-left" : ""}${overflow.right ? " has-overflow-right" : ""}`}>
        <nav aria-label="Settings navigation" className="settings-nav" ref={navRef}>
          <div
            className="settings-nav-list"
            onBlurCapture={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) clearHighlight();
            }}
            onFocusCapture={(event) => moveHighlight(event.target)}
            onPointerLeave={() => {
              clearHighlight();
              if (linksRef.current?.contains(document.activeElement)) {
                moveHighlight(document.activeElement);
              }
            }}
            onPointerOver={(event) => {
              if (event.pointerType === "mouse") moveHighlight(event.target);
            }}
            ref={linksRef}
          >
            <span aria-hidden="true" className="settings-nav-highlight" ref={highlightRef} />
            {groups.map(({ label, links }) => (
              <div className="settings-nav-group" key={label}>
                <p className="settings-nav-heading">{label}</p>
                {links.map(({ icon: Icon, label: linkLabel, to }) => (
                  <NavLink data-settings-link="" end key={to} to={to}>
                    <span className="settings-nav-icon">
                      <Icon aria-hidden="true" size={15} strokeWidth={1.65} />
                    </span>
                    <span>{linkLabel}</span>
                  </NavLink>
                ))}
              </div>
            ))}
          </div>
        </nav>
      </div>
    </aside>
  );
}
