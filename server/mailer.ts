import nodemailer, { type Transporter } from 'nodemailer';
import { config } from './config.ts';

export interface OutgoingMail {
  to: string;
  subject: string;
  text: string;
  styleId?: string;
}

let transporter: Transporter | null = null;

export function mailEnabled(): boolean {
  return Boolean(config.smtp.user && config.smtp.pass);
}

function getTransporter(): Transporter {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      auth: { user: config.smtp.user, pass: config.smtp.pass },
    });
  }
  return transporter;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

/** Sends mails one by one; failures are logged, never thrown (an approval must not fail because of email). */
export async function sendMails(mails: OutgoingMail[]): Promise<void> {
  if (!mails.length) return;
  if (!mailEnabled()) {
    for (const m of mails) console.log(`[mail disabled] to=${m.to} subject="${m.subject}"`);
    return;
  }
  for (const m of mails) {
    const link = config.appUrl ? (m.styleId ? `${config.appUrl}/?style=${encodeURIComponent(m.styleId)}` : config.appUrl) : '';
    const html =
      `<div style="font-family:Arial,sans-serif;font-size:14px;color:#0f172a">` +
      `<p>${escapeHtml(m.text).replace(/\n/g, '<br>')}</p>` +
      (link ? `<p><a href="${escapeHtml(link)}" style="background:#0f172a;color:#fff;padding:8px 14px;border-radius:6px;text-decoration:none">` +
        `${m.styleId ? 'Open style ' + escapeHtml(m.styleId) : 'Open portal'}</a></p>` : '') +
      `<p style="color:#64748b;font-size:12px">Approval Process portal</p></div>`;
    try {
      await getTransporter().sendMail({
        from: config.smtp.from,
        to: m.to,
        subject: `[Techpack] ${m.subject}`,
        text: m.text + (link ? `\n\n${link}` : ''),
        html,
      });
    } catch (err) {
      console.error(`Email to ${m.to} failed:`, err instanceof Error ? err.message : err);
    }
  }
}
