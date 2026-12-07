import fs from "node:fs";
import path from "node:path";
import nodemailer from "nodemailer";
import { getEnv } from "../config/env.js";
import { AppError } from "../utils/errors.js";

export type MailProvider = "resend" | "smtp" | "dev-outbox" | "unconfigured";

export class MailDeliveryError extends AppError {
  readonly provider: MailProvider;
  readonly providerStatus?: number;

  constructor(
    code: "EMAIL_DOMAIN_UNVERIFIED" | "EMAIL_DELIVERY_FAILED",
    message: string,
    provider: MailProvider,
    providerStatus?: number
  ) {
    super(502, code, message, { provider, providerStatus });
    this.provider = provider;
    this.providerStatus = providerStatus;
  }
}

export interface OutboundEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
  token?: string;
  otpCode?: string;
  idempotencyKey?: string;
  kind: "VERIFY_EMAIL" | "PASSWORD_RESET";
  sentAt: string;
}

export interface SendMailResult {
  delivered: boolean;
  provider: MailProvider;
  messageId?: string;
}

const inMemoryDevOutbox: OutboundEmail[] = [];

export function getDevOutbox(): readonly OutboundEmail[] {
  return inMemoryDevOutbox;
}

export function clearDevOutbox(): void {
  inMemoryDevOutbox.length = 0;
}

