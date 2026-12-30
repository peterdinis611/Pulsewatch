import nodemailer, { type Transporter } from "nodemailer";
import { logger } from "./logger";

export interface MailResult {
  providerIds: string[];
}

let transporter: Transporter | null = null;

export async function sendMail(input: {
  recipients: string[];
  subject: string;
  text: string;
}): Promise<MailResult> {
  if (input.recipients.length === 0) {
    throw new Error("No recipients");
  }
  const info = await smtp().sendMail({
    from: process.env["SMTP_FROM"] ?? "Pulsewatch <noreply@localhost>",
    to: input.recipients.join(", "),
    subject: input.subject,
    text: input.text,
  });
  const providerId = typeof info.messageId === "string" && info.messageId.length > 0 ? info.messageId : "smtp";
  logger.info({ recipients: input.recipients.length, messageId: providerId }, "mail sent");
  return { providerIds: input.recipients.map(() => providerId) };
}

function smtp(): Transporter {
  if (transporter) {
    return transporter;
  }
  const host = process.env["SMTP_HOST"] ?? "127.0.0.1";
  const port = Number(process.env["SMTP_PORT"] ?? 1025);
  transporter = nodemailer.createTransport({
    host,
    port,
    secure: process.env["SMTP_SECURE"] === "true",
    ignoreTLS: port === 1025,
  });
  return transporter;
}

export function notificationCopy(type: string, payload: Record<string, unknown>): { subject: string; text: string } {
  const name = typeof payload["monitorName"] === "string" ? payload["monitorName"] : "monitor";
  const cause = typeof payload["cause"] === "string" ? payload["cause"] : "";
  if (type === "RECOVERY") {
    return {
      subject: `Pulsewatch · ${name} je znova hore`,
      text: `Monitor ${name} sa obnovil.${cause ? `\n${cause}` : ""}`,
    };
  }
  if (type === "REMINDER") {
    return {
      subject: `Pulsewatch · ${name} stále nebeží`,
      text: `Incident na monitore ${name} stále trvá.${cause ? `\nPríčina: ${cause}` : ""}`,
    };
  }
  if (type === "TEST") {
    return {
      subject: `Pulsewatch · test ${name}`,
      text: `Toto je testovací e-mail pre monitor ${name}.`,
    };
  }
  if (type === "SSL_EXPIRING") {
    return {
      subject: `Pulsewatch · SSL ${name}`,
      text: `Certifikát monitora ${name} čoskoro vyprší.`,
    };
  }
  return {
    subject: `Pulsewatch · ${name} je dole`,
    text: `Monitor ${name} spadol.${cause ? `\nPríčina: ${cause}` : ""}`,
  };
}
