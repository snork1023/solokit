import { useEffect, useState, type ReactElement } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import type { User } from "@supabase/supabase-js";
import PrimaryCTA from "../../components/PrimaryCTA";
import { supabase } from "../../lib/supabase";
import type { Profile } from "../../types/database";
import { AUTH_PATHS } from "./paths";
import { loadOrCreateProfile } from "./shared/profile";
import { StatusMessage } from "./shared/StatusMessage";

export type Account = {
  user: User;
  profile: Profile;
  setUser: (user: User) => void;
  setProfile: (profile: Profile) => void;
};

// Renders its children only for a signed-in, onboarded user.
export default function RequireAuth({
  fallback,
  children,
}: {
  fallback: ReactElement;
  children: (account: Account) => ReactElement;
}): ReactElement {
  const location = useLocation();
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadUser(): Promise<void> {
      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession();
      if (!active) return;
      if (sessionError) {
        setAuthError(sessionError.message);
        setLoading(false);
        return;
      }
      if (!sessionData.session) {
        navigate(
          `${AUTH_PATHS.login}?redirectTo=${encodeURIComponent(location.pathname)}`,
          { replace: true },
        );
        return;
      }

      const { data, error: userError } = await supabase.auth.getUser();
      if (!active) return;
      if (userError) {
        setAuthError(userError.message);
      } else if (data.user) {
        try {
          const accountProfile = await loadOrCreateProfile(data.user);
          if (!active) return;
          if (!accountProfile.onboarding_completed) {
            navigate(AUTH_PATHS.onboarding, { replace: true });
            return;
          }
          setProfile(accountProfile);
        } catch (caughtError) {
          setAuthError(
            caughtError instanceof Error
              ? caughtError.message
              : "Could not load your profile.",
          );
        }
        setUser(data.user);
      }
      setLoading(false);
    }
    void loadUser();
    return () => {
      active = false;
    };
  }, [location.pathname, navigate]);

  if (loading) return fallback;
  if (authError) {
    return (
      <main className="settings-loading page-width">
        <p className="eyebrow">Could not load your account</p>
        <StatusMessage error={authError} />
        <PrimaryCTA arrow={false} onClick={() => window.location.reload()}>
          Try again
        </PrimaryCTA>
      </main>
    );
  }
  if (!user || !profile) return <Navigate replace to={AUTH_PATHS.login} />;

  return children({ user, profile, setUser, setProfile });
}
