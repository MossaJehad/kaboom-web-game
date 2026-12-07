import { Prisma } from "@skyhop/database";

/**
 * Interactive transaction timeouts tuned for serverless Postgres (e.g. remote DB + cold wake).
 * Still well within Vercel's 30s function maxDuration.
 */
export const INTERACTIVE_TX_OPTIONS = {
  maxWait: 10_000,
  timeout: 20_000,
} as const;

export function isPrismaErrorCode(err: unknown, code: string): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === code;
}