export function getActiveMailProvider(): MailProvider {
  const env = getEnv();
  if (env.RESEND_API_KEY) return "resend";
  if (env.SMTP_HOST) return "smtp";
  if (env.NODE_ENV !== "production") return "dev-outbox";
  return "unconfigured";
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatOtpForDisplay(code: string): string {
  return code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
}

export function buildVerificationEmail(params: {
  username: string;
  otpCode: string;
  verifyUrl: string;
  expiresMinutes: number;
}): { subject: string; text: string; html: string } {
  const safeUser = escapeHtml(params.username);
  const safeUrl = escapeHtml(params.verifyUrl);
  const spacedCode = formatOtpForDisplay(params.otpCode);

  return {
    subject: `${params.otpCode} is your SKYHOP Arcade verification code`,
    text: [
      `Welcome to SKYHOP Arcade, ${params.username}!`,
      "",
      `Your 6-digit verification code is: ${params.otpCode}`,
      `This code expires in ${params.expiresMinutes} minutes.`,
      "",
      `Or click this link to verify directly: ${params.verifyUrl}`,
      "",
      "If you did not create a SKYHOP Arcade account, you can safely ignore this email.",
    ].join("\n"),
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #121629; color: #fef8e6; padding: 32px 16px;">
        <div style="max-width: 480px; margin: 0 auto; background: #1c2340; border: 3px solid #0a0d1a; padding: 28px;">
          <h1 style="margin: 0 0 12px; font-size: 20px; color: #f5b935; letter-spacing: 1px;">SKYHOP ARCADE</h1>
          <p style="margin: 0 0 16px; font-size: 14px; color: #d7e0f7; line-height: 1.5;">
            Welcome aboard, <strong style="color: #fef8e6;">${safeUser}</strong>! Enter this verification code to activate your pilot account:
          </p>
          <div style="background: #0f1428; border: 2px solid #f5b935; padding: 18px; text-align: center; margin: 20px 0;">
            <span style="font-family: 'Courier New', monospace; font-size: 32px; font-weight: 700; letter-spacing: 6px; color: #f5b935;">
              ${spacedCode}
            </span>
          </div>
          <p style="margin: 0 0 20px; font-size: 12px; color: #b8c2dc;">
            This code expires in <strong>${params.expiresMinutes} minutes</strong> and can only be used once.
          </p>
          <p style="margin: 0 0 20px;">
            <a href="${safeUrl}" style="display: inline-block; background: #3ac463; color: #091e10; text-decoration: none; font-weight: 700; font-size: 13px; padding: 10px 18px; border: 2px solid #0a0d1a;">
              Verify Email Directly
            </a>
          </p>
          <p style="margin: 0; font-size: 11px; color: #8b95b5;">
            If you didn&apos;t sign up for SKYHOP Arcade, you can safely ignore this message.
          </p>
        </div>
      </div>
    `.trim(),
  };
}

export function buildPasswordResetEmail(params: {
  username: string;
  otpCode: string;
  resetUrl: string;
  expiresMinutes: number;
}): { subject: string; text: string; html: string } {
  const safeUser = escapeHtml(params.username);
  const safeUrl = escapeHtml(params.resetUrl);
  const spacedCode = formatOtpForDisplay(params.otpCode);

  return {
    subject: `${params.otpCode} is your SKYHOP Arcade password reset code`,
    text: [
      `Hi ${params.username},`,
      "",
      `Your 6-digit password reset code is: ${params.otpCode}`,
      `This code expires in ${params.expiresMinutes} minutes.`,
      "",
      `Or reset your password using this link: ${params.resetUrl}`,
      "",
      "If you did not request a password reset, you can safely ignore this email.",
    ].join("\n"),
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #121629; color: #fef8e6; padding: 32px 16px;">
        <div style="max-width: 480px; margin: 0 auto; background: #1c2340; border: 3px solid #0a0d1a; padding: 28px;">
          <h1 style="margin: 0 0 12px; font-size: 20px; color: #f5b935; letter-spacing: 1px;">SKYHOP ARCADE</h1>
          <p style="margin: 0 0 16px; font-size: 14px; color: #d7e0f7; line-height: 1.5;">
            Hi <strong style="color: #fef8e6;">${safeUser}</strong>, use this one-time code to reset your password:
          </p>
          <div style="background: #0f1428; border: 2px solid #38a3f1; padding: 18px; text-align: center; margin: 20px 0;">
            <span style="font-family: 'Courier New', monospace; font-size: 32px; font-weight: 700; letter-spacing: 6px; color: #38a3f1;">
              ${spacedCode}
            </span>
          </div>
          <p style="margin: 0 0 20px; font-size: 12px; color: #b8c2dc;">
            This code expires in <strong>${params.expiresMinutes} minutes</strong>.
          </p>
          <p style="margin: 0 0 20px;">
            <a href="${safeUrl}" style="display: inline-block; background: #f5b935; color: #121629; text-decoration: none; font-weight: 700; font-size: 13px; padding: 10px 18px; border: 2px solid #0a0d1a;">
              Reset Password Directly
            </a>
          </p>
          <p style="margin: 0; font-size: 11px; color: #8b95b5;">
            If you didn&apos;t request a password reset, your password has not changed.
          </p>
        </div>
      </div>
    `.trim(),
  };
}

async function sendViaResend(
  email: Omit<OutboundEmail, "sentAt">,
  apiKey: string,
  fromAddress: string
): Promise<SendMailResult> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    "User-Agent": "skyhop-arcade/1.0",
  };
  if (email.idempotencyKey) {
    headers["Idempotency-Key"] = email.idempotencyKey.slice(0, 256);
  }

  let response: Response;
  try {
    response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers,
      body: JSON.stringify({
        from: fromAddress,
        to: [email.to],
        subject: email.subject,
        html: email.html,
        text: email.text,
      }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err) {
    if (process.env.NODE_ENV !== "test") {
      console.error("Resend network error:", err);
    }
    throw new MailDeliveryError(
      "EMAIL_DELIVERY_FAILED",
      "Could not reach the email delivery service. Please try again shortly.",
      "resend"
    );
  }

  if (!response.ok) {
    const errBody = await response.text().catch(() => "");
    let providerMessage = errBody || response.statusText;
    try {
      const parsed = JSON.parse(errBody) as { message?: string };
      if (parsed.message) providerMessage = parsed.message;
    } catch {
      // plain text error body
    }

    if (process.env.NODE_ENV !== "test") {
      console.error(
        JSON.stringify({
          level: "error",
          msg: "Resend API rejected email",
          status: response.status,
          providerMessage,
          kind: email.kind,
        })
      );
    }

    const isSandboxRestriction =
      response.status === 403 &&
      /only send testing emails|verify a domain/i.test(providerMessage);

    if (isSandboxRestriction) {
      throw new MailDeliveryError(
        "EMAIL_DOMAIN_UNVERIFIED",
        "Email sender domain is not verified yet. Resend test sender (onboarding@resend.dev) can only email the Resend account owner's address—verify a custom domain at resend.com/domains or configure SMTP.",
        "resend",
        response.status
      );
    }

    throw new MailDeliveryError(
      "EMAIL_DELIVERY_FAILED",
      "Email delivery failed. Please try again shortly or contact support.",
      "resend",
      response.status
    );
  }

  const data = (await response.json().catch(() => ({}))) as { id?: string };
  return { delivered: true, provider: "resend", messageId: data.id };
}

