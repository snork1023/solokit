import { useEffect, useRef, useState, type FormEvent, type ReactElement } from "react";
import { Bug, Mail, ShieldCheck } from "lucide-react";
import OtpInput from "../components/OtpInput";
import PrimaryCTA from "../components/PrimaryCTA";
import { readSendError, SEND_ERROR } from "../lib/contactErrors";
import { supabase } from "../lib/supabase";
import { showError, showSuccess } from "./auth/shared/authActions";
import { useCaptcha } from "./auth/shared/useCaptcha";
import "./Contact.css";

const RESEND_ERROR = "We couldn’t confirm that a new code was sent. Your previous code may no longer work. Try again in a minute or email support@getsolokit.dev.";
type ContactDetails = { name: string; email: string; message: string };

const channels = [
  {
    icon: Mail,
    title: "Support",
    label: "support@getsolokit.dev",
    href: "mailto:support@getsolokit.dev",
  },
  {
    icon: ShieldCheck,
    title: "Account and security",
    label: "security@getsolokit.dev",
    href: "mailto:security@getsolokit.dev",
  },
  {
    icon: Bug,
    title: "Bugs and ideas",
    label: "GitHub Issues",
    href: "https://github.com/snork1023/solokit/issues",
  },
];

export default function ContactPage(): ReactElement {
  const captcha = useCaptcha();
  const [busy, setBusy] = useState(false);
  const [details, setDetails] = useState<ContactDetails>({ name: "", email: "", message: "" });
  const [challengeId, setChallengeId] = useState("");
  const [code, setCode] = useState("");
  const [otpStatus, setOtpStatus] = useState<"idle" | "error" | "success">("idle");
  const [resendRequested, setResendRequested] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const submitting = useRef(false);

  useEffect(() => {
    if (!resendAt || secondsLeft === 0) return;
    const timer = window.setTimeout(() => {
      setSecondsLeft(Math.max(0, Math.ceil((resendAt - Date.now()) / 1000)));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [resendAt, secondsLeft]);

  function startResendCooldown(): void {
    setSecondsLeft(60);
    setResendAt(Date.now() + 60_000);
  }

  async function requestCode(resending: boolean): Promise<void> {
    if (submitting.current || (resending && Date.now() < resendAt)) return;
    const captchaToken = captcha.requireToken();
    if (!captchaToken) return;
    submitting.current = true;
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke<{ challengeId?: string; message?: string }>("contact", {
        body: { ...details, action: "request_code", captchaToken },
        timeout: 20000,
      });
      if (error) {
        if (resending && (!(error.context instanceof Response) || error.context.status >= 500)) {
          startResendCooldown();
          showError(RESEND_ERROR);
        } else {
          showError((await readSendError(error.context)).message);
        }
        return;
      }
      if (typeof data?.challengeId === "string" && data.challengeId) {
        setChallengeId(data.challengeId);
        setCode("");
        setOtpStatus("idle");
        setResendRequested(false);
        startResendCooldown();
        if (resending) showSuccess("A new code is on its way. Use the latest code in your email.");
      } else {
        showError(SEND_ERROR);
      }
    } catch (error) {
      console.error("Could not send the contact message.", error);
      if (resending) startResendCooldown();
      showError(resending ? RESEND_ERROR : SEND_ERROR);
    } finally {
      setBusy(false);
      submitting.current = false;
      captcha.reset();
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!challengeId) {
      await requestCode(false);
      return;
    }
    if (submitting.current || otpStatus !== "idle") return;
    submitting.current = true;
    setBusy(true);
    setOtpStatus("idle");
    try {
      const { data, error } = await supabase.functions.invoke<{ message?: string }>("contact", {
        body: { ...details, action: "verify_and_send", challengeId, code },
        timeout: 20000,
      });
      if (error) {
        const detail = await readSendError(error.context);
        if (detail.invalidCode) setOtpStatus("error");
        showError(detail.message);
      } else if (data?.message === "Message sent.") {
        setOtpStatus("success");
        await new Promise<void>((resolve) => window.setTimeout(resolve, 700));
        setDetails({ name: "", email: "", message: "" });
        setChallengeId("");
        setCode("");
        setOtpStatus("idle");
        setResendRequested(false);
        setResendAt(0);
        showSuccess("Thanks for getting in touch. We’ll reply by email.");
      } else {
        showError(SEND_ERROR);
      }
    } catch (error) {
      console.error("Could not send the contact message.", error);
      showError(SEND_ERROR);
    } finally {
      setBusy(false);
      submitting.current = false;
    }
  }

  return (
    <main className="page-width contact-page">
      <div className="contact-frame">
        <div className="contact-info">
          <h1>Get in touch</h1>
          <p>
            Have a question or need a hand? Send us a message and we’ll get back
            to you by email. For account or security help, email us directly.
          </p>
          <ul className="contact-channels">
            {channels.map(({ icon: Icon, title, label, href }) => (
              <li key={title}>
                <span aria-hidden="true" className="contact-channel-icon">
                  <Icon size={22} strokeWidth={1.75} />
                </span>
                <div>
                  <h2>{title}</h2>
                  <a href={href} {...(href.startsWith("https:") ? { rel: "noreferrer", target: "_blank" } : {})}>
                    {label}
                  </a>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <form aria-label="Send us a message" className="contact-form" onSubmit={(event) => void submit(event)}>
          {!challengeId ? <>
          <label className="settings-field">
            <span>Name</span>
            <input autoComplete="name" disabled={busy} maxLength={30} name="name" onChange={(event) => setDetails({ ...details, name: event.target.value })} placeholder=" " required value={details.name} />
          </label>
          <label className="settings-field">
            <span>Email address</span>
            <input autoComplete="email" disabled={busy} maxLength={254} name="email" onChange={(event) => setDetails({ ...details, email: event.target.value })} placeholder=" " required type="email" value={details.email} />
          </label>
          <label className="settings-field">
            <span>Message</span>
            <textarea disabled={busy} maxLength={2500} name="message" onChange={(event) => setDetails({ ...details, message: event.target.value })} placeholder=" " required rows={4} value={details.message} />
          </label>
          {captcha.widget}
          </> : <>
            <p className="contact-verification-intro">We sent a six-digit code to <strong>{details.email}</strong>. It expires in 10 minutes.</p>
            <OtpInput
              disabled={busy && otpStatus !== "success"}
              onChange={(value) => {
                setCode(value);
                setOtpStatus("idle");
              }}
              onComplete={setCode}
              status={otpStatus}
              value={code}
            />
            {resendRequested && captcha.widget}
          </>}
          <PrimaryCTA arrow={false} className="contact-submit" disabled={otpStatus === "error"} loading={busy} type="submit">
            {busy ? "Please wait..." : challengeId ? "Verify and send" : "Send verification code"}
          </PrimaryCTA>
          {challengeId && <>
            <PrimaryCTA
              arrow={false}
              disabled={busy || secondsLeft > 0 || (resendRequested && !captcha.token)}
              onClick={() => {
                if (resendRequested) void requestCode(true);
                else setResendRequested(true);
              }}
              variant="ghost"
            >
              {secondsLeft > 0 ? `Resend code in ${secondsLeft}s` : !resendRequested ? "Resend code" : captcha.token ? "Send new code" : "Complete security check"}
            </PrimaryCTA>
            <PrimaryCTA arrow={false} disabled={busy} onClick={() => { setChallengeId(""); setCode(""); setOtpStatus("idle"); setResendRequested(false); captcha.reset(); }} variant="ghost">Edit message</PrimaryCTA>
          </>}
        </form>
      </div>
    </main>
  );
}
