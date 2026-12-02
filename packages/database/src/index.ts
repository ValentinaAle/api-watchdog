import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

export * from "./monitors.js";

export * from "./check-results.js";
export * from "./analytics.js";

export * from "./users.js";
export * from "./alerts.js";
