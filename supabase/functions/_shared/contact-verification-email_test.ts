import { contactVerificationEmail } from "./contact-verification-email.ts";

Deno.test("contact verification email includes the code and expiry in both formats", () => {
  const email = contactVerificationEmail("012345");
  for (const body of [email.text, email.html]) {
    if (!body.includes("012345") || !body.includes("10 minutes") || !body.includes("message") || !body.includes("most recent")) {
      throw new Error("Verification email is missing essential information.");
    }
  }
  if (!email.html.includes('class="code-panel"') || !email.html.includes("prefers-color-scheme: dark")) {
    throw new Error("Verification email is missing its responsive color styling.");
  }
  if (email.html.includes("Sign in")) throw new Error("Contact verification must not imply sign-in.");
});

Deno.test("rejects unsafe or invalid email template codes", () => {
  for (const code of ["12345", "1234567", "<1234>", "１２３４５６"]) {
    let rejected = false;
    try {
      contactVerificationEmail(code);
    } catch {
      rejected = true;
    }
    if (!rejected) throw new Error("Invalid verification code was accepted.");
  }
});
