import { createContext, useContext } from "react";
import type { User } from "@supabase/supabase-js";

export type MfaChallenge = { challengeId: string; factorId: string };

// Only what has to survive moving from one auth page to the next.
export type AuthFlow = {
  email: string;
  setEmail: (email: string) => void;
  recoveryVerified: boolean;
  setRecoveryVerified: (verified: boolean) => void;
  mfaChallenge: MfaChallenge | null;
  finishSignIn: (user: User) => Promise<void>;
};

export const AuthFlowContext = createContext<AuthFlow | null>(null);

export function useAuthFlow(): AuthFlow {
  const flow = useContext(AuthFlowContext);
  if (!flow) throw new Error("useAuthFlow must be used inside AuthLayout.");
  return flow;
}
