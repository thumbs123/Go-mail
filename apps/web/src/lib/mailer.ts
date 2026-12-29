import nodemailer from 'nodemailer';
import { renderVariables } from '@/lib/text-format';

export interface SenderConfig {
  fromEmail: string;
  fromName?: string;
  replyTo?: string;
  smtpHost?: string | null;
  smtpPort?: number | null;
  smtpSecure?: boolean | null;
  smtpUser?: string | null;
  smtpPassword?: string | null;
}

export interface MailAttachment {
  filename: string;
  content: Buffer;
  contentType?: string;
}

export interface SendMailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
  sender?: SenderConfig;
  attachments?: MailAttachment[];
}

export interface SendMailResult {
  messageId: string;
  simulated: boolean;
}

export function renderTemplate(raw: string, vars: Record<string, string>): string {
  return renderVariables(raw, vars);
}

function canSendRealSmtp(sender?: SenderConfig): boolean {
  const host = sender?.smtpHost || process.env.SMTP_HOST;
  const user = sender?.smtpUser || process.env.SMTP_USER;
  const pass = sender?.smtpPassword || process.env.SMTP_PASSWORD;
  return Boolean(
    host &&
      user &&
      pass &&
      !host.endsWith('.local') &&
      !pass.includes('your-') &&
      !pass.includes('simulasi-dev-only')
  );
}

export async function sendMail(opts: SendMailOptions): Promise<SendMailResult> {
  const fromEmail =
    opts.sender?.fromEmail || process.env.SMTP_FROM || process.env.EMAIL_FROM || 'noreply@gomail.local';
  const from = opts.sender?.fromName
    ? `"${opts.sender.fromName.replace(/"/g, '')}" <${fromEmail}>`
    : fromEmail;

  if (!canSendRealSmtp(opts.sender)) {
    const jsonTransport = nodemailer.createTransport({ jsonTransport: true });
    const info = await jsonTransport.sendMail({
      from,
      replyTo: opts.sender?.replyTo || undefined,
      to: opts.to,
      subject: opts.subject,
      html: opts.html,
      text: opts.text,
      attachments: opts.attachments,
    });
    return { messageId: info.messageId, simulated: true };
  }

  const host = opts.sender?.smtpHost || process.env.SMTP_HOST!;
  const port = Number(opts.sender?.smtpPort || process.env.SMTP_PORT || 587);
  const secure = opts.sender?.smtpSecure ?? port === 465;

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: {
      user: opts.sender?.smtpUser || process.env.SMTP_USER!,
      pass: opts.sender?.smtpPassword || process.env.SMTP_PASSWORD!,
    },
  });

  const info = await transporter.sendMail({
    from,
    replyTo: opts.sender?.replyTo || undefined,
    to: opts.to,
    subject: opts.subject,
    html: opts.html,
    text: opts.text,
    attachments: opts.attachments,
  });

  return { messageId: info.messageId, simulated: false };
}
