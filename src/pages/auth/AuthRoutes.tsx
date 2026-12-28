import type { ReactElement, ReactNode } from "react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import AccountDocsAnimation from "../../components/AuthAnimation";
import AuthLayout from "./AuthLayout";
import { Login, Signup } from "./Login";
import { Onboarding } from "./Onboarding";
import { LoginCode, Mfa, VerifyCode } from "./Otp";
import { AUTH_PATHS } from "./paths";
import { ResetCode, ResetDone, ResetEmail, ResetNewPassword } from "./ResetPassword";

// Maps the old ?mode= URLs (and anything unknown) to a real path. The other
// query params and the hash are kept because Supabase returns OAuth data there.
function getLegacyAuthRedirect(search: string, hash: string): string {
  const params = new URLSearchParams(search);
  const mode = params.get("mode");
  params.delete("mode");
  const pathname =
    mode === "signup"
      ? AUTH_PATHS.signup
      : mode === "onboarding"
        ? AUTH_PATHS.onboarding
        : AUTH_PATHS.login;
  const query = params.toString();
  return `${pathname}${query ? `?${query}` : ""}${hash}`;
}

function AccountShell({ children }: { children: ReactNode }): ReactElement {
  return (
    <main className="account-shell">
      <div className="account-auth-pane">
        <div className="account-auth-inner">
          <Link aria-label="SoloKit home" className="account-brand" to="/">
            <img alt="" aria-hidden="true" src="/logo.svg" />
          </Link>
          {children}
        </div>
      </div>
      <AccountDocsAnimation />
    </main>
  );
}

function LegacyRedirect(): ReactElement {
  const location = useLocation();
  return <Navigate replace to={getLegacyAuthRedirect(location.search, location.hash)} />;
}

export default function AuthRoutes(): ReactElement {
  const location = useLocation();
  const reduceMotion = useReducedMotion();
  const isOnboarding = location.pathname.startsWith(AUTH_PATHS.onboarding);
  const isSignup = location.pathname.startsWith(AUTH_PATHS.signup);

  return (
    <AccountShell>
      <AnimatePresence initial={false} mode="wait">
        <motion.div
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          initial={{ opacity: 0 }}
          key={isOnboarding ? "onboarding" : isSignup ? "signup" : "login"}
          transition={{ duration: reduceMotion ? 0 : 0.12 }}
        >
          {/* "location" keeps the fading-out screen on its own route */}
          <Routes location={location}>
            <Route path="onboarding" element={<Onboarding />} />
            <Route path="onboarding/security" element={<Onboarding />} />
            <Route path="onboarding/profile" element={<Onboarding />} />
            <Route element={<AuthLayout isSignup={isSignup} />}>
              <Route path="login" element={<Login />} />
              <Route path="login/password" element={<Login passwordStep />} />
              <Route path="login/code" element={<LoginCode />} />
              <Route path="login/verify" element={<VerifyCode />} />
              <Route path="signup" element={<Signup />} />
              <Route path="signup/verify" element={<VerifyCode isSignup />} />
              <Route path="reset" element={<ResetEmail />} />
              <Route path="reset/verify" element={<ResetCode />} />
              <Route path="reset/password" element={<ResetNewPassword />} />
              <Route path="reset/done" element={<ResetDone />} />
              <Route path="mfa" element={<Mfa />} />
            </Route>
            <Route path="*" element={<LegacyRedirect />} />
          </Routes>
        </motion.div>
      </AnimatePresence>
    </AccountShell>
  );
}
