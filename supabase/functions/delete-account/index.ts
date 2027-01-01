import { createClient } from "https://esm.sh/@supabase/supabase-js@2.120.1";
import {
  getBearerToken,
  getCorsHeaders,
  getDefaultApiKey,
  getJwtAal,
  rejectDisallowedOrigin,
  respond,
} from "../_shared/security.ts";

Deno.serve(async (request: Request) => {
  const originError = rejectDisallowedOrigin(request);
  if (originError) return originError;
  if (request.method === "OPTIONS") return new Response("ok", { headers: getCorsHeaders(request) });
  if (request.method !== "POST") return respond(request, 405, { error: "Method not allowed." });

  const token = getBearerToken(request);
  if (!token) return respond(request, 401, { error: "Sign in before deleting your account." });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = getDefaultApiKey("SUPABASE_PUBLISHABLE_KEYS");
  const secretKey = getDefaultApiKey("SUPABASE_SECRET_KEYS");
  if (!supabaseUrl || !publishableKey || !secretKey) {
    console.error("Account deletion is missing modern Supabase API key configuration.");
    return respond(request, 500, { error: "Account deletion is not configured on the server." });
  }

  const authClient = createClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: userData, error: userError } = await authClient.auth.getUser(token);
  if (userError || !userData.user) {
    return respond(request, 401, { error: "Your session is invalid. Sign in again and retry." });
  }

  const adminClient = createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: factorData, error: factorError } = await adminClient.auth.admin.mfa.listFactors({
    userId: userData.user.id,
  });
  if (factorError) {
    console.error("Could not verify account MFA state.", factorError);
    return respond(request, 500, { error: "Account security could not be verified. Try again." });
  }
  const hasVerifiedMfa = factorData.factors.some((factor) => factor.status === "verified");
  if (hasVerifiedMfa && getJwtAal(token) !== "aal2") {
    return respond(request, 403, { error: "Verify your authenticator app before deleting your account." });
  }

  let payload: unknown;
  try {
    const body = await request.text();
    if (body.length > 16384) return respond(request, 413, { error: "Request is too large." });
    payload = JSON.parse(body);
  } catch {
    return respond(request, 400, { error: "Enter the 6-digit code from your email." });
  }
  if (
    typeof payload !== "object" || payload === null || Array.isArray(payload) ||
    !("code" in payload) || typeof payload.code !== "string" || !/^\d{6}$/.test(payload.code)
  ) {
    return respond(request, 400, { error: "Enter the 6-digit code from your email." });
  }

  if (!userData.user.email) {
    return respond(request, 409, { error: "Add an email address before deleting your account." });
  }
  // The address comes from the session, never from the request body.
  const { data: verified, error: codeError } = await authClient.auth.verifyOtp({
    email: userData.user.email,
    token: payload.code,
    type: "email",
  });
  if (codeError || verified.user?.id !== userData.user.id) {
    if (codeError?.status === 429) return respond(request, 429, { error: "Too many attempts. Try again later." });
    if (codeError && (codeError.status === 0 || (codeError.status ?? 0) >= 500 || codeError.name === "AuthRetryableFetchError")) {
      return respond(request, 503, { error: "Account verification is temporarily unavailable. Try again." });
    }
    return respond(request, 401, { error: "That code is incorrect or has expired.", code: "invalid_code" });
  }

  const avatarPaths: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data: avatarFiles, error: listError } = await adminClient.storage
      .from("avatars")
      .list(userData.user.id, { limit: 1000, offset });
    if (listError) {
      console.error("Could not list account avatar files.", listError);
      return respond(request, 500, { error: "Your profile photo could not be removed. No account data was deleted." });
    }
    avatarPaths.push(
      ...avatarFiles
        .filter((file) => file.name && file.name !== ".emptyFolderPlaceholder")
        .map((file) => `${userData.user.id}/${file.name}`),
    );
    if (avatarFiles.length < 1000) break;
  }

  for (let index = 0; index < avatarPaths.length; index += 1000) {
    const { error: removeError } = await adminClient.storage
      .from("avatars")
      .remove(avatarPaths.slice(index, index + 1000));
    if (removeError) {
      console.error("Could not remove account avatar files.", removeError);
      return respond(request, 500, { error: "Your profile photo could not be fully removed. No account data was deleted." });
    }
  }

  const { error: deleteError } = await adminClient.auth.admin.deleteUser(
    userData.user.id,
  );
  if (deleteError) {
    console.error("Could not delete the authenticated account.", deleteError);
    // Do not leave behind the session that verifying the code created.
    const { error: signOutError } = await authClient.auth.signOut({ scope: "local" });
    if (signOutError) console.error("Could not end the verification session.", signOutError);
    return respond(request, 500, { error: "Your account could not be deleted. Try again later." });
  }

  return respond(request, 200, { message: "Account and profile photo deleted." });
});
