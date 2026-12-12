// Server-only: e-mails the sign-in code from the site. Hugging Face Spaces can't
// open connections to SMTP servers, so the backend issues the code and Vercel mails it.
import nodemailer from "nodemailer";

const SMTP_TIMEOUT_MS = 10_000;
const CODE_MINUTES = 10; // OTP_TTL_S in controlplane/api/otp.py

const env = (name: string) => (process.env[name] ?? "").trim();

export const mailConfigured = () => Boolean(env("SMTP_USER") && env("SMTP_PASSWORD"));

export async function sendCodeMail(to: string, code: string): Promise<void> {
  const port = Number(env("SMTP_PORT") || 465);
  const transport = nodemailer.createTransport({
    host: env("SMTP_HOST") || "smtp.gmail.com",
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    auth: { user: env("SMTP_USER"), pass: env("SMTP_PASSWORD") },
    connectionTimeout: SMTP_TIMEOUT_MS,
    greetingTimeout: SMTP_TIMEOUT_MS,
    socketTimeout: SMTP_TIMEOUT_MS,
  });
  const ignore = `It expires in ${CODE_MINUTES} minutes. If you didn't request it, ignore this e-mail.`;
  await transport.sendMail({
    from: env("SMTP_FROM") || { name: "ControlPlane.ai", address: env("SMTP_USER") },
    to,
    subject: `${code} is your ControlPlane.ai sign-in code`,
    text: `Your ControlPlane.ai sign-in code is: ${code}\n\n${ignore}`,
    html: `<div style="font-family:Arial,sans-serif;max-width:420px"><p>Your <b>ControlPlane.ai</b> sign-in code is</p><p style="font-size:30px;font-weight:700;letter-spacing:6px;margin:12px 0">${code}</p><p style="color:#555">${ignore}</p></div>`,
  });
}
