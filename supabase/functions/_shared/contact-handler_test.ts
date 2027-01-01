import { createContactHandler } from "./contact-handler.ts";

const details = { name: "Sam", email: "sam@example.com", message: "Hello" };
const id = "40dcc171-b6c5-4941-b420-33f84a957d80";
function request(payload: unknown, headers: Record<string, string> = {}): Request {
  return new Request("https://example.test/contact", {
    method: "POST",
    headers: { "cf-connecting-ip": "203.0.113.1", ...headers },
    body: typeof payload === "string" ? payload : JSON.stringify(payload),
  });
}

Deno.test("checks quota before parsing or calling external services", async () => {
  const calls: string[] = [];
  const handler = createContactHandler({
    consumeQuota: (ip) => { calls.push(ip); return Promise.resolve(false); },
    verifyCaptcha: () => { calls.push("captcha"); return Promise.resolve(true); },
    issueVerification: () => { calls.push("issue"); return Promise.resolve(id); },
    consumeVerification: () => { calls.push("verify"); return Promise.resolve(true); },
    sendMessage: () => { calls.push("send"); return Promise.resolve(); },
  });
  const response = await handler(request("invalid", { "x-forwarded-for": "198.51.100.1" }));
  if (response.status !== 429 || calls.join(",") !== "203.0.113.1") throw new Error("Quota bypassed");
});

Deno.test("requires a captcha before issuing a code and a code before sending", async () => {
  let captcha = false;
  let verification = false;
  let issued = 0;
  let sent = 0;
  const handler = createContactHandler({
    consumeQuota: () => Promise.resolve(true),
    verifyCaptcha: () => Promise.resolve(captcha),
    issueVerification: () => { issued++; return Promise.resolve(id); },
    consumeVerification: (_id, code, contact) => Promise.resolve(verification && code === "123456" && contact.message === "Hello"),
    sendMessage: () => { sent++; return Promise.resolve(); },
  });
  const start = () => request({ ...details, action: "request_code", captchaToken: "token" });
  const finish = (code: string) => request({ ...details, action: "verify_and_send", challengeId: id, code });
  if ((await handler(start())).status !== 400 || issued !== 0) throw new Error("Captcha bypassed");
  captcha = true;
  const response = await handler(start());
  if (response.status !== 200 || (await response.json()).challengeId !== id) throw new Error("Code not issued");
  const invalid = await handler(finish("000000"));
  if (invalid.status !== 400 || (await invalid.json()).code !== "invalid_verification_code" || sent !== 0) {
    throw new Error("Invalid code was accepted or not identified.");
  }
  verification = true;
  if ((await handler(finish("123456"))).status !== 200 || Number(sent) !== 1) throw new Error("Verified request failed");
});

Deno.test("rejects malformed, oversized, missing IP, and failed quota requests", async () => {
  let calls = 0;
  const handler = createContactHandler({
    consumeQuota: () => { calls++; return Promise.resolve(true); },
    verifyCaptcha: () => { throw new Error("unexpected captcha"); },
    issueVerification: () => { throw new Error("unexpected issue"); },
    consumeVerification: () => { throw new Error("unexpected verification"); },
    sendMessage: () => { throw new Error("unexpected email"); },
  });
  const missingIp = await handler(request(details, { "cf-connecting-ip": "", "x-forwarded-for": "198.51.100.1" }));
  if (missingIp.status !== 503 || calls !== 0) throw new Error("Missing IP accepted");
  const malformed = await handler(request("{"));
  const oversized = await handler(request("x".repeat(32769)));
  const badCode = await handler(request({ ...details, action: "verify_and_send", challengeId: id, code: "x" }));
  if (malformed.status !== 400 || oversized.status !== 413 || badCode.status !== 400) throw new Error("Invalid input accepted");
});

Deno.test("rejects disallowed origins and unavailable rate limits", async () => {
  let captchaCalled = false;
  const handler = createContactHandler({
    consumeQuota: () => Promise.reject(new Error("quota unavailable")),
    verifyCaptcha: () => { captchaCalled = true; return Promise.resolve(true); },
    issueVerification: () => Promise.resolve(id),
    consumeVerification: () => Promise.resolve(true),
    sendMessage: () => Promise.resolve(),
  });
  if ((await handler(request(details, { origin: "https://example.invalid" }))).status !== 403) throw new Error("Origin accepted");
  if ((await handler(request(details))).status !== 503 || captchaCalled) throw new Error("Quota did not fail closed");
});

Deno.test("does not report success when code delivery or message delivery fails", async () => {
  const handler = createContactHandler({
    consumeQuota: () => Promise.resolve(true),
    verifyCaptcha: () => Promise.resolve(true),
    issueVerification: () => Promise.reject(new Error("delivery unavailable")),
    consumeVerification: () => Promise.resolve(true),
    sendMessage: () => Promise.reject(new Error("delivery unavailable")),
  });
  const issue = await handler(request({ ...details, action: "request_code", captchaToken: "token" }));
  const send = await handler(request({ ...details, action: "verify_and_send", challengeId: id, code: "123456" }));
  if (issue.status !== 502 || send.status !== 502) throw new Error("Failed delivery reported success");
});
