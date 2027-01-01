import { isIP } from "node:net";
import { parseContactMessage, type ContactMessage } from "./contact.ts";
import { getCorsHeaders, rejectDisallowedOrigin, respond } from "./security.ts";

const MAX_BODY_BYTES = 32768;
const FALLBACK = "Email support@getsolokit.dev instead.";

type ContactDependencies = {
  consumeQuota: (ip: string) => Promise<boolean>;
  verifyCaptcha: (token: string, ip: string) => Promise<boolean>;
  issueVerification: (contact: ContactMessage) => Promise<string | null>;
  consumeVerification: (challengeId: string, code: string, contact: ContactMessage) => Promise<boolean>;
  sendMessage: (contact: ContactMessage) => Promise<void>;
};

async function readBody(request: Request): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > MAX_BODY_BYTES) {
      void reader.cancel().catch((error) => console.error("Could not cancel an oversized contact request.", error));
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

export function createContactHandler(deps: ContactDependencies) {
  return async (request: Request): Promise<Response> => {
    const originError = rejectDisallowedOrigin(request);
    if (originError) return originError;
    if (request.method === "OPTIONS") return new Response("ok", { headers: getCorsHeaders(request) });
    if (request.method !== "POST") return respond(request, 405, { error: "Method not allowed." });

    // Supabase's Cloudflare gateway must overwrite this header; never trust X-Forwarded-For.
    const rawIp = request.headers.get("cf-connecting-ip")?.trim() ?? "";
    const ipVersion = rawIp.includes("%") ? 0 : isIP(rawIp);
    if (!ipVersion) {
      return respond(request, 503, { error: `Your connection could not be verified. ${FALLBACK}` });
    }
    let ip = ipVersion === 6 ? new URL(`http://[${rawIp}]`).hostname.slice(1, -1) : rawIp;
    const mapped = ip.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (mapped) {
      const high = parseInt(mapped[1], 16);
      const low = parseInt(mapped[2], 16);
      ip = `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
    }

    const contentLength = request.headers.get("content-length");
    if (contentLength && /^\d+$/.test(contentLength) && Number(contentLength) > MAX_BODY_BYTES) {
      return respond(request, 413, { error: "Your message is too long." });
    }

    try {
      if (!await deps.consumeQuota(ip)) {
        return respond(request, 429, { error: `Too many messages right now. Try again later. ${FALLBACK}` });
      }
    } catch (error) {
      console.error("Could not check the contact rate limit.", error);
      return respond(request, 503, { error: `Your message could not be sent. ${FALLBACK}` });
    }

    let payload: unknown;
    try {
      const body = await readBody(request);
      if (body === null) return respond(request, 413, { error: "Your message is too long." });
      payload = JSON.parse(body);
    } catch {
      return respond(request, 400, { error: "Your message could not be read. Try again." });
    }
    const contact = parseContactMessage(payload);
    if (!contact) {
      return respond(request, 400, { error: "Check your name, email, and message. Remove any unusual control characters and try again." });
    }

    if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
      return respond(request, 400, { error: "Your request could not be read." });
    }
    const fields = payload as Record<string, unknown>;
    if (fields.action === "request_code") {
      if (typeof fields.captchaToken !== "string" || !fields.captchaToken.trim() || fields.captchaToken.length > 8192) {
        return respond(request, 400, { error: "Complete the security check and try again." });
      }
      try {
        if (!await deps.verifyCaptcha(fields.captchaToken, ip)) {
          return respond(request, 400, { error: "The security check failed. Complete it again." });
        }
        const challengeId = await deps.issueVerification(contact);
        if (!challengeId) {
          return respond(request, 429, { error: `Please wait before requesting another code. ${FALLBACK}` });
        }
        return respond(request, 200, { challengeId });
      } catch (error) {
        console.error("The contact verification request failed.", error);
        return respond(request, 502, { error: `We couldn't send a verification code. ${FALLBACK}` });
      }
    }

    if (fields.action === "verify_and_send") {
      if (
        typeof fields.challengeId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(fields.challengeId) ||
        typeof fields.code !== "string" || !/^\d{6}$/.test(fields.code)
      ) {
        return respond(request, 400, { error: "Enter the six-digit code from your email." });
      }
      try {
        if (!await deps.consumeVerification(fields.challengeId, fields.code, contact)) {
          return respond(request, 400, { code: "invalid_verification_code", error: "That code is invalid or expired. Check it or request a new one." });
        }
        await deps.sendMessage(contact);
        return respond(request, 200, { message: "Message sent." });
      } catch (error) {
        console.error("The contact form request failed.", error);
        return respond(request, 502, { error: `Your message could not be sent. Request a new code or ${FALLBACK}` });
      }
    }

    return respond(request, 400, { error: "Your request could not be read." });
  };
}
