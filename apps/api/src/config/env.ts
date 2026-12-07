import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  HOST: z.string().default("0.0.0.0"),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  APP_URL: z.string().default("http://localhost:5173"),
  SESSION_SECRET: z.string().min(16).default("skyhop-dev-secret-key-min-16-chars"),
  COOKIE_SECURE: z
    .string()
    .transform((v) => v === "true")
    .default("false"),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(14),
  RATE_LIMIT_MAX: z.coerce.number().int().min(10).default(300),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60000),
  RESEND_API_KEY: z.string().optional().default(""),
  EMAIL_FROM: z.string().optional().default(""),
  SMTP_HOST: z.string().optional().default(""),
  SMTP_PORT: z.coerce.number().int().default(587),
  SMTP_USER: z.string().optional().default(""),
  SMTP_PASS: z.string().optional().default(""),
  SMTP_FROM: z.string().default("SKYHOP Arcade <noreply@skyhop.local>"),
});

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    const raw = { ...process.env };
    const isVercel = raw.VERCEL === "1" || Boolean(raw.VERCEL_URL);
    if (isVercel) {
      if (!raw.NODE_ENV) raw.NODE_ENV = "production";
      if (!raw.COOKIE_SECURE) raw.COOKIE_SECURE = "true";
    }
    const vercelHost = raw.VERCEL_PROJECT_PRODUCTION_URL || raw.VERCEL_URL;
    if (isVercel && vercelHost) {
      const vercelOrigin = `https://${vercelHost}`;
      if (!raw.APP_URL) raw.APP_URL = vercelOrigin;
      if (!raw.CORS_ORIGIN) {
        raw.CORS_ORIGIN = raw.VERCEL_URL && raw.VERCEL_URL !== vercelHost
          ? `${vercelOrigin},https://${raw.VERCEL_URL}`
          : vercelOrigin;
      }
    }
    cachedEnv = envSchema.parse(raw);
  }
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
