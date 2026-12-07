import type { FastifyInstance } from "fastify";
import { Prisma } from "@skyhop/database";
import { ZodError } from "zod";
import { AppError } from "../utils/errors.js";

function logUnhandledServerError(
  method: string,
  url: string,
  error: unknown
): void {
  if (process.env.NODE_ENV === "test") return;
  const errObj = error instanceof Error ? error : new Error(String(error));
  const prismaCode =
    error instanceof Prisma.PrismaClientKnownRequestError ? error.code : undefined;
  console.error(
    JSON.stringify({
      level: "error",
      msg: "Unhandled API error",
      method,
      url,
      name: errObj.name,
      prismaCode,
      message: errObj.message,
      stack: errObj.stack,
    })
  );
}

export function registerErrorHandler(fastify: FastifyInstance): void {
  fastify.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({
        error: {
          code: error.code,
          message: error.message,
          details: error.details,
        },
      });
    }

    if (error instanceof ZodError) {
      return reply.status(400).send({
        error: {
          code: "VALIDATION_ERROR",
          message: error.issues[0]?.message ?? "Invalid request data",
          details: error.issues,
        },
      });
    }

    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") {
        return reply.status(409).send({
          error: {
            code: "CONFLICT",
            message: "A conflicting record already exists.",
          },
        });
      }
      if (error.code === "P2025") {
        return reply.status(404).send({
          error: {
            code: "NOT_FOUND",
            message: "Requested resource was not found.",
          },
        });
      }
      if (error.code === "P2003") {
        return reply.status(400).send({
          error: {
            code: "INVALID_REFERENCE",
            message: "Referenced resource does not exist.",
          },
        });
      }
      if (error.code === "P2024" || error.code === "P2028") {
        request.log.error(error);
        logUnhandledServerError(request.method, request.url, error);
        return reply.status(503).send({
          error: {
            code: "DATABASE_TIMEOUT",
            message: "The server took too long to process this request. Please try again.",
          },
        });
      }
    }

    const fastifyErr = error as { statusCode?: number; code?: string; message?: string };
    if (fastifyErr.statusCode === 429) {
      return reply.status(429).send({
        error: {
          code: "RATE_LIMITED",
          message: "Too many requests. Please slow down and try again shortly.",
        },
      });
    }

    if (fastifyErr.statusCode && fastifyErr.statusCode >= 400 && fastifyErr.statusCode < 500) {
      return reply.status(fastifyErr.statusCode).send({
        error: {
          code: fastifyErr.code ?? "REQUEST_ERROR",
          message: fastifyErr.message ?? "Bad request",
        },
      });
    }

    request.log.error(error);
    logUnhandledServerError(request.method, request.url, error);
    return reply.status(500).send({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "An unexpected server error occurred.",
      },
    });
  });
}
