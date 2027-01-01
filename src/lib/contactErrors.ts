export const SEND_ERROR = "We couldn’t send your message. Please try again or email support@getsolokit.dev.";
const INVALID_CODE_ERROR = "That code is invalid or expired. Check it or request a new one.";
const RATE_LIMIT_ERROR = "Too many requests. Please wait before trying again.";

export async function readSendError(context: unknown): Promise<{ message: string; invalidCode: boolean }> {
  const fallback = { message: SEND_ERROR, invalidCode: false };
  if (!(context instanceof Response)) return fallback;
  if (context.status === 429) return { message: RATE_LIMIT_ERROR, invalidCode: false };

  try {
    const body: { error?: unknown; code?: unknown } = await context.clone().json();
    const message = typeof body.error === "string" ? body.error : SEND_ERROR;
    return {
      message,
      invalidCode: context.status === 400 && (body.code === "invalid_verification_code" || message === INVALID_CODE_ERROR),
    };
  } catch (error) {
    console.error("Could not read the contact error response.", error);
    return fallback;
  }
}
