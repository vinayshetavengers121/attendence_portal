import nodemailer from 'nodemailer';
import { config } from '../config';
import { User } from '../models';

const { user, appPassword, testTo } = config.email;

const transporter =
  user && appPassword
    ? nodemailer.createTransport({ service: 'gmail', auth: { user, pass: appPassword } })
    : null;

/**
 * Emails one person. Does nothing until Gmail is set up in server/.env.
 * Never throws: an email problem must not break the action that caused it.
 */
export async function sendEmail(userId: unknown, subject: string, text: string): Promise<void> {
  if (!transporter) return;
  // Outside production, only ever send to the test address
  if (!config.isProd && !testTo) return;
  try {
    const person = await User.findById(String(userId)).select('name email').lean();
    if (!person?.email) return;
    const to = testTo || person.email;
    await transporter.sendMail({
      from: `"Attendance Portal" <${user}>`,
      to,
      subject,
      text: `Hello ${person.name},\n\n${text}`,
    });
  } catch (err) {
    console.error('[email] could not send', err);
  }
}