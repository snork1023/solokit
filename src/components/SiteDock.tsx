import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactElement,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import type { User } from "@supabase/supabase-js";
import { showToast } from "../lib/toast";
import PrimaryCTA from "./PrimaryCTA";

export type SearchGuide = {
  slug: string;
  title: string;
  description: string;
};

type SiteDockProps = {
  guides: SearchGuide[];
};

type Theme = "light" | "dark";
type ThemeMode = Theme | "system";
type ThemeSelection = {
  theme: Theme;
  source: "device" | "user";
};

function getDeviceTheme(): Theme {
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function getThemeSelection(): ThemeSelection {
  try {
    const savedTheme = window.localStorage.getItem("solokit-theme");
    if (savedTheme === "light" || savedTheme === "dark") {
      return { theme: savedTheme, source: "user" };
    }
  } catch (error) {
    console.warn("Could not read the saved theme; following device settings.", error);
  }

  return { theme: getDeviceTheme(), source: "device" };
}

export default function SiteDock({ guides }: SiteDockProps): ReactElement {
  const [themeSelection, setThemeSelection] = useState(getThemeSelection);
  const theme = themeSelection.theme;
  const [isScrolled, setIsScrolled] = useState(false);
  const [signedInUser, setSignedInUser] = useState<User | null>(null);
  const [accountDisplayName, setAccountDisplayName] = useState("");
  const [accountAvatarUrl, setAccountAvatarUrl] = useState("");
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [noResults, setNoResults] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const accountMenuItemsRef = useRef<HTMLDivElement>(null);
  const highlightedMenuOption = useRef<HTMLElement | null>(null);
  const [accountMenuHighlight, setAccountMenuHighlight] = useState<{
    top: number;
    height: number;
    danger: boolean;
    visible: boolean;
    animatePosition: boolean;
  } | null>(null);
  const accountMenuHighlightFrame = useRef<number | null>(null);
  const themeTransitionTimer = useRef<number | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const navHighlightFrame = useRef<number | null>(null);
  const navHighlightVisible = useRef(false);
  const navigate = useNavigate();

  const matchingGuides = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    if (!normalizedQuery) return guides.slice(0, 4);
    return guides
      .filter((guide) =>
        `${guide.title} ${guide.description}`
          .toLocaleLowerCase()
          .includes(normalizedQuery),
      )
      .slice(0, 4);
  }, [guides, query]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.getElementById("theme-color")?.setAttribute(
      "content",
      theme === "dark" ? "#18181b" : "#fafafa",
    );
  }, [theme]);

  useEffect(() => {
    try {
      const density = window.localStorage.getItem("solokit-density");
      const textScale = window.localStorage.getItem("solokit-text-scale");
      document.documentElement.dataset.density =
        density === "compact" || density === "simple" ? density : "normal";
      document.documentElement.dataset.textScale =
        textScale === "large" ? "large" : "normal";
    } catch (error) {
      console.warn("Could not apply saved display preferences.", error);
    }
  }, []);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    void import("../lib/supabase")
      .then(({ supabase }) => {
        if (!active) return;
        const syncUser = (user: User | null) => {
          setSignedInUser(user);
          if (!user) {
            setAccountDisplayName("");
            setAccountAvatarUrl("");
            setIsAccountMenuOpen(false);
            return;
          }
          void supabase
            .from("profiles")
            .select("display_name, avatar_url")
            .eq("id", user.id)
            .maybeSingle()
            .then(({ data, error }) => {
              if (!active) return;
              if (error) {
                console.warn("Could not load the account display name.", error);
                return;
              }
              setAccountDisplayName(data?.display_name ?? "");
              setAccountAvatarUrl(data?.avatar_url ?? "");
            });
        };
        const {
          data: { subscription },
        } = supabase.auth.onAuthStateChange((_event, session) => {
          syncUser(session?.user ?? null);
        });
        unsubscribe = () => subscription.unsubscribe();
        return supabase.auth.getUser().then(({ data, error }) => {
          if (!active) return;
          if (error) {
            console.warn("Could not check the current sign-in state.", error);
            return;
          }
          syncUser(data.user);
        });
      })
      .catch((error: unknown) => {
        if (active) console.error("Could not load account sign-in state.", error);
      });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  useEffect(() => {
    function refreshAccountName(): void {
      void import("../lib/supabase")
        .then(async ({ supabase }) => {
          const { data, error } = await supabase.auth.getUser();
          if (error) throw error;
          if (!data.user) return;
          const { data: profile, error: profileError } = await supabase
            .from("profiles")
            .select("display_name, avatar_url")
            .eq("id", data.user.id)
            .maybeSingle();
          if (profileError) throw profileError;
          setAccountDisplayName(profile?.display_name ?? "");
          setAccountAvatarUrl(profile?.avatar_url ?? "");
        })
        .catch((error: unknown) =>
          console.warn("Could not refresh the account display name.", error),
        );
    }
    window.addEventListener("solokit-profile-updated", refreshAccountName);
    return () =>
      window.removeEventListener("solokit-profile-updated", refreshAccountName);
  }, []);

  useEffect(() => {
    function syncTheme(event: Event): void {
      const selectedTheme = (event as CustomEvent<ThemeMode>).detail;
      if (selectedTheme === "system") {
        setThemeSelection({ theme: getDeviceTheme(), source: "device" });
      } else if (selectedTheme === "light" || selectedTheme === "dark") {
        setThemeSelection({ theme: selectedTheme, source: "user" });
      }
    }
    window.addEventListener("solokit-theme-change", syncTheme);
    return () => window.removeEventListener("solokit-theme-change", syncTheme);
  }, []);

  useEffect(
    () => () => {
      if (themeTransitionTimer.current !== null) {
        window.clearTimeout(themeTransitionTimer.current);
      }
      if (navHighlightFrame.current !== null) {
        window.cancelAnimationFrame(navHighlightFrame.current);
      }
      if (accountMenuHighlightFrame.current !== null) {
        window.cancelAnimationFrame(accountMenuHighlightFrame.current);
      }
      delete document.documentElement.dataset.themeTransition;
    },
    [],
  );

  useEffect(() => {
    const deviceTheme = window.matchMedia("(prefers-color-scheme: dark)");
    function followDeviceTheme(event: MediaQueryListEvent): void {
      setThemeSelection((selection) =>
        selection.source === "device"
          ? { theme: event.matches ? "dark" : "light", source: "device" }
          : selection,
      );
    }

    deviceTheme.addEventListener("change", followDeviceTheme);
    return () => deviceTheme.removeEventListener("change", followDeviceTheme);
  }, []);

  useEffect(() => {
    function updateScrollState(): void {
      const scrollTop = Math.max(
        window.scrollY,
        document.documentElement.scrollTop,
        document.body.scrollTop,
      );
      setIsScrolled(scrollTop > 8);
    }

    updateScrollState();
    window.addEventListener("scroll", updateScrollState, { passive: true });
    return () => window.removeEventListener("scroll", updateScrollState);
  }, []);

  useEffect(() => {
    if (searchOpen) searchInput.current?.focus();
  }, [searchOpen]);

  useEffect(() => {
    function dismissOutsideAccountMenu(event: PointerEvent): void {
      const menu = accountMenuRef.current;
      if (
        menu &&
        isAccountMenuOpen &&
        event.target instanceof Node &&
        !menu.contains(event.target)
      ) {
        closeAccountMenu();
      }
    }

    function dismissAccountMenuWithEscape(event: KeyboardEvent): void {
      const menu = accountMenuRef.current;
      if (event.key !== "Escape" || !isAccountMenuOpen) return;
      closeAccountMenu();
      menu?.querySelector("button")?.focus();
    }

    document.addEventListener("pointerdown", dismissOutsideAccountMenu);
    window.addEventListener("keydown", dismissAccountMenuWithEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutsideAccountMenu);
      window.removeEventListener("keydown", dismissAccountMenuWithEscape);
    };
  }, [isAccountMenuOpen]);

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent): void {
      if ((event.metaKey || event.ctrlKey) && event.key.toLocaleLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((isOpen) => !isOpen);
      }

      if (event.key === "Escape") setSearchOpen(false);
    }

    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  function submitSearch(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const firstMatch = matchingGuides[0];
    if (!firstMatch) {
      setNoResults(true);
      return;
    }

    setNoResults(false);
    setSearchOpen(false);
    setQuery("");
    navigate(`/docs/${firstMatch.slug}/overview`);
  }

  function toggleTheme(): void {
    const nextTheme = theme === "dark" ? "light" : "dark";
    const root = document.documentElement;
    root.dataset.themeTransition = "";
    if (themeTransitionTimer.current !== null) {
      window.clearTimeout(themeTransitionTimer.current);
    }
    themeTransitionTimer.current = window.setTimeout(() => {
      delete root.dataset.themeTransition;
      themeTransitionTimer.current = null;
    }, 220);
    setThemeSelection({ theme: nextTheme, source: "user" });
    window.dispatchEvent(
      new CustomEvent("solokit-theme-change", { detail: nextTheme }),
    );
    try {
      window.localStorage.setItem("solokit-theme", nextTheme);
    } catch (error) {
      console.warn("Could not save the selected theme.", error);
    }
  }

  function moveNavHighlight(link: HTMLAnchorElement): void {
    const nav = navRef.current;
    if (!nav || link.closest("nav") !== nav) return;
    const navBounds = nav.getBoundingClientRect();
    const linkBounds = link.getBoundingClientRect();
    const left = `${linkBounds.left - navBounds.left}px`;
    const width = `${linkBounds.width}px`;

    if (navHighlightVisible.current) {
      nav.style.setProperty("--nav-highlight-left", left);
      nav.style.setProperty("--nav-highlight-width", width);
      return;
    }

    if (navHighlightFrame.current !== null) {
      window.cancelAnimationFrame(navHighlightFrame.current);
    }
    nav.classList.remove("has-nav-highlight");
    nav.style.setProperty("--nav-highlight-left", left);
    nav.style.setProperty("--nav-highlight-width", width);
    nav.style.setProperty("--nav-highlight-opacity", "0");
    window.getComputedStyle(nav, "::before").opacity;
    navHighlightFrame.current = window.requestAnimationFrame(() => {
      nav.classList.add("has-nav-highlight");
      nav.style.setProperty("--nav-highlight-opacity", "1");
      navHighlightVisible.current = true;
      navHighlightFrame.current = null;
    });
  }

  function hideNavHighlight(): void {
    if (navHighlightFrame.current !== null) {
      window.cancelAnimationFrame(navHighlightFrame.current);
      navHighlightFrame.current = null;
    }
    const nav = navRef.current;
    nav?.classList.remove("has-nav-highlight");
    nav?.style.setProperty("--nav-highlight-opacity", "0");
    navHighlightVisible.current = false;
  }

  function closeAccountMenu(): void {
    setIsAccountMenuOpen(false);
    clearAccountMenuHighlight();
  }

  function moveAccountMenuHighlight(target: EventTarget | null): void {
    if (!(target instanceof Element)) return;
    const option = target.closest<HTMLElement>("[data-account-menu-option]");
    const container = accountMenuItemsRef.current;
    if (!container) return;
    if (!option) return;
    if (highlightedMenuOption.current === option) return;

    const optionBounds = option.getBoundingClientRect();
    const containerBounds = container.getBoundingClientRect();
    const scaleY = container.offsetHeight
      ? containerBounds.height / container.offsetHeight
      : 1;
    const nextHighlight = {
      top: (optionBounds.top - containerBounds.top) / scaleY,
      height: optionBounds.height / scaleY,
      danger: option.hasAttribute("data-danger"),
      visible: true,
      animatePosition: Boolean(accountMenuHighlight?.visible),
    };
    highlightedMenuOption.current = option;

    if (accountMenuHighlightFrame.current !== null) {
      window.cancelAnimationFrame(accountMenuHighlightFrame.current);
      accountMenuHighlightFrame.current = null;
    }

    setAccountMenuHighlight(nextHighlight);
    if (!nextHighlight.animatePosition) {
      accountMenuHighlightFrame.current = window.requestAnimationFrame(() => {
        if (highlightedMenuOption.current === option) {
          setAccountMenuHighlight((current) =>
            current ? { ...current, animatePosition: true } : null,
          );
        }
        accountMenuHighlightFrame.current = null;
      });
    }
  }

  function clearAccountMenuHighlight(): void {
    if (accountMenuHighlightFrame.current !== null) {
      window.cancelAnimationFrame(accountMenuHighlightFrame.current);
      accountMenuHighlightFrame.current = null;
    }
    highlightedMenuOption.current = null;
    setAccountMenuHighlight((current) =>
      current ? { ...current, visible: false, animatePosition: false } : null,
    );
  }

  const accountName =
    accountDisplayName ||
    (typeof signedInUser?.user_metadata.display_name === "string"
      ? signedInUser.user_metadata.display_name
      : "") ||
    signedInUser?.email ||
    "Your account";
  const accountAvatar =
    accountAvatarUrl ||
    (typeof signedInUser?.user_metadata.avatar_url === "string"
      ? signedInUser.user_metadata.avatar_url
      : "");
  const accountPlan =
    signedInUser?.app_metadata.is_pro === true ? "SoloKit Pro" : "SoloKit Free";

  return (
    <header className={`site-header${isScrolled ? " is-scrolled" : ""}`}>
      <div className="header-inner">
        <Link aria-label="SoloKit home" className="wordmark" to="/">
          <span className="wordmark-content">
            <img alt="" aria-hidden="true" className="wordmark-logo" src="/logo.svg" />
            <span>SoloKit</span>
          </span>
        </Link>

        <nav
          aria-label="Main navigation"
          className="main-nav"
          id="primary-navigation"
          onPointerLeave={(event) => {
            if (event.pointerType !== "mouse") return;
            hideNavHighlight();
          }}
          onPointerOver={(event: ReactPointerEvent<HTMLElement>) => {
            if (event.pointerType !== "mouse") return;
            const target = event.target;
            if (target instanceof Element) {
              const link = target.closest<HTMLAnchorElement>("a");
              if (link) moveNavHighlight(link);
            }
          }}
          ref={navRef}
        >
          <NavLink to="/docs">Docs</NavLink>
          <NavLink to="/components">Components</NavLink>
          <NavLink to="/promptlab">PromptLab</NavLink>
          <NavLink to="/pricing">Pricing</NavLink>
        </nav>

        <div className="header-actions">
          <PrimaryCTA
            arrow={false}
            aria-expanded={searchOpen}
            aria-label="Search guides (Control or Command plus K)"
            className="search-trigger"
            onClick={() => setSearchOpen((isOpen) => !isOpen)}
            size="small"
            variant="ghost"
          >
            <span aria-hidden="true" className="search-icon">⌕</span>
            <span className="search-label">Search</span>
            <kbd>⌘ K</kbd>
          </PrimaryCTA>
          <PrimaryCTA
            arrow={false}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            aria-pressed={theme === "dark"}
            className="theme-toggle"
            onClick={toggleTheme}
            size="small"
            title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            variant="ghost"
          >
            <svg
              aria-hidden="true"
              fill="none"
              height="16"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.6"
              viewBox="0 0 24 24"
              width="16"
            >
              {theme === "dark" ? (
                <>
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
                </>
              ) : (
                <path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z" />
              )}
            </svg>
          </PrimaryCTA>
          {signedInUser ? (
            <div className="account-menu" ref={accountMenuRef}>
              <button
                aria-controls="account-menu-popover"
                aria-expanded={isAccountMenuOpen}
                aria-label="Account options"
                className="account-menu-trigger"
                onClick={() => {
                  if (isAccountMenuOpen) closeAccountMenu();
                  else {
                    setIsAccountMenuOpen(true);
                  }
                }}
                type="button"
              >
                {accountAvatar ? (
                  <img alt="" src={accountAvatar} />
                ) : (
                  <span aria-hidden="true" className="account-menu-avatar">
                    {accountName.slice(0, 1).toUpperCase()}
                  </span>
                )}
              </button>
              <div
                aria-hidden={!isAccountMenuOpen}
                className="account-menu-popover"
                data-open={isAccountMenuOpen ? "" : undefined}
                id="account-menu-popover"
                inert={!isAccountMenuOpen}
              >
                <div className="account-menu-identity">
                  {accountAvatar ? (
                    <img alt="" className="account-menu-identity-avatar" src={accountAvatar} />
                  ) : (
                    <span aria-hidden="true" className="account-menu-identity-avatar account-menu-avatar">
                      {accountName.slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <span className="account-menu-profile">
                    <strong>{accountName}</strong>
                    <span>{signedInUser.email}</span>
                    <small className="account-menu-plan-badge">{accountPlan}</small>
                  </span>
                </div>
                <div
                  className="account-menu-items"
                  onBlurCapture={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget)) {
                      clearAccountMenuHighlight();
                    }
                  }}
                  onFocusCapture={(event) => {
                    moveAccountMenuHighlight(event.target);
                  }}
                  onPointerLeave={clearAccountMenuHighlight}
                  onPointerOver={(event: ReactPointerEvent<HTMLDivElement>) => {
                    if (event.pointerType === "mouse") {
                      moveAccountMenuHighlight(event.target);
                    }
                  }}
                  ref={accountMenuItemsRef}
                >
                  <span
                    aria-hidden="true"
                    className={`account-menu-highlight${accountMenuHighlight?.danger ? " is-danger" : ""}${accountMenuHighlight && !accountMenuHighlight.animatePosition ? " is-positioning" : ""}`}
                    style={
                      accountMenuHighlight
                        ? {
                            height: `${accountMenuHighlight.height}px`,
                            opacity: accountMenuHighlight.visible ? 1 : 0,
                            transform: `translateY(${accountMenuHighlight.top}px)`,
                          }
                        : undefined
                    }
                  />
                  <div className="account-menu-group">
                    <p className="account-menu-group-heading">User settings</p>
                    <Link
                      data-account-menu-option=""
                      onClick={closeAccountMenu}
                      to="/settings/profile"
                    >
                      General
                    </Link>
                    <Link
                      data-account-menu-option=""
                      onClick={closeAccountMenu}
                      to="/settings/appearance"
                    >
                      Appearance
                    </Link>
                  </div>
                  <div className="account-menu-group account-menu-group--account">
                    <p className="account-menu-group-heading">Account settings</p>
                    <Link
                      data-account-menu-option=""
                      onClick={closeAccountMenu}
                      to="/settings/billing"
                    >
                      Billing
                    </Link>
                    <Link
                      data-account-menu-option=""
                      onClick={closeAccountMenu}
                      to="/settings/danger"
                    >
                      Danger zone
                    </Link>
                  </div>
                  <div className="account-menu-group account-menu-group--signout">
                    <p className="account-menu-group-heading">Sign out</p>
                    <PrimaryCTA
                      arrow={false}
                      className="account-menu-action account-menu-logout"
                      data-account-menu-option=""
                      data-danger=""
                      onClick={async () => {
                        try {
                          const { supabase } = await import("../lib/supabase");
                          const { error } = await supabase.auth.signOut();
                          if (error) {
                            console.error("Could not sign out.", error);
                            showToast({
                              title: "Could not sign out",
                              message: error.message,
                              variant: "error",
                            });
                          }
                        } catch (error) {
                          console.error("Could not load account sign-out.", error);
                          showToast({
                            title: "Could not sign out",
                            message:
                              error instanceof Error
                                ? error.message
                                : "Could not sign out. Try again.",
                            variant: "error",
                          });
                        }
                      }}
                      variant="ghost"
                    >
                      Log Out
                    </PrimaryCTA>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <>
              <PrimaryCTA
                arrow={false}
                className="login-link"
                size="small"
                to="/account?mode=login"
                variant="secondary"
              >
                Log in
              </PrimaryCTA>
              <PrimaryCTA size="small" to="/account?mode=signup">
                Sign up
              </PrimaryCTA>
            </>
          )}
        </div>
      </div>

      {searchOpen && (
        <div className="search-popover">
          <form onSubmit={submitSearch} role="search">
            <label className="sr-only" htmlFor="guide-search">
              Search documentation
            </label>
            <input
              autoComplete="off"
              id="guide-search"
              onChange={(event) => {
                setQuery(event.target.value);
                setNoResults(false);
              }}
              placeholder="Search guides..."
              ref={searchInput}
              type="search"
              value={query}
            />
            <PrimaryCTA
              arrow={false}
              aria-label="Go to first matching guide"
              size="small"
              type="submit"
            >
              Enter
            </PrimaryCTA>
          </form>
          <p aria-live="polite" className="search-hint">
            {noResults
              ? "No guide matches that search. Try another phrase."
              : query
                ? matchingGuides.length
                  ? "Matching guides"
                  : "No matching guides yet."
                : "Popular guides"}
          </p>
          {matchingGuides.length > 0 && (
            <ul className="search-results">
              {matchingGuides.map((guide) => (
                <li key={guide.slug}>
                  <Link
                    onClick={() => {
                      setSearchOpen(false);
                      setQuery("");
                    }}
                    to={`/docs/${guide.slug}/overview`}
                  >
                    {guide.title}
                    <span aria-hidden="true">↗</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </header>
  );
}
