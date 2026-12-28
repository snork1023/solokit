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
  // 1. Handle CORS preflight requests first.
  // Origin validation still applies to OPTIONS requests.
  if (request.method === "OPTIONS") {
    const originError = rejectDisallowedOrigin(request);
    if (originError) return originError;

    return new Response("ok", {
      status: 200,
      headers: getCorsHeaders(request),
    });
  }

  // Validate the origin for all other requests.
  const originError = rejectDisallowedOrigin(request);
  if (originError) return originError;

  if (request.method !== "POST") {
    return respond(request, 405, {
      error: "Method not allowed.",
    });
  }

  // 2. Require an authenticated user.
  const token = getBearerToken(request);

  if (!token) {
    return respond(request, 401, {
      error: "Sign in before completing account setup.",
    });
  }

  // 3. Load server-side Supabase configuration.
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = getDefaultApiKey("SUPABASE_PUBLISHABLE_KEYS");
  const secretKey = getDefaultApiKey("SUPABASE_SECRET_KEYS");

  if (!supabaseUrl || !publishableKey || !secretKey) {
    console.error("Account setup is missing Supabase API key configuration.");

    return respond(request, 500, {
      error: "Account setup is not configured on the server.",
    });
  }

  // 4. Parse and validate the request body.
  let payload: unknown;

  try {
    const body = await request.text();

    if (body.length > 1024) {
      return respond(request, 413, {
        error: "Request is too large.",
      });
    }

    payload = JSON.parse(body);
  } catch {
    return respond(request, 400, {
      error: "Accept the current terms before continuing.",
    });
  }

  if (
    typeof payload !== "object" ||
    payload === null ||
    Array.isArray(payload) ||
    !("acceptedTerms" in payload) ||
    payload.acceptedTerms !== true ||
    !("termsVersion" in payload) ||
    payload.termsVersion !== ACCEPTED_TERMS_VERSION
  ) {
    return respond(request, 400, {
      error: "Accept the current terms before continuing.",
    });
  }

  // 5. Verify the user's access token.
  const authClient = createClient(supabaseUrl, publishableKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  const { data: userData, error: userError } =
    await authClient.auth.getUser(token);

  if (userError || !userData.user) {
    return respond(request, 401, {
      error: "Your session is invalid. Sign in again.",
    });
  }

  // 6. Create the privileged server-side client.
  const adminClient = createClient(supabaseUrl, secretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  // 7. Complete account setup through the database RPC.
  const { data: status, error: setupError } = await adminClient.rpc(
    "complete_account_setup",
    {
      target_user_id: userData.user.id,
      accepted_terms_version: ACCEPTED_TERMS_VERSION,
    },
  );

  // 8. Handle database errors without exposing internal details.
  if (setupError) {
    console.error("Account setup RPC failed:", {
      code: setupError.code,
      message: setupError.message,
      details: setupError.details,
      hint: setupError.hint,
    });

    return respond(request, 500, {
      error: "We couldn't save your account setup. Try again.",
    });
  }

  if (status === "unavailable") {
    return respond(request, 500, {
      error: "We couldn't save your account setup. Try again.",
    });
  }

  if (status === "password_required") {
    return respond(request, 409, {
      error: "Create a password before continuing.",
    });
  }

  if (status === "invalid_terms") {
    return respond(request, 400, {
      error: "Accept the current terms before continuing.",
    });
  }

  if (status !== "completed" && status !== "already_complete") {
    console.error("Unexpected account setup RPC status:", status);

    return respond(request, 500, {
      error: "We couldn't confirm your account setup. Try again.",
    });
  }

  // 9. Successfully completed account setup.
  return respond(request, 200, {
    status: "completed",
  });
});
