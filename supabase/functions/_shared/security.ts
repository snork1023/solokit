const DEFAULT_ALLOWED_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "https://solo.dev",
  "https://www.solo.dev",
  "https://getsolokit.dev",
  "https://www.getsolokit.dev",
];

export function getDefaultApiKey(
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
  } catch {
    return null;
  }
  return null;
}

export function getBearerToken(request: Request): string | null {
  return request.headers.get("Authorization")?.match(/^Bearer\s+(.+)$/i)?.[1] ?? null;
}

export function getJwtAal(token: string): "aal1" | "aal2" {
  try {
    const encodedPayload = token.split(".")[1];
    if (!encodedPayload) return "aal1";
    const normalized = encodedPayload.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    const payload = JSON.parse(atob(padded));
    return payload?.aal === "aal2" ? "aal2" : "aal1";
  } catch {
    return "aal1";
  }
}

function getAllowedOrigins(): Set<string> {
  const configured = Deno.env
    .get("APP_ALLOWED_ORIGINS")
    ?.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  return new Set(configured?.length ? configured : DEFAULT_ALLOWED_ORIGINS);
}

export function getCorsHeaders(request: Request): HeadersInit {
  const origin = request.headers.get("Origin");
  return {
    ...(origin && getAllowedOrigins().has(origin)
      ? { "Access-Control-Allow-Origin": origin }
      : {}),
    "Access-Control-Allow-Headers":
      "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

export function rejectDisallowedOrigin(request: Request): Response | null {
  const origin = request.headers.get("Origin");
  if (!origin || getAllowedOrigins().has(origin)) return null;
  return new Response(JSON.stringify({ error: "Origin is not allowed." }), {
    status: 403,
    headers: {
      ...getCorsHeaders(request),
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

export function respond(
  request: Request,
  status: number,
  body: Record<string, unknown>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...getCorsHeaders(request),
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}