async function sendViaSmtp(
  email: Omit<OutboundEmail, "sentAt">,
  env: ReturnType<typeof getEnv>,
  fromAddress: string
): Promise<SendMailResult> {
  try {
    const transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });

    const info = await transporter.sendMail({
      from: fromAddress,
      to: email.to,
      subject: email.subject,
      text: email.text,
      html: email.html,
    });
    return { delivered: true, provider: "smtp", messageId: info.messageId };
  } catch (err) {
    if (process.env.NODE_ENV !== "test") {
      console.error("SMTP delivery error:", err);
    }
    throw new MailDeliveryError(
      "EMAIL_DELIVERY_FAILED",
      "Email delivery via SMTP failed. Please check SMTP credentials or try again shortly.",
      "smtp"
    );
  }
}

export async function sendMail(email: Omit<OutboundEmail, "sentAt">): Promise<SendMailResult> {
  const env = getEnv();
  const fromAddress = env.EMAIL_FROM || env.SMTP_FROM;
  const record: OutboundEmail = {
    ...email,
    sentAt: new Date().toISOString(),
  };

  // Priority 1: Resend HTTPS API (recommended for Vercel serverless — zero SMTP handshake latency)
  if (env.RESEND_API_KEY) {
    try {
      return await sendViaResend(email, env.RESEND_API_KEY, fromAddress);
    } catch (resendErr) {
      // Automatic fallback to SMTP if configured alongside Resend
      if (env.SMTP_HOST) {
        if (process.env.NODE_ENV !== "test") {
          console.warn("Resend failed; falling back to configured SMTP relay.");
        }
        return sendViaSmtp(email, env, env.SMTP_FROM || fromAddress);
      }
      throw resendErr;
    }
  }

  // Priority 2: Standard SMTP relay (Brevo, Mailgun, SES, Postmark, Gmail App Password, Mailpit)
  if (env.SMTP_HOST) {
    return sendViaSmtp(email, env, fromAddress);
  }

  // Production without any configured provider: surface clearly instead of silently faking delivery
  if (env.NODE_ENV === "production") {
    console.warn(
      JSON.stringify({
        level: "warn",
        msg: "Email delivery is not configured in production. Set RESEND_API_KEY (recommended) or SMTP_HOST.",
        kind: email.kind,
      })
    );
    return { delivered: false, provider: "unconfigured" };
  }

  // Local development & test outbox
  inMemoryDevOutbox.push(record);
  if (inMemoryDevOutbox.length > 100) {
    inMemoryDevOutbox.shift();
  }

  if (env.NODE_ENV === "development" && !process.env.VERCEL) {
    try {
      const outboxDir = path.resolve(process.cwd(), "dev-outbox");
      fs.mkdirSync(outboxDir, { recursive: true });
      const file = path.join(outboxDir, "emails.jsonl");
      fs.appendFileSync(file, `${JSON.stringify(record)}\n`);
    } catch (err) {
      console.warn("Could not persist dev-outbox email:", err);
    }
  }

  return { delivered: true, provider: "dev-outbox" };
}
