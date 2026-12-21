import { createClient } from "https://esm.sh/@supabase/supabase-js@2.120.1";
import {
  getBearerToken,
  getCorsHeaders,
  getDefaultApiKey,
  rejectDisallowedOrigin,
  respond,
} from "../_shared/security.ts";

const ACCEPTED_TERMS_VERSION = "2026-12-21";

Deno.serve(async (request: Request) => {
  const originError = rejectDisallowedOrigin(request);
  if (originError) return originError;
  if (request.method === "OPTIONS") return new Response("ok", { headers: getCorsHeaders(request) });
  if (request.method !== "POST") return respond(request, 405, { error: "Method not allowed." });

  const token = getBearerToken(request);
  if (!token) return respond(request, 401, { error: "Sign in before completing account setup." });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = getDefaultApiKey("SUPABASE_PUBLISHABLE_KEYS");
  const secretKey = getDefaultApiKey("SUPABASE_SECRET_KEYS");
  if (!supabaseUrl || !publishableKey || !secretKey) {
    console.error("Account setup is missing Supabase API key configuration.");
    return respond(request, 500, { error: "Account setup is not configured on the server." });
  }

  let payload: unknown;
  try {
    const body = await request.text();
    if (body.length > 1024) return respond(request, 413, { error: "Request is too large." });
    payload = JSON.parse(body);
  } catch {
    return respond(request, 400, { error: "Accept the current terms before continuing." });
  }
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("acceptedTerms" in payload) ||
    payload.acceptedTerms !== true ||
    !("termsVersion" in payload) ||
    payload.termsVersion !== ACCEPTED_TERMS_VERSION
  ) {
    return respond(request, 400, { error: "Accept the current terms before continuing." });
  }

  const authClient = createClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: userData, error: userError } = await authClient.auth.getUser(token);
  if (userError || !userData.user) {
    return respond(request, 401, { error: "Your session is invalid. Sign in again." });
  }

  const adminClient = createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: status, error: setupError } = await adminClient.rpc("complete_account_setup", {
    target_user_id: userData.user.id,
    accepted_terms_version: ACCEPTED_TERMS_VERSION,
  });
  if (setupError || status === "unavailable") {
    console.error("Could not complete account setup.", setupError);
    return respond(request, 500, { error: "We couldn't save your account setup. Try again." });
  }
  if (status === "password_required") {
    return respond(request, 409, { error: "Create a password before continuing." });
  }
  if (status === "invalid_terms") {
    return respond(request, 400, { error: "Accept the current terms before continuing." });
  }
  if (status !== "completed" && status !== "already_complete") {
    return respond(request, 500, { error: "We couldn't confirm your account setup. Try again." });
  }
  return respond(request, 200, { status: "completed" });
});
