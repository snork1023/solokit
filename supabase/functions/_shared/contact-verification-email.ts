export function contactVerificationEmail(code: string): { subject: string; text: string; html: string } {
  if (!/^[0-9]{6}$/.test(code)) throw new Error("Invalid contact verification code.");

  return {
    subject: "Your SoloKit contact verification code",
    text: `Use this code to send your message to SoloKit: ${code}\n\nIt expires in 10 minutes. Don't share it with anyone. If you request another code, use the most recent one.\n\nIf you didn't request this code, you can ignore this email.`,
    html: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>Your contact verification code</title>
<style>
  body { margin: 0; padding: 0; width: 100% !important; -webkit-text-size-adjust: 100%; }
  @media only screen and (max-width: 520px) { .code { font-size: 24px !important; letter-spacing: 0.14em !important; } }
  @media (prefers-color-scheme: dark) {
    body, .bg { background-color: #18181b !important; }
    .code-panel { background-color: #27272a !important; border-color: #3f3f46 !important; }
    .fg { color: #f4f4f5 !important; }
    .muted { color: #a1a1aa !important; }
  }
  [data-ogsb] .bg { background-color: #18181b !important; }
  [data-ogsb] .code-panel { background-color: #27272a !important; border-color: #3f3f46 !important; }
  [data-ogsc] .fg { color: #f4f4f5 !important; }
  [data-ogsc] .muted { color: #a1a1aa !important; }
</style>
</head>
<body class="bg" style="margin:0;padding:0;background-color:#fafafa;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">Your code to send a message to SoloKit</div>
<table role="presentation" class="bg" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#fafafa" style="background-color:#fafafa;">
<tr><td align="center" style="padding:56px 24px;">
<table role="presentation" width="440" cellpadding="0" cellspacing="0" border="0" style="width:440px;max-width:100%;">
  <tr><td align="center" style="padding:0 0 32px 0;"><img src="https://getsolokit.dev/compressedlogo.png" width="48" height="48" alt="SoloKit" style="display:block;margin:0 auto;width:48px;height:48px;border:0;"></td></tr>
  <tr><td align="center" class="fg" style="padding:0 0 12px 0;text-align:center;font-family:'Space Grotesk','Helvetica Neue',Helvetica,Arial,sans-serif;font-size:32px;line-height:38px;font-weight:700;letter-spacing:-0.02em;color:#18181b;">Verify your email</td></tr>
  <tr><td align="center" class="muted" style="padding:0 0 28px 0;text-align:center;font-family:'Geist',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;font-size:15px;line-height:24px;color:#71717a;">Enter this code to send your message to SoloKit. It expires in 10 minutes. Don&rsquo;t share it with anyone.</td></tr>
  <tr><td align="center"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="code-panel" bgcolor="#ffffff" style="background-color:#ffffff;border:1px solid #e4e4e7;border-radius:12px;"><tr><td align="center" style="padding:22px 16px;">
    <div class="muted" style="padding-bottom:10px;font-family:'Geist',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;font-size:12px;line-height:18px;font-weight:600;letter-spacing:0.08em;color:#71717a;">YOUR VERIFICATION CODE</div>
    <div class="fg code" style="padding:0 0 0 0.2em;text-align:center;font-family:'JetBrains Mono',ui-monospace,'SF Mono',Menlo,Consolas,monospace;font-size:30px;line-height:38px;font-weight:500;letter-spacing:0.2em;color:#18181b;">${code}</div>
  </td></tr></table></td></tr>
  <tr><td align="center" class="muted" style="padding:28px 0 0 0;text-align:center;font-family:'Geist',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;font-size:14px;line-height:22px;color:#71717a;">If you request another code, use the most recent one. If you didn&rsquo;t request a code, you can ignore this email.</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`,
  };
}
