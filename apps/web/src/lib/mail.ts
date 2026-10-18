import nodemailer from "nodemailer";
import { env } from "./env";

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "::1", "mailpit"];

const transport = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: env.SMTP_PORT === 465,
  // Außer lokal immer verschlüsselt (STARTTLS), sonst gingen Zugangsdaten im Klartext raus.
  requireTLS: env.SMTP_PORT !== 465 && !LOCAL_HOSTS.includes(env.SMTP_HOST),
  auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
});

export interface Mail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export async function sendMail(mail: Mail): Promise<void> {
  await transport.sendMail({ from: env.MAIL_FROM, replyTo: env.MAIL_REPLY_TO, ...mail });
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

interface ButtonMail {
  heading: string;
  intro: string;
  button: string;
  url: string;
  outro: string;
  /** Zweiter, schlichter Link unter dem Button (z. B. „Passwort vergessen?“) */
  link?: { label: string; url: string };
  /** Sprache der Mail (`<html lang>`), Vorgabe Deutsch */
  lang?: string;
}

/** Schlichte HTML-Mail mit einem Button und Text-Alternative. */
export function buttonMail(parts: ButtonMail): Pick<Mail, "html" | "text"> {
  const e = {
    heading: escapeHtml(parts.heading),
    intro: escapeHtml(parts.intro),
    button: escapeHtml(parts.button),
    url: escapeHtml(parts.url),
    outro: escapeHtml(parts.outro),
  };
  // E-Mail-Clients kennen keine CSS-Variablen; die Farben entsprechen src/styles/tokens.css.
  /* eslint-disable no-restricted-syntax */
  const link = parts.link
    ? `<p style="margin:0 0 24px;line-height:1.5"><a href="${escapeHtml(parts.link.url)}" style="color:#4f46e5">${escapeHtml(parts.link.label)}</a></p>\n`
    : "";
  const html = `<!doctype html><html lang="${parts.lang === "en" ? "en" : "de"}"><body style="margin:0;padding:32px 16px;background:#f6f6f4;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1c1c1a">
<table role="presentation" width="100%" style="max-width:480px;margin:0 auto;background:#fff;border:1px solid #e5e5e2;border-radius:10px">
<tr><td style="padding:32px">
<p style="margin:0 0 24px;font-weight:600;font-size:18px">wytboard</p>
<h1 style="margin:0 0 12px;font-size:20px">${e.heading}</h1>
<p style="margin:0 0 24px;line-height:1.5">${e.intro}</p>
<p style="margin:0 0 24px"><a href="${e.url}" style="display:inline-block;background:#4f46e5;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600">${e.button}</a></p>
${link}<p style="margin:0;font-size:13px;line-height:1.5;color:#66665f">${e.outro}</p>
</td></tr></table></body></html>`;
  /* eslint-enable no-restricted-syntax */
  const linkText = parts.link ? `${parts.link.label}: ${parts.link.url}\n\n` : "";
  const text = `${parts.heading}\n\n${parts.intro}\n\n${parts.url}\n\n${linkText}${parts.outro}`;
  return { html, text };
}
