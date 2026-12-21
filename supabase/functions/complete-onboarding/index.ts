import { createClient } from "https://esm.sh/@supabase/supabase-js@2.120.1";
import { getAgeFromDate } from "../_shared/age.ts";
import {
  getBearerToken,
  getCorsHeaders,
  getDefaultApiKey,
  rejectDisallowedOrigin,
  respond,
} from "../_shared/security.ts";

const MAX_DISPLAY_NAME_LENGTH = 20;

Deno.serve(async (request: Request) => {
  const originError = rejectDisallowedOrigin(request);
  if (originError) return originError;
  if (request.method === "OPTIONS") return new Response("ok", { headers: getCorsHeaders(request) });
  if (request.method !== "POST") return respond(request, 405, { error: "Method not allowed." });

  const token = getBearerToken(request);
  if (!token) return respond(request, 401, { error: "Sign in before completing onboarding." });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = getDefaultApiKey("SUPABASE_PUBLISHABLE_KEYS");
  const secretKey = getDefaultApiKey("SUPABASE_SECRET_KEYS");
  if (!supabaseUrl || !publishableKey || !secretKey) {
    console.error("Onboarding is missing Supabase API key configuration.");
    return respond(request, 500, { error: "Account setup is not configured on the server." });
  }

  const authClient = createClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  let userData;
  try {
    const { data, error: userError } = await authClient.auth.getUser(token);
    if (userError) {
      if (userError.name === "AuthRetryableFetchError" || userError.status === 0 || (userError.status ?? 0) >= 500) {
        return respond(request, 503, { error: "Account verification is temporarily unavailable. Try again." });
      }
      return respond(request, 401, { error: "Your session is invalid. Sign in again." });
    }
    if (!data.user) return respond(request, 401, { error: "Your session is invalid. Sign in again." });
    userData = data.user;
  } catch {
    return respond(request, 503, { error: "Account verification is temporarily unavailable. Try again." });
  }

  const adminClient = createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: allowed, error: quotaError } = await adminClient.rpc("consume_onboarding_attempt", {
    target_user_id: userData.id,
  });
  if (quotaError) {
    console.error("Could not check the onboarding rate limit.", quotaError);
    return respond(request, 500, { error: "Account setup is temporarily unavailable. Try again." });
  }
  if (!allowed) return respond(request, 429, { error: "Too many attempts. Wait a minute and try again." });

  const { data: profile, error: profileError } = await adminClient
    .from("profiles")
    .select("account_setup_completed, onboarding_completed")
    .eq("id", userData.id)
    .maybeSingle();
  if (profileError) return respond(request, 500, { error: "We couldn't load your profile. Try again." });
  if (!profile || profile.onboarding_completed) return respond(request, 409, { error: "Account setup is unavailable or already complete." });
  if (!profile.account_setup_completed) return respond(request, 409, { error: "Finish account security setup before completing your profile." });

  let payload: unknown;
  try {
    const body = await request.text();
    if (body.length > 2048) return respond(request, 413, { error: "Request is too large." });
    payload = JSON.parse(body);
  } catch {
    return respond(request, 400, { error: "Enter a valid name and date of birth." });
  }
  if (typeof payload !== "object" || payload === null || !("displayName" in payload) || !("birthDate" in payload)) {
    return respond(request, 400, { error: "Enter a valid name and date of birth." });
  }

  const { displayName, birthDate } = payload as { displayName: unknown; birthDate: unknown };
  const name = typeof displayName === "string" ? displayName.trim() : "";
  if (!name || name.length > MAX_DISPLAY_NAME_LENGTH) {
    return respond(request, 400, { error: `Enter a display name between 1 and ${MAX_DISPLAY_NAME_LENGTH} characters.` });
  }
  const age = typeof birthDate === "string" ? getAgeFromDate(birthDate) : null;
  if (age === null) return respond(request, 400, { error: "Enter a valid date of birth." });

  const { data: decision, error: decisionError } = await adminClient.rpc("record_onboarding_decision", {
    target_user_id: userData.id,
    eligible: age >= 13,
    target_display_name: name,
  });
  if (decisionError || decision === "unavailable") {
    return respond(request, 500, { error: "We couldn't finish account setup. Try again." });
  }
  if (decision === "setup_required") {
    return respond(request, 409, { error: "Finish account security setup before completing your profile." });
  }
  if (decision === "already_complete") {
    return respond(request, 409, { error: "Account setup is unavailable or already complete." });
  }

  if (decision === "underage") {
    try {
      const deletion = await fetch(`${supabaseUrl}/functions/v1/delete-account`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, apikey: publishableKey },
        signal: AbortSignal.timeout(15000),
      });
      if (!deletion.ok) {
        console.error("Underage account deletion failed with status", deletion.status);
        return respond(request, 502, { error: "You must be 13 or older. Account removal could not be completed; some data may already be removed. Try again or contact support." });
      }
      return respond(request, 200, { status: "underage_deleted" });
    } catch (error) {
      console.error("Underage account deletion could not be confirmed.", error);
      return respond(request, 502, { error: "You must be 13 or older. Account removal could not be confirmed. Try again or contact support." });
    }
  }
  if (decision === "completed") return respond(request, 200, { status: "completed" });
  return respond(request, 500, { error: "Account setup could not be confirmed. Try again." });
});