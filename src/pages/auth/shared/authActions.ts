import type { AuthError } from "@supabase/supabase-js";
import { supabase } from "../../../lib/supabase";
import { showToast } from "../../../components/toast";
import { setPendingGithub } from "./authStorage";

export function showError(message: string): void {
  showToast({ title: "Error", message, variant: "error" });
}

export function showSuccess(message: string): void {
  showToast({ title: "Success", message, variant: "success" });
}

export function errorMessage(caughtError: unknown, fallback: string): string {
  return caughtError instanceof Error ? caughtError.message : fallback;
}

export function getPasswordError(password: string, minimumLength = 6): string | null {
  if (password.length < minimumLength) {
    return `Your password must be at least ${minimumLength} characters.`;
  }
  const hasUppercase = /[A-Z]/.test(password);
  const hasLowercase = /[a-z]/.test(password);
  if (!hasUppercase && !hasLowercase) {
    return "Your password must include uppercase and lowercase letters.";
  }
  if (!hasUppercase) return "Your password must include an uppercase letter.";
  if (!hasLowercase) return "Your password must include a lowercase letter.";
  if (!/\d/.test(password)) return "Your password must include a number.";
  return null;
}

export function isInvalidOtp(error: AuthError): boolean {
  return (
    error.code === "otp_expired" ||
    error.code === "otp_invalid" ||
    error.code === "invalid_token" ||
    (!error.code && (error.status === 400 || error.status === 403))
  );
}

function isMissingAccountOtpError(error: AuthError): boolean {
  const detail = `${error.code ?? ""} ${error.message}`;
  return /user_not_found|email_not_found|(?:user|account).*(?:not found|does not exist)|signups? (?:not allowed|disabled)|otp signup/i.test(detail);
}

// Used by both the first send and "Resend code". A missing account is not
// reported on login, so the page can't be used to check who has an account.
export async function sendLoginCode(email: string, captchaToken: string, isSignup: boolean): Promise<void> {
  const { error } = await supabase.auth.signInWithOtp({
    email: email.trim(),
    options: { captchaToken, shouldCreateUser: isSignup },
  });
  if (error && !(!isSignup && isMissingAccountOtpError(error))) throw error;
}

export async function sendRecoveryCode(email: string, captchaToken: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { captchaToken });
  if (error) throw error;
}

export async function signInWithGithub(isSignup: boolean): Promise<void> {
  setPendingGithub(true);
  try {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "github",
      options: {
        // Unchanged, so the Supabase redirect allow list still matches.
        redirectTo: `${window.location.origin}/auth${isSignup ? "?mode=signup" : ""}`,
      },
    });
    if (error) throw error;
  } catch (caughtError) {
    setPendingGithub(false);
    showError(errorMessage(caughtError, "We couldn't start provider sign-in. Try again."));
  }
}
