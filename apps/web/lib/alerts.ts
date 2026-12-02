import "server-only";
import nodemailer from "nodemailer";
import type { AlertTransition } from "@api-watchdog/database";
export async function sendAlert(transition: AlertTransition): Promise<void> {
  if (transition.kind === "none") return;
  const host = process.env.SMTP_HOST ?? process.env.MAILPIT_SMTP_HOST; const port = Number(process.env.SMTP_PORT ?? process.env.MAILPIT_SMTP_PORT ?? 0); const from = process.env.ALERTS_EMAIL_FROM;
  if (!host || !port || !from) return;
  const transport = nodemailer.createTransport({ host, port, secure: process.env.SMTP_SECURE === "true", ...(process.env.SMTP_USER ? { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } } : {}) });
  await transport.sendMail({ to: transition.email, from, subject: `${transition.kind === "recovered" ? "Recovered" : "Down"}: ${transition.monitorName}`, text: `Monitor ${transition.monitorName} ${transition.kind === "recovered" ? "recovered" : "is failing"}.` });
}
