import type { FastifyInstance } from "fastify";
import { prisma } from "@skyhop/database";
import {
  changePasswordSchema,
  DEFAULT_ECONOMY_CONFIG,
  deleteAccountSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from "@skyhop/shared";
import { getEnv } from "../config/env.js";
import {
  clearAuthCookies,
  requireAuth,
  setAuthCookies,
} from "../plugins/auth.js";
import {
  buildPasswordResetEmail,
  buildVerificationEmail,
  getActiveMailProvider,
  getDevOutbox,
  MailDeliveryError,
  sendMail,
  type SendMailResult,
} from "../services/mailer.js";
import { buildAuthUserDTO } from "../services/user.service.js";
import {
  generateOtpCode,
  generateSecureToken,
  hashOtpCode,
  hashPassword,
  hashToken,
  safeEqualHex,
  verifyPassword,
} from "../utils/crypto.js";
import { INTERACTIVE_TX_OPTIONS, isPrismaErrorCode } from "../utils/db.js";
import {
  badRequest,
  conflict,
  forbidden,
  tooManyRequests,
  unauthorized,
} from "../utils/errors.js";

const OTP_TTL_MINUTES = 15;
const OTP_TTL_MS = OTP_TTL_MINUTES * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const RESEND_COOLDOWN_MS = 60 * 1000;

async function createSessionForUser(
  userId: string,
  userAgent: string | undefined,
  ipAddress: string | undefined
) {
  const env = getEnv();
  const rawToken = generateSecureToken(32);
  const csrfToken = generateSecureToken(24);
  const expiresAt = new Date(Date.now() + env.SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

  await prisma.authSession.create({
    data: {
      userId,
      tokenHash: hashToken(rawToken),
      csrfToken,
      userAgent: userAgent?.slice(0, 255),
      ipAddress: ipAddress?.slice(0, 64),
      expiresAt,
    },
  });

  return { rawToken, csrfToken, expiresAt };
}

export async function authRoutes(fastify: FastifyInstance): Promise<void> {
  const envAtBoot = getEnv();
  const isTest = envAtBoot.NODE_ENV === "test";

  const otpVerifyRateLimit = isTest ? false : { max: 15, timeWindow: "15 minutes" };
  const otpSendRateLimit = isTest ? false : { max: 5, timeWindow: "15 minutes" };

  // Register
  fastify.post("/api/auth/register", async (request, reply) => {
    const body = registerSchema.parse(request.body);
    const emailLower = body.email.toLowerCase();
    const usernameLower = body.username.toLowerCase();

    const existing = await prisma.user.findFirst({
      where: {
        OR: [{ emailLower }, { usernameLower }],
      },
      select: { emailLower: true, usernameLower: true },
    });

    if (existing) {
      if (existing.emailLower === emailLower) {
        throw conflict("An account with this email already exists.", "EMAIL_TAKEN");
      }
      throw conflict("This username is already taken.", "USERNAME_TAKEN");
    }

    const passwordHash = hashPassword(body.password);
    const defaultItems = await prisma.cosmeticItem.findMany({
      where: { isDefault: true },
      select: { id: true },
    });

    const verifyRawToken = generateSecureToken(32);
    const otpCode = generateOtpCode();
    const verifyExpires = new Date(Date.now() + OTP_TTL_MS);

    // Safe guest migration: migrate user preferences & record local practice best separately
    // without EVER granting unverified competitive scores, rankings, or currency!
    const migratedSettings = body.guestMigration?.settings;
    const migratedLocalBest = body.guestMigration?.localClassicBest ?? 0;

    let createdTokenId: string | null = null;
    let user;
    try {
      const txResult = await prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: {
            email: body.email,
            emailLower,
            username: body.username,
            usernameLower,
            passwordHash,
            role: "USER",
            status: "ACTIVE",
            profile: {
              create: {
                displayName: body.username,
                bio: "",
                unlockedTitles: [],
              },
            },
            stats: {
              create: {
                localMigratedClassicBest: Math.max(0, Math.min(9999, migratedLocalBest)),
              },
            },
            wallet: {
              create: {
                balance: DEFAULT_ECONOMY_CONFIG.newAccountCoins,
                totalEarned: DEFAULT_ECONOMY_CONFIG.newAccountCoins,
              },
            },
            settings: {
              create: migratedSettings
                ? {
                    masterVolume: migratedSettings.masterVolume ?? 0.8,
                    musicVolume: migratedSettings.musicVolume ?? 0.55,
                    sfxVolume: migratedSettings.sfxVolume ?? 0.85,
                    ambientVolume: migratedSettings.ambientVolume ?? 0.5,
                    reducedMotion: migratedSettings.reducedMotion ?? false,
                    highContrast: migratedSettings.highContrast ?? false,
                    screenShake: migratedSettings.screenShake ?? true,
                    vibration: migratedSettings.vibration ?? true,
                  }
                : {},
            },
            equippedCosmetics: { create: {} },
          },
        });

        const tokenRecord = await tx.emailVerificationToken.create({
          data: {
            userId: created.id,
            tokenHash: hashToken(verifyRawToken),
            codeHash: hashOtpCode("verify", created.id, otpCode),
            expiresAt: verifyExpires,
          },
        });

        await tx.currencyTransaction.create({
          data: {
            userId: created.id,
            amount: DEFAULT_ECONOMY_CONFIG.newAccountCoins,
            balanceAfter: DEFAULT_ECONOMY_CONFIG.newAccountCoins,
            type: "CREDIT",
            source: "NEW_ACCOUNT",
            description: "Welcome bonus coins",
            idempotencyKey: `signup:${created.id}`,
          },
        });

        if (defaultItems.length > 0) {
          await tx.userInventory.createMany({
            data: defaultItems.map((d) => ({
              userId: created.id,
              cosmeticItemId: d.id,
              acquiredVia: "DEFAULT",
            })),
            skipDuplicates: true,
          });
        }

        return { created, tokenId: tokenRecord.id };
      }, INTERACTIVE_TX_OPTIONS);
      user = txResult.created;
      createdTokenId = txResult.tokenId;
    } catch (err) {
      if (isPrismaErrorCode(err, "P2002")) {
        throw conflict("An account with this email or username already exists.", "ACCOUNT_CONFLICT");
      }
      throw err;
    }

    const env = getEnv();
    const verifyUrl = `${env.APP_URL}/verify-email?token=${encodeURIComponent(verifyRawToken)}`;
    const template = buildVerificationEmail({
      username: user.username,
      otpCode,
      verifyUrl,
      expiresMinutes: OTP_TTL_MINUTES,
    });

    let mailResult: SendMailResult = {
      delivered: false,
      provider: getActiveMailProvider(),
    };
    let emailError: string | undefined;
    try {
      mailResult = await sendMail({
        to: user.email,
        subject: template.subject,
        text: template.text,
        html: template.html,
        token: verifyRawToken,
        otpCode,
        idempotencyKey: `verify-register:${user.id}`,
        kind: "VERIFY_EMAIL",
      });
    } catch (mailErr) {
      request.log.error(mailErr);
      if (mailErr instanceof MailDeliveryError) {
        emailError = mailErr.message;
      } else {
        emailError = "Could not send verification email right now. Please try resending shortly.";
      }
      // Remove unsent token so user isn't blocked by the 60s resend cooldown after a delivery failure
      if (createdTokenId) {
        await prisma.emailVerificationToken.deleteMany({ where: { id: createdTokenId } }).catch(() => {});
      }
      if (env.NODE_ENV !== "test") {
        console.error("Failed to send welcome verification email:", mailErr);
      }
    }

    const session = await createSessionForUser(user.id, request.headers["user-agent"], request.ip);
    setAuthCookies(reply, session.rawToken, session.csrfToken, session.expiresAt);
    const dto = await buildAuthUserDTO(user.id);
    const resendCooldownSeconds =
      mailResult.delivered && env.NODE_ENV !== "test"
        ? Math.round(RESEND_COOLDOWN_MS / 1000)
        : 0;

    return reply.status(201).send({
      user: dto,
      csrfToken: session.csrfToken,
      verificationRequired: true,
      emailSent: mailResult.delivered,
      emailProviderConfigured: mailResult.provider !== "unconfigured",
      resendCooldownSeconds,
      ...(emailError ? { emailError } : {}),
      ...(env.NODE_ENV !== "production"
        ? { devVerificationToken: verifyRawToken, devVerificationCode: otpCode }
        : {}),
    });
  });

  // Login
  fastify.post("/api/auth/login", async (request, reply) => {
    const body = loginSchema.parse(request.body);
    const idLower = body.identifier.toLowerCase();

    const user = await prisma.user.findFirst({
      where: {
        deletedAt: null,
        OR: [{ emailLower: idLower }, { usernameLower: idLower }],
      },
    });

    if (!user || !verifyPassword(body.password, user.passwordHash)) {
      throw unauthorized("Invalid email/username or password.", "INVALID_CREDENTIALS");
    }

    if (user.status === "BANNED") {
      throw forbidden(
        user.banReason ? `This account has been banned: ${user.banReason}` : "This account has been banned.",
        "ACCOUNT_BANNED"
      );
    }

    if (user.status === "SUSPENDED" && user.suspendedUntil) {
      if (user.suspendedUntil.getTime() > Date.now()) {
        throw forbidden(
          `This account is suspended until ${user.suspendedUntil.toISOString()}.`,
          "ACCOUNT_SUSPENDED"
        );
      }
      await prisma.user.update({
        where: { id: user.id },
        data: { status: "ACTIVE", suspendedUntil: null },
      });
    }

    const session = await createSessionForUser(user.id, request.headers["user-agent"], request.ip);
    setAuthCookies(reply, session.rawToken, session.csrfToken, session.expiresAt);
    const dto = await buildAuthUserDTO(user.id);

    return reply.send({
      user: dto,
      csrfToken: session.csrfToken,
    });
  });

  // Logout
  fastify.post("/api/auth/logout", async (request, reply) => {
    if (request.auth) {
      await prisma.authSession.update({
        where: { id: request.auth.sessionId },
        data: { revokedAt: new Date() },
      });
    }
    clearAuthCookies(reply);
    return reply.send({ ok: true });
  });

  // Current User Session
  fastify.get("/api/auth/me", async (request, reply) => {
    if (!request.auth) {
      return reply.send({ user: null, csrfToken: null });
    }
    const dto = await buildAuthUserDTO(request.auth.user.id);
    return reply.send({
      user: dto,
      csrfToken: request.auth.csrfToken,
    });
  });

  // Verify Email (supports 6-digit OTP code OR magic link token)
  fastify.post(
    "/api/auth/verify-email",
    { config: { rateLimit: otpVerifyRateLimit } },
    async (request, reply) => {
      const body = verifyEmailSchema.parse(request.body);
      const now = new Date();

      if ("token" in body) {
        const tokenHash = hashToken(body.token);
        const record = await prisma.emailVerificationToken.findUnique({
          where: { tokenHash },
        });

        if (!record || record.usedAt || record.expiresAt.getTime() < now.getTime()) {
          throw badRequest("Invalid or expired email verification token.", "INVALID_TOKEN");
        }

        const claimed = await prisma.$transaction(async (tx) => {
          const updated = await tx.emailVerificationToken.updateMany({
            where: { id: record.id, usedAt: null },
            data: { usedAt: now },
          });
          if (updated.count === 0) return false;

          await tx.user.update({
            where: { id: record.userId },
            data: { emailVerifiedAt: now },
          });
          return true;
        }, INTERACTIVE_TX_OPTIONS);

        if (!claimed) {
          throw badRequest("Invalid or expired email verification token.", "INVALID_TOKEN");
        }

        return reply.send({ ok: true, emailVerified: true });
      }

      // 6-digit OTP verification flow
      let targetUserId = request.auth?.user.id ?? null;
      if (!targetUserId) {
        if (!body.email) {
          throw badRequest(
            "Please sign in or provide your email address to verify with a 6-digit code.",
            "EMAIL_REQUIRED"
          );
        }
        const userByEmail = await prisma.user.findUnique({
          where: { emailLower: body.email.toLowerCase() },
          select: { id: true, deletedAt: true },
        });
        if (!userByEmail || userByEmail.deletedAt) {
          throw badRequest("Invalid or expired verification code.", "INVALID_OTP");
        }
        targetUserId = userByEmail.id;
      }

      const record = await prisma.emailVerificationToken.findFirst({
        where: {
          userId: targetUserId,
          usedAt: null,
        },
        orderBy: { createdAt: "desc" },
      });

      if (!record || !record.codeHash || record.expiresAt.getTime() < now.getTime()) {
        throw badRequest("Invalid or expired verification code. Request a new code.", "INVALID_OTP");
      }

      if (record.attempts >= OTP_MAX_ATTEMPTS) {
        throw tooManyRequests(
          "Too many incorrect attempts. Please request a new verification code.",
          "OTP_MAX_ATTEMPTS"
        );
      }

      const candidateHash = hashOtpCode("verify", targetUserId, body.code);
      if (!safeEqualHex(candidateHash, record.codeHash)) {
        const nextAttempts = record.attempts + 1;
        await prisma.emailVerificationToken.update({
          where: { id: record.id },
          data: {
            attempts: { increment: 1 },
            ...(nextAttempts >= OTP_MAX_ATTEMPTS ? { usedAt: now } : {}),
          },
        });
        if (nextAttempts >= OTP_MAX_ATTEMPTS) {
          throw tooManyRequests(
            "Too many incorrect attempts. Please request a new verification code.",
            "OTP_MAX_ATTEMPTS"
          );
        }
        const remaining = OTP_MAX_ATTEMPTS - nextAttempts;
        throw badRequest(
          `Incorrect verification code (${remaining} attempt${remaining === 1 ? "" : "s"} remaining).`,
          "INVALID_OTP"
        );
      }

      const claimed = await prisma.$transaction(async (tx) => {
        const updated = await tx.emailVerificationToken.updateMany({
          where: { id: record.id, usedAt: null },
          data: { usedAt: now },
        });
        if (updated.count === 0) return false;

        await tx.user.update({
          where: { id: record.userId },
          data: { emailVerifiedAt: now },
        });
        return true;
      }, INTERACTIVE_TX_OPTIONS);

      if (!claimed) {
        throw badRequest("Verification code has already been used.", "INVALID_OTP");
      }

      return reply.send({ ok: true, emailVerified: true });
    }
  );

  // Verification cooldown & email provider readiness status
  fastify.get("/api/auth/verification-status", async (request, reply) => {
    const auth = requireAuth(request);
    const env = getEnv();
    const emailProviderConfigured = getActiveMailProvider() !== "unconfigured";

    if (auth.user.emailVerifiedAt) {
      return reply.send({
        emailVerified: true,
        emailProviderConfigured,
        resendCooldownSeconds: 0,
      });
    }

    let resendCooldownSeconds = 0;
    if (env.NODE_ENV !== "test" && emailProviderConfigured) {
      const latest = await prisma.emailVerificationToken.findFirst({
        where: { userId: auth.user.id },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      });
      if (latest) {
        const elapsedMs = Date.now() - latest.createdAt.getTime();
        if (elapsedMs < RESEND_COOLDOWN_MS) {
          resendCooldownSeconds = Math.ceil((RESEND_COOLDOWN_MS - elapsedMs) / 1000);
        }
      }
    }

    return reply.send({
      emailVerified: false,
      emailProviderConfigured,
      resendCooldownSeconds,
    });
  });

  // Resend Verification OTP & Link
  fastify.post(
    "/api/auth/resend-verification",
    { config: { rateLimit: otpSendRateLimit } },
    async (request, reply) => {
      const auth = requireAuth(request);
      if (auth.user.emailVerifiedAt) {
        return reply.send({ ok: true, alreadyVerified: true });
      }

      const env = getEnv();
      const now = new Date();

      if (env.NODE_ENV !== "test") {
        const latest = await prisma.emailVerificationToken.findFirst({
          where: { userId: auth.user.id },
          orderBy: { createdAt: "desc" },
          select: { createdAt: true },
        });
        if (latest) {
          const elapsedMs = now.getTime() - latest.createdAt.getTime();
          if (elapsedMs < RESEND_COOLDOWN_MS) {
            const waitSec = Math.ceil((RESEND_COOLDOWN_MS - elapsedMs) / 1000);
            reply.header("Retry-After", String(waitSec));
            throw tooManyRequests(
              `Please wait ${waitSec}s before requesting another verification code.`,
              "RESEND_COOLDOWN",
              { retryAfterSeconds: waitSec }
            );
          }
        }
      }

      const rawToken = generateSecureToken(32);
      const otpCode = generateOtpCode();
      const expiresAt = new Date(now.getTime() + OTP_TTL_MS);

      const createdRecord = await prisma.$transaction(async (tx) => {
        await tx.emailVerificationToken.updateMany({
          where: { userId: auth.user.id, usedAt: null },
          data: { usedAt: now },
        });
        return tx.emailVerificationToken.create({
          data: {
            userId: auth.user.id,
            tokenHash: hashToken(rawToken),
            codeHash: hashOtpCode("verify", auth.user.id, otpCode),
            expiresAt,
          },
        });
      }, INTERACTIVE_TX_OPTIONS);

      const verifyUrl = `${env.APP_URL}/verify-email?token=${encodeURIComponent(rawToken)}`;
      const template = buildVerificationEmail({
        username: auth.user.username,
        otpCode,
        verifyUrl,
        expiresMinutes: OTP_TTL_MINUTES,
      });

      let mailResult: SendMailResult;
      try {
        mailResult = await sendMail({
          to: auth.user.email,
          subject: template.subject,
          text: template.text,
          html: template.html,
          token: rawToken,
          otpCode,
          idempotencyKey: `verify-resend:${createdRecord.id}`,
          kind: "VERIFY_EMAIL",
        });
      } catch (mailErr) {
        // Roll back unsent token so a failed delivery does not trigger a 60s resend cooldown
        await prisma.emailVerificationToken.deleteMany({ where: { id: createdRecord.id } }).catch(() => {});
        throw mailErr;
      }

      return reply.send({
        ok: true,
        emailSent: mailResult.delivered,
        emailProviderConfigured: mailResult.provider !== "unconfigured",
        cooldownSeconds: mailResult.delivered ? Math.round(RESEND_COOLDOWN_MS / 1000) : 0,
        ...(env.NODE_ENV !== "production"
          ? { devVerificationToken: rawToken, devVerificationCode: otpCode }
          : {}),
      });
    }
  );

  // Forgot Password (sends 6-digit reset OTP + reset link)
  fastify.post(
    "/api/auth/forgot-password",
    { config: { rateLimit: otpSendRateLimit } },
    async (request, reply) => {
      const body = forgotPasswordSchema.parse(request.body);
      const user = await prisma.user.findUnique({
        where: { emailLower: body.email.toLowerCase() },
      });

      const env = getEnv();
      const emailProviderConfigured = getActiveMailProvider() !== "unconfigured";
      let devResetToken: string | undefined;
      let devResetCode: string | undefined;

      if (user && !user.deletedAt) {
        const now = new Date();
        const rawToken = generateSecureToken(32);
        const otpCode = generateOtpCode();
        devResetToken = rawToken;
        devResetCode = otpCode;

        const resetRecord = await prisma.$transaction(async (tx) => {
          await tx.passwordResetToken.updateMany({
            where: { userId: user.id, usedAt: null },
            data: { usedAt: now },
          });
          return tx.passwordResetToken.create({
            data: {
              userId: user.id,
              tokenHash: hashToken(rawToken),
              codeHash: hashOtpCode("reset", user.id, otpCode),
              expiresAt: new Date(now.getTime() + OTP_TTL_MS),
            },
          });
        }, INTERACTIVE_TX_OPTIONS);

        const resetUrl = `${env.APP_URL}/reset-password?token=${encodeURIComponent(rawToken)}`;
        const template = buildPasswordResetEmail({
          username: user.username,
          otpCode,
          resetUrl,
          expiresMinutes: OTP_TTL_MINUTES,
        });

        try {
          await sendMail({
            to: user.email,
            subject: template.subject,
            text: template.text,
            html: template.html,
            token: rawToken,
            otpCode,
            idempotencyKey: `password-reset:${resetRecord.id}`,
            kind: "PASSWORD_RESET",
          });
        } catch (mailErr) {
          request.log.error(mailErr);
          if (env.NODE_ENV !== "test") {
            console.error("Failed to send password reset email:", mailErr);
          }
        }
      }

      // Always return identical success message to prevent email enumeration
      return reply.send({
        ok: true,
        emailProviderConfigured,
        message: "If an account with that email exists, a 6-digit reset code and link have been sent.",
        ...(env.NODE_ENV !== "production" && devResetToken
          ? { devResetToken, devResetCode }
          : {}),
      });
    }
  );

  // Reset Password (supports 6-digit OTP + email OR magic link token)
  fastify.post(
    "/api/auth/reset-password",
    { config: { rateLimit: otpVerifyRateLimit } },
    async (request, reply) => {
      const body = resetPasswordSchema.parse(request.body);
      const now = new Date();

      let record: { id: string; userId: string } | null = null;

      if ("token" in body) {
        const tokenHash = hashToken(body.token);
        const found = await prisma.passwordResetToken.findUnique({
          where: { tokenHash },
        });
        if (!found || found.usedAt || found.expiresAt.getTime() < now.getTime()) {
          throw badRequest("Invalid or expired password reset token.", "INVALID_TOKEN");
        }
        record = { id: found.id, userId: found.userId };
      } else {
        const userByEmail = await prisma.user.findUnique({
          where: { emailLower: body.email.toLowerCase() },
          select: { id: true, deletedAt: true },
        });
        if (!userByEmail || userByEmail.deletedAt) {
          throw badRequest("Invalid or expired password reset code.", "INVALID_OTP");
        }

        const found = await prisma.passwordResetToken.findFirst({
          where: { userId: userByEmail.id, usedAt: null },
          orderBy: { createdAt: "desc" },
        });
        if (!found || !found.codeHash || found.expiresAt.getTime() < now.getTime()) {
          throw badRequest("Invalid or expired password reset code.", "INVALID_OTP");
        }
        if (found.attempts >= OTP_MAX_ATTEMPTS) {
          throw tooManyRequests(
            "Too many incorrect attempts. Please request a new reset code.",
            "OTP_MAX_ATTEMPTS"
          );
        }

        const candidateHash = hashOtpCode("reset", userByEmail.id, body.code);
        if (!safeEqualHex(candidateHash, found.codeHash)) {
          const nextAttempts = found.attempts + 1;
          await prisma.passwordResetToken.update({
            where: { id: found.id },
            data: {
              attempts: { increment: 1 },
              ...(nextAttempts >= OTP_MAX_ATTEMPTS ? { usedAt: now } : {}),
            },
          });
          if (nextAttempts >= OTP_MAX_ATTEMPTS) {
            throw tooManyRequests(
              "Too many incorrect attempts. Please request a new reset code.",
              "OTP_MAX_ATTEMPTS"
            );
          }
          const remaining = OTP_MAX_ATTEMPTS - nextAttempts;
          throw badRequest(
            `Incorrect reset code (${remaining} attempt${remaining === 1 ? "" : "s"} remaining).`,
            "INVALID_OTP"
          );
        }

        record = { id: found.id, userId: found.userId };
      }

      const newHash = hashPassword(body.newPassword);
      const claimed = await prisma.$transaction(async (tx) => {
        const updated = await tx.passwordResetToken.updateMany({
          where: { id: record.id, usedAt: null },
          data: { usedAt: now },
        });
        if (updated.count === 0) return false;

        await tx.user.update({
          where: { id: record.userId },
          data: { passwordHash: newHash },
        });
        // Revoke all active sessions on password reset
        await tx.authSession.updateMany({
          where: { userId: record.userId, revokedAt: null },
          data: { revokedAt: now },
        });
        return true;
      }, INTERACTIVE_TX_OPTIONS);

      if (!claimed) {
        throw badRequest("Invalid or expired password reset token.", "INVALID_TOKEN");
      }

      return reply.send({ ok: true });
    }
  );

  // Change Password (Authenticated)
  fastify.post("/api/auth/change-password", async (request, reply) => {
    const auth = requireAuth(request);
    const body = changePasswordSchema.parse(request.body);

    const user = await prisma.user.findUniqueOrThrow({ where: { id: auth.user.id } });
    if (!verifyPassword(body.currentPassword, user.passwordHash)) {
      throw badRequest("Current password is incorrect.", "WRONG_PASSWORD");
    }

    const newHash = hashPassword(body.newPassword);
    await prisma.$transaction([
      prisma.user.update({
        where: { id: auth.user.id },
        data: { passwordHash: newHash },
      }),
      // Revoke other sessions while keeping current session active
      prisma.authSession.updateMany({
        where: {
          userId: auth.user.id,
          id: { not: auth.sessionId },
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      }),
    ]);

    return reply.send({ ok: true });
  });

  // Delete Account (Authenticated, requires password + DELETE confirmation)
  fastify.delete("/api/auth/account", async (request, reply) => {
    const auth = requireAuth(request);
    const body = deleteAccountSchema.parse(request.body);

    const user = await prisma.user.findUniqueOrThrow({ where: { id: auth.user.id } });
    if (!verifyPassword(body.password, user.passwordHash)) {
      throw badRequest("Incorrect password.", "WRONG_PASSWORD");
    }

    const deletedSuffix = `_del_${Date.now()}`;
    await prisma.$transaction([
      prisma.authSession.updateMany({
        where: { userId: auth.user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
      prisma.user.update({
        where: { id: auth.user.id },
        data: {
          deletedAt: new Date(),
          email: `${user.email}${deletedSuffix}`,
          emailLower: `${user.emailLower}${deletedSuffix}`,
          username: `${user.username}${deletedSuffix}`,
          usernameLower: `${user.usernameLower}${deletedSuffix}`,
        },
      }),
    ]);

    clearAuthCookies(reply);
    return reply.send({ ok: true });
  });

  // Local Dev/Test Email Outbox Inspector (strictly disabled in production)
  const env = getEnv();
  if (env.NODE_ENV !== "production") {
    fastify.get("/api/auth/dev-outbox", async (request, reply) => {
      const q = request.query as { email?: string };
      const all = getDevOutbox();
      const filtered = q.email
        ? all.filter((m) => m.to.toLowerCase() === q.email!.toLowerCase())
        : all;
      return reply.send({ emails: filtered });
    });
  }
}
