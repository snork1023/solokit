import { createClient } from "https://esm.sh/@supabase/supabase-js@2.120.1";
import { randomInt } from "node:crypto";
import { createContactHandler } from "../_shared/contact-handler.ts";
import { contactVerificationEmail } from "../_shared/contact-verification-email.ts";
import type { ContactMessage } from "../_shared/contact.ts";
import { getDefaultApiKey } from "../_shared/security.ts";

function adminConfiguration() {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const secretKey = getDefaultApiKey("SUPABASE_SECRET_KEYS");
  if (!supabaseUrl || !secretKey) throw new Error("Contact verification is not configured.");
  const admin = createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return { admin, secretKey };
}

async function digest(value: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function messageValue(contact: ContactMessage): string {
  return JSON.stringify(["message", contact.name, contact.email, contact.message]);
}

async function sendEmail(options: { to: string; subject: string; text: string; html?: string; replyTo?: string }): Promise<void> {
  const resendKey = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("CONTACT_FROM_EMAIL");
  if (!resendKey || !from) throw new Error("Contact email is not configured.");
  const sent = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [options.to],
      ...(options.replyTo ? { reply_to: options.replyTo } : {}),
      subject: options.subject,
      text: options.text,
      ...(options.html ? { html: options.html } : {}),
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!sent.ok) throw new Error(`Contact email provider returned ${sent.status}.`);
}

// Public endpoint: deploy with --no-verify-jwt. Turnstile and rate limits protect it.
Deno.serve(createContactHandler({
  async consumeQuota(ip) {
    const { admin, secretKey } = adminConfiguration();
    const { data, error } = await admin.rpc("consume_contact_attempt", {
      client_key: await digest(ip, secretKey),
    });
    if (error || typeof data !== "boolean") {
      throw new Error("Contact rate limiting failed.", { cause: error });
    }
    return data;
  },
  async verifyCaptcha(token, ip) {
    const secret = Deno.env.get("TURNSTILE_SECRET_KEY");
    if (!secret) throw new Error("Contact security check is not configured.");
    const verification = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret, response: token, remoteip: ip }),
      signal: AbortSignal.timeout(8000),
    });
    if (!verification.ok) throw new Error("Contact security check is unavailable.");
    const result = await verification.json();
    return result.success === true;
  },
  async issueVerification(contact) {
    const { admin, secretKey } = adminConfiguration();
    const challengeId = crypto.randomUUID();
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const { data, error } = await admin.rpc("issue_contact_verification", {
      challenge_id: challengeId,
      target_email_key: await digest(JSON.stringify(["email", contact.email.toLowerCase()]), secretKey),
      target_code_hash: await digest(JSON.stringify(["code", challengeId, code]), secretKey),
      target_message_hash: await digest(messageValue(contact), secretKey),
    });
    if (error || typeof data !== "boolean") throw new Error("Contact verification could not be created.", { cause: error });
    if (!data) return null;
    await sendEmail({
      to: contact.email,
      ...contactVerificationEmail(code),
    });
    return challengeId;
  },
  async consumeVerification(challengeId, code, contact) {
    const { admin, secretKey } = adminConfiguration();
    const { data, error } = await admin.rpc("consume_contact_verification", {
      challenge_id: challengeId,
      candidate_code_hash: await digest(JSON.stringify(["code", challengeId, code]), secretKey),
      candidate_message_hash: await digest(messageValue(contact), secretKey),
    });
    if (error || typeof data !== "boolean") throw new Error("Contact verification could not be checked.", { cause: error });
    return data;
  },
  async sendMessage(contact) {
    await sendEmail({
      to: Deno.env.get("CONTACT_TO_EMAIL") ?? "support@getsolokit.dev",
      replyTo: contact.email,
      subject: `Contact form: ${contact.name}`,
      text: `Name: ${contact.name}\nEmail: ${contact.email}\n\n${contact.message}`,
    });
  },
}));
