import { parseContactMessage } from "./contact.ts";

const valid = {
  name: " Sam ",
  email: "sam@example.com",
  message: "Hello",
  captchaToken: "token",
};

Deno.test("accepts a message without a phone number and trims it", () => {
  if (parseContactMessage(valid)?.name !== "Sam") throw new Error("Expected a trimmed message.");
});

Deno.test("accepts text at the field limits and normalizes line endings", () => {
  const email = `${"a".repeat(242)}@example.com`;
  const result = parseContactMessage({ ...valid, name: "a".repeat(30), email, message: "x".repeat(2500) });
  if (!result || email.length !== 254) throw new Error("Expected values at the limits to be accepted.");
  if (parseContactMessage({ ...valid, message: "First\r\nSecond\rThird" })?.message !== "First\nSecond\nThird") {
    throw new Error("Expected line endings to be normalized.");
  }
});

Deno.test("rejects unsafe or incomplete messages", () => {
  const invalid = [
    null,
    { ...valid, name: "Sam\r\nBcc: victim@example.com" },
    { ...valid, name: "Sam\u0000" },
    { ...valid, name: "a".repeat(31) },
    { ...valid, email: "a@example.com,b@example.com" },
    { ...valid, email: "a\u0000@example.com" },
    { ...valid, email: `${"a".repeat(243)}@example.com` },
    { ...valid, message: "   " },
    { ...valid, message: "Hello\u0000world" },
    { ...valid, message: "a".repeat(2501) },
  ];
  for (const payload of invalid) {
    if (parseContactMessage(payload)) throw new Error(`Accepted ${JSON.stringify(payload).slice(0, 100)}`);
  }
});
