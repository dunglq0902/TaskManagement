import nodemailer from 'nodemailer';
import { env } from '../config/env';

/**
 * Create a Nodemailer transporter.
 * Falls back to console logging if SMTP is not configured.
 */
function createTransporter() {
  if (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS) {
    return nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });
  }
  return null;
}

const transporter = createTransporter();

/**
 * Send an email. If no SMTP is configured, logs the email to console instead.
 */
export async function sendEmail(options: {
  to: string;
  subject: string;
  body: string;
}): Promise<void> {
  if (transporter) {
    await transporter.sendMail({
      from: env.EMAIL_FROM,
      to: options.to,
      subject: options.subject,
      text: options.body,
    });
  } else {
    console.log(`📧 [Email - No SMTP] To: ${options.to} | Subject: ${options.subject} | Body: ${options.body}`);
  }
}
