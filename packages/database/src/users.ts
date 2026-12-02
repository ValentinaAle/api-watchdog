import { prisma } from "./index.js";

export function findUserByEmail(email: string) {
  return prisma.user.findUnique({ where: { email } });
}

export function findUserById(id: string) {
  return prisma.user.findUnique({ where: { id } });
}

export async function createUserWithProject(email: string, passwordHash: string) {
  return prisma.user.create({
    data: { email, passwordHash, projects: { create: { name: "My project" } } },
    include: { projects: { select: { id: true }, take: 1 } },
  });
}

export function findOwnedProject(projectId: string, ownerId: string) {
  return prisma.project.findFirst({ where: { id: projectId, ownerId }, select: { id: true, name: true } });
}

export function findFirstOwnedProject(ownerId: string) {
  return prisma.project.findFirst({ where: { ownerId }, orderBy: { createdAt: "asc" }, select: { id: true } });
}
