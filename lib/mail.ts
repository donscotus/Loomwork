import { APP_NAME } from "./config";

export const mailOn = () => !!(process.env.RESEND_API_KEY && process.env.MAIL_FROM);

export async function sendMail(to: string, subject: string, text: string) {
  if (!mailOn()) return;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ from: `${APP_NAME} <${process.env.MAIL_FROM}>`, to: [to], subject, text }),
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) console.error("mail failed", r.status);
}
