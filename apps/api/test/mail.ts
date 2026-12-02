import type { MailMessage, Mailer } from '../src/mail/mailer.js';

/** A mailer that keeps every message, so tests can read the code a person would have received. */
export function captureMailer(): Mailer & {
  sent: MailMessage[];
  /** The code in the newest email to this address. Throws if none was sent. */
  codeFor(to: string): string;
  /** Makes the next sends fail, as an unreachable mail server would. */
  failing: boolean;
} {
  const sent: MailMessage[] = [];
  const box = {
    sent,
    failing: false,
    async send(message: MailMessage) {
      if (box.failing) throw new Error('smtp down');
      sent.push(message);
    },
    codeFor(to: string) {
      const last = [...sent].reverse().find((m) => m.to === to.trim().toLowerCase());
      const code = last?.text.match(/\b(\d{6})\b/)?.[1];
      if (!code) throw new Error(`no code was emailed to ${to}`);
      return code;
    },
  };
  return box;
}

/** The email a seeded test account gets, derived from its number so it is unique per number. */
export const emailFor = (msisdn: string) => `user${msisdn}@example.com`;
