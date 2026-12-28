import { useSyncExternalStore } from "react";

export type ProviderMethod = "github" | "otp" | "passkey";

export const LAST_PROVIDER_KEY = "solokit-last-sign-in-method";
const PENDING_GITHUB_KEY = "solokit-pending-github-sign-in";
export function readLastProvider(): ProviderMethod | null {
  try {
    const method = window.localStorage.getItem(LAST_PROVIDER_KEY);
    return method === "github" || method === "otp" || method === "passkey"
      ? method
      : null;
  } catch {
    return null;
  }
}

export function saveLastProvider(method: ProviderMethod | null): void {
  try {
    if (method) window.localStorage.setItem(LAST_PROVIDER_KEY, method);
    else window.localStorage.removeItem(LAST_PROVIDER_KEY);
  } catch {
    return;
  }
}

export function setPendingGithub(pending: boolean): void {
  try {
    if (pending) window.sessionStorage.setItem(PENDING_GITHUB_KEY, "github");
    else window.sessionStorage.removeItem(PENDING_GITHUB_KEY);
  } catch {
    return;
  }
}

export function consumePendingGithub(): boolean {
  try {
    const pending = window.sessionStorage.getItem(PENDING_GITHUB_KEY) === "github";
    window.sessionStorage.removeItem(PENDING_GITHUB_KEY);
    return pending;
  } catch {
    return false;
  }
}

export function rememberProvider(method: ProviderMethod | null): void {
  setPendingGithub(false);
  saveLastProvider(method);
}

function subscribeToStorage(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

// Keeps the "Last used" badge in step with sign-ins made in other tabs.
export function useLastProvider(): ProviderMethod | null {
  return useSyncExternalStore(subscribeToStorage, readLastProvider);
}
