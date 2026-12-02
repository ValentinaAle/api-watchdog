import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

export * from "./monitors.ts";

export * from "./check-results.ts";
export * from "./analytics.ts";

export * from "./users.ts";
export * from "./alerts.ts";
