import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function respond(status: number, body: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function getDefaultApiKey(
  envName: "SUPABASE_PUBLISHABLE_KEYS" | "SUPABASE_SECRET_KEYS",
): string | null {
  const rawKeys = Deno.env.get(envName);
  if (!rawKeys) return null;
  try {
    const keys: unknown = JSON.parse(rawKeys);
    if (
      typeof keys === "object" &&
      keys !== null &&
      "default" in keys &&
      typeof keys.default === "string" &&
      keys.default.length > 0
    ) {
      return keys.default;
    }
  } catch (error) {
    console.error(`Could not parse Supabase ${envName} configuration.`, error);
  }
  return null;
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return respond(405, { error: "Method not allowed." });
  }

  const authorization = request.headers.get("Authorization");
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return respond(401, { error: "Sign in before deleting your account." });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = getDefaultApiKey("SUPABASE_PUBLISHABLE_KEYS");
  const secretKey = getDefaultApiKey("SUPABASE_SECRET_KEYS");
  if (!supabaseUrl || !publishableKey || !secretKey) {
    console.error("Account deletion is missing modern Supabase API key configuration.");
    return respond(500, { error: "Account deletion is not configured on the server." });
  }

  const authClient = createClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: userData, error: userError } = await authClient.auth.getUser(token);
  if (userError || !userData.user) {
    return respond(401, { error: "Your session is invalid. Sign in again and retry." });
  }

  const adminClient = createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: avatarFiles, error: listError } = await adminClient.storage
    .from("avatars")
    .list(userData.user.id, { limit: 1000 });
  if (listError) {
    console.error("Could not list account avatar files.", listError);
    return respond(500, { error: "Your profile photo could not be removed. No account data was deleted." });
  }

  const avatarPaths = avatarFiles
    .filter((file) => file.name && file.name !== ".emptyFolderPlaceholder")
    .map((file) => `${userData.user.id}/${file.name}`);
  if (avatarPaths.length) {
    const { error: removeError } = await adminClient.storage
      .from("avatars")
      .remove(avatarPaths);
    if (removeError) {
      console.error("Could not remove account avatar files.", removeError);
      return respond(500, { error: "Your profile photo could not be removed. No account data was deleted." });
    }
  }

  const { error: deleteError } = await adminClient.auth.admin.deleteUser(
    userData.user.id,
  );
  if (deleteError) {
    console.error("Could not delete the authenticated account.", deleteError);
    return respond(500, { error: "Your account could not be deleted. Try again later." });
  }

  return respond(200, { message: "Account and profile photo deleted." });
});
