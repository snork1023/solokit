import { createClient } from "https://esm.sh/@supabase/supabase-js@2.120.1";
import { getAgeFromDate } from "../_shared/age.ts";
import {
  getBearerToken,
  getCorsHeaders,
  getDefaultApiKey,
  getJwtAal,
  rejectDisallowedOrigin,
  respond,
} from "../_shared/security.ts";

const MAX_DISPLAY_NAME_LENGTH = 20;

Deno.serve(async (request: Request) => {
  // 1. Handle CORS preflight requests first.
  if (request.method === "OPTIONS") {
    const originError = rejectDisallowedOrigin(request);
    if (originError) return originError;

    return new Response("ok", {
      status: 200,
      headers: getCorsHeaders(request),
    });
  }

  // 2. Validate origin.
  const originError = rejectDisallowedOrigin(request);
  if (originError) return originError;

  if (request.method !== "POST") {
    return respond(request, 405, {
      error: "Method not allowed.",
    });
  }

  // 3. Require authentication.
  const token = getBearerToken(request);

  if (!token) {
    return respond(request, 401, {
      error: "Sign in before completing onboarding.",
    });
  }

  // 4. Load Supabase configuration.
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = getDefaultApiKey("SUPABASE_PUBLISHABLE_KEYS");
  const secretKey = getDefaultApiKey("SUPABASE_SECRET_KEYS");

  if (!supabaseUrl || !publishableKey || !secretKey) {
    console.error("Onboarding is missing Supabase API key configuration.");

    return respond(request, 500, {
      error: "Account setup is not configured on the server.",
    });
  }

  // 5. Verify authenticated user.
  const authClient = createClient(supabaseUrl, publishableKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  let userData;

  try {
    const { data, error: userError } =
      await authClient.auth.getUser(token);

    if (userError) {
      if (
        userError.name === "AuthRetryableFetchError" ||
        userError.status === 0 ||
        (userError.status ?? 0) >= 500
      ) {
        return respond(request, 503, {
          error: "Account verification is temporarily unavailable. Try again.",
        });
      }

      return respond(request, 401, {
        error: "Your session is invalid. Sign in again.",
      });
    }

    if (!data.user) {
      return respond(request, 401, {
        error: "Your session is invalid. Sign in again.",
      });
    }

    userData = data.user;
  } catch {
    return respond(request, 503, {
      error: "Account verification is temporarily unavailable. Try again.",
    });
  }

  // 6. Create privileged server-side client.
  const adminClient = createClient(supabaseUrl, secretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  // 7. Enforce onboarding rate limit.
  const { data: allowed, error: quotaError } =
    await adminClient.rpc("consume_onboarding_attempt", {
      target_user_id: userData.id,
    });

  if (quotaError) {
    console.error("Could not check the onboarding rate limit.", {
      code: quotaError.code,
      message: quotaError.message,
      details: quotaError.details,
      hint: quotaError.hint,
    });

    return respond(request, 500, {
      error: "Account setup is temporarily unavailable. Try again.",
    });
  }

  if (!allowed) {
    return respond(request, 429, {
      error: "Too many attempts. Wait a minute and try again.",
    });
  }

  // 8. Check profile setup status.
  const { data: profile, error: profileError } = await adminClient
    .from("profiles")
    .select("account_setup_completed, onboarding_completed")
    .eq("id", userData.id)
    .maybeSingle();

  if (profileError) {
    console.error("Could not load onboarding profile:", {
      code: profileError.code,
      message: profileError.message,
    });

    return respond(request, 500, {
      error: "We couldn't load your profile. Try again.",
    });
  }

  if (!profile || profile.onboarding_completed) {
    return respond(request, 409, {
      error: "Account setup is unavailable or already complete.",
    });
  }

  if (!profile.account_setup_completed) {
    return respond(request, 409, {
      error: "Finish account security setup before completing your profile.",
    });
  }

  // 9. Parse and validate request body.
  let payload: unknown;

  try {
    const body = await request.text();

    if (body.length > 2048) {
      return respond(request, 413, {
        error: "Request is too large.",
      });
    }

    payload = JSON.parse(body);
  } catch {
    return respond(request, 400, {
      error: "Enter a valid name and date of birth.",
    });
  }

  if (
    typeof payload !== "object" ||
    payload === null ||
    Array.isArray(payload) ||
    !("displayName" in payload) ||
    !("birthDate" in payload)
  ) {
    return respond(request, 400, {
      error: "Enter a valid name and date of birth.",
    });
  }

  // 10. Validate display name.
  const { displayName, birthDate } = payload as {
    displayName: unknown;
    birthDate: unknown;
  };

  const name =
    typeof displayName === "string"
      ? displayName.trim()
      : "";

  if (!name || name.length > MAX_DISPLAY_NAME_LENGTH) {
    return respond(request, 400, {
      error: `Enter a display name between 1 and ${MAX_DISPLAY_NAME_LENGTH} characters.`,
    });
  }

  // 11. Validate date of birth and calculate age.
  const age =
    typeof birthDate === "string"
      ? getAgeFromDate(birthDate)
      : null;

  if (age === null) {
    return respond(request, 400, {
      error: "Enter a valid date of birth.",
    });
  }

  // 12. Record eligibility and onboarding decision.
  const { data: decision, error: decisionError } =
    await adminClient.rpc("record_onboarding_decision", {
      target_user_id: userData.id,
      eligible: age >= 13,
      target_display_name: name,
    });

  if (decisionError) {
    console.error("Onboarding decision RPC failed:", {
      code: decisionError.code,
      message: decisionError.message,
      details: decisionError.details,
      hint: decisionError.hint,
    });

    return respond(request, 500, {
      error: "We couldn't finish account setup. Try again.",
    });
  }

  if (decision === "unavailable") {
    return respond(request, 500, {
      error: "We couldn't finish account setup. Try again.",
    });
  }

  if (decision === "setup_required") {
    return respond(request, 409, {
      error: "Finish account security setup before completing your profile.",
    });
  }

  if (decision === "already_complete") {
    return respond(request, 409, {
      error: "Account setup is unavailable or already complete.",
    });
  }

  // 13. Handle underage account deletion.
  if (decision === "underage") {
    try {
      const { data: factors, error: factorError } = await adminClient.auth.admin.mfa.listFactors({
        userId: userData.id,
      });
      if (factorError) {
        console.error("Could not verify account MFA state.", factorError);
        return respond(request, 502, {
          error: "Account security could not be verified. Try again.",
        });
      }
      if (factors.factors.some((factor) => factor.status === "verified") && getJwtAal(token) !== "aal2") {
        return respond(request, 403, {
          error: "Verify your authenticator app before account removal.",
        });
      }
      const { error: deleteError } = await adminClient.auth.admin.deleteUser(userData.id);
      if (deleteError) {
        console.error("Underage account deletion failed.", deleteError);
        return respond(request, 502, {
          error: "You must be 13 or older. Account removal could not be completed; some data may already be removed. Try again or contact support.",
        });
      }

      return respond(request, 200, {
        status: "underage_deleted",
      });
    } catch (error) {
      console.error(
        "Underage account deletion could not be confirmed.",
        error,
      );

      return respond(request, 502, {
        error: "You must be 13 or older. Account removal could not be confirmed. Try again or contact support.",
      });
    }
  }

  // 14. Successful onboarding.
  if (decision === "completed") {
    return respond(request, 200, {
      status: "completed",
    });
  }

  console.error("Unexpected onboarding decision:", decision);

  return respond(request, 500, {
    error: "Account setup could not be confirmed. Try again.",
  });
});
