export type ContactMessage = {
  name: string;
  email: string;
  message: string;
};

export function parseContactMessage(payload: unknown): ContactMessage | null {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return null;
  const fields = payload as Record<string, unknown>;
  const read = (key: string, maxLength: number): string | null => {
    const value = fields[key];
    return typeof value === "string" && value.length <= maxLength ? value.trim() : null;
  };

  const name = read("name", 30);
  const email = read("email", 254);
  const message = read("message", 2500)?.replace(/\r\n?/g, "\n");

  // Reject header control characters; messages remain plain text, not HTML.
  const headerControls = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/;
  const messageControls = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/;
  if (!name || headerControls.test(name)) return null;
  if (!email || headerControls.test(email) || !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email)) return null;
  if (!message || messageControls.test(message)) return null;

  return { name, email, message };
}
