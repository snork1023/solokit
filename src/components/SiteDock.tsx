import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Link, NavLink } from "react-router-dom";
import type { User } from "@supabase/supabase-js";
import { CreditCard, LogOut, Palette, Settings } from "lucide-react";
import { showToast } from "./toast";
import PrimaryCTA from "./PrimaryCTA";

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

export default function SiteDock(): ReactElement {
  const [themeSelection, setThemeSelection] = useState(getThemeSelection);
  const theme = themeSelection.theme;
  const [isScrolled, setIsScrolled] = useState(false);
  const [signedInUser, setSignedInUser] = useState<User | null>(null);
  const [accountDisplayName, setAccountDisplayName] = useState("");
  const [accountAvatarUrl, setAccountAvatarUrl] = useState("");
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const accountMenuItemsRef = useRef<HTMLDivElement>(null);
  const highlightedMenuOption = useRef<HTMLElement | null>(null);
  const accountMenuPillRef = useRef<HTMLSpanElement>(null);
  const accountMenuPillLive = useRef(false);
  const themeTransitionTimer = useRef<number | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const navHighlightFrame = useRef<number | null>(null);
  const navHighlightVisible = useRef(false);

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
    const pill = accountMenuPillRef.current;
    if (!option || !container || !pill) return;
    if (highlightedMenuOption.current === option) return;

    const optionBounds = option.getBoundingClientRect();
    const containerBounds = container.getBoundingClientRect();
    const scaleY = container.offsetHeight
      ? containerBounds.height / container.offsetHeight
      : 1;
    const top = (optionBounds.top - containerBounds.top) / scaleY;
    const height = optionBounds.height / scaleY;
    const isDanger = option.hasAttribute("data-danger");

    highlightedMenuOption.current = option;
    pill.classList.toggle("is-danger", isDanger);

    if (!accountMenuPillLive.current) {
      pill.style.transitionDuration = "0ms, 0ms, 150ms";
      pill.style.transform = `translate3d(0, ${top}px, 0)`;
      pill.style.height = `${height}px`;
      void pill.offsetHeight;
      pill.style.transitionDuration = "";
      pill.style.opacity = "1";
      accountMenuPillLive.current = true;
      return;
    }

    pill.style.transform = `translate3d(0, ${top}px, 0)`;
    pill.style.height = `${height}px`;
    pill.style.opacity = "1";
  }

  function clearAccountMenuHighlight(): void {
    highlightedMenuOption.current = null;
    accountMenuPillLive.current = false;
    const pill = accountMenuPillRef.current;
    if (pill) {
      pill.style.opacity = "0";
    }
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
    signedInUser?.app_metadata.is_pro === true ? "Pro" : "Free";

  return (
    <header className={`site-header${isScrolled ? " is-scrolled" : ""}`}>
      <div className="header-inner">
        <div style={{ display: "flex", alignItems: "center", gap: "0px" }}>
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
        </div>

        <div className="header-actions">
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
                  else setIsAccountMenuOpen(true);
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
                  </span>
                  <span className="account-menu-plan-badge">{accountPlan}</span>
                </div>

                <div className="account-menu-divider" />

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
                    className="account-menu-highlight"
                    ref={accountMenuPillRef}
                  />
                  <Link
                    data-account-menu-option=""
                    onClick={closeAccountMenu}
                    to="/settings/profile"
                  >
                    <Settings aria-hidden="true" size={15} strokeWidth={1.75} />
                    <span>General</span>
                  </Link>
                  <Link
                    data-account-menu-option=""
                    onClick={closeAccountMenu}
                    to="/settings/appearance"
                  >
                    <Palette aria-hidden="true" size={15} strokeWidth={1.75} />
                    <span>Appearance</span>
                  </Link>
                  <Link
                    data-account-menu-option=""
                    onClick={closeAccountMenu}
                    to="/settings/billing"
                  >
                    <CreditCard aria-hidden="true" size={15} strokeWidth={1.75} />
                    <span>Billing</span>
                  </Link>

                  <div className="account-menu-divider" />

                  <button
                    className="account-menu-logout"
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
                    type="button"
                  >
                    <LogOut aria-hidden="true" size={15} strokeWidth={1.75} />
                    <span>Log out</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              <PrimaryCTA arrow={false} size="small" to="/auth" variant="ghost">
                Log in
              </PrimaryCTA>
              <PrimaryCTA size="small" to="/auth?mode=signup">
                Get started
              </PrimaryCTA>
            </>
          )}
        </div>
      </div>
    </header>
  );
}