import nodemailer from 'nodemailer';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

/** Sends one email. Throws when the message could not be handed to the mail server. */
export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

export interface SmtpSettings {
  host: string;
  port: number;
  /** true for implicit TLS (port 465); false upgrades with STARTTLS where the server offers it. */
  secure: boolean;
  user?: string | undefined;
  pass?: string | undefined;
  /** The From header, for example `Uposhom <no-reply@uposhom.app>`. */
  from: string;
}

/** SMTP through nodemailer: Gmail app passwords, Brevo, Mailgun, SES and so on. */
export function createSmtpMailer(settings: SmtpSettings): Mailer {
  const transport = nodemailer.createTransport({
    host: settings.host,
    port: settings.port,
    secure: settings.secure,
    ...(settings.user ? { auth: { user: settings.user, pass: settings.pass ?? '' } } : {}),
    // A slow mail server must not hold a sign-up request open for minutes.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  return {
    async send(message) {
      await transport.sendMail({ from: settings.from, ...message });
    },
  };
}

/**
 * Development only: writes the email to the server log instead of sending it, so sign-up works on
 * a laptop with no mail server. Never used in production, where a log line must not hold a code.
 */
export function createLogMailer(log: { warn: (obj: object, msg: string) => void }): Mailer {
  return {
    async send(message) {
      log.warn(
        { to: message.to, subject: message.subject, text: message.text },
        'DEV MAILER: email not sent (SMTP_HOST unset), shown here instead',
      );
    },
  };
}

/** The sign-in code email, in Bangla first and English after. */
export function codeEmail(code: string, minutes: number): { subject: string; text: string } {
  return {
    subject: `উপশম কোড: ${code} (Uposhom code)`,
    text: [
      `আপনার উপশম কোড: ${code}`,
      `কোডটি ${minutes} মিনিট পর্যন্ত বৈধ। কাউকে এই কোড বলবেন না।`,
      '',
      `Your Uposhom code is ${code}. It is valid for ${minutes} minutes. Do not share it.`,
      '',
      'আপনি এই কোড না চাইলে ইমেইলটি উপেক্ষা করুন। / If you did not ask for it, ignore this email.',
    ].join('\n'),
  };
}
