import { useEffect, useRef, useState, type ReactElement } from "react";
import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import { showError } from "./authActions";

const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY;
const LOAD_ERROR = "The security check couldn't load. Check your connection and try again.";

type TurnstileTheme = "light" | "dark";

function getTurnstileTheme(): TurnstileTheme {
  const selectedTheme = document.documentElement.dataset.theme;
  if (selectedTheme === "light" || selectedTheme === "dark") {
    return selectedTheme;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

// Each page owns its widget and token, so no token leaks between screens.
export function useCaptcha() {
  const [token, setToken] = useState("");
  const [theme, setTheme] = useState<TurnstileTheme>(getTurnstileTheme);
  const ref = useRef<TurnstileInstance | null>(null);

  useEffect(() => {
    function syncTheme(event: Event): void {
      const selected = (event as CustomEvent<string>).detail;
      setTheme(selected === "light" || selected === "dark" ? selected : getTurnstileTheme());
      setToken("");
    }
    window.addEventListener("solokit-theme-change", syncTheme);
    return () => window.removeEventListener("solokit-theme-change", syncTheme);
  }, []);

  function reset(): void {
    setToken("");
    ref.current?.reset();
  }

  function requireToken(): string | null {
    if (token) return token;
    showError("Complete the security check before continuing.");
    return null;
  }

  function handleError(): void {
    setToken("");
    showError(LOAD_ERROR);
  }

  const widget: ReactElement = (
    <div className="turnstile-group">
      <div aria-label="Security check" className="turnstile-widget" role="group">
        <Turnstile
          key={theme}
          onError={handleError}
          onExpire={() => {
            setToken("");
            showError("The security check expired. Complete it again to continue.");
          }}
          onSuccess={setToken}
          options={{ size: "normal", theme }}
          ref={ref}
          siteKey={TURNSTILE_SITE_KEY}
          scriptOptions={{ onError: handleError }}
        />
      </div>
    </div>
  );

  return { token, widget, reset, requireToken };
}
