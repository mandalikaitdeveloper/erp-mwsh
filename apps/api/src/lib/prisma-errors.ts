import { Prisma } from "@prisma/client";

function isPrismaError(err: unknown): err is Prisma.PrismaClientKnownRequestError {
    if (typeof err !== "object" || err === null) return false;
    return "code" in err && typeof (err as { code: unknown }).code === "string";
}

export function isPrismaUniqueError(err: unknown): boolean {
    return isPrismaError(err) && err.code === "P2002";
}

export function isPrismaNotFoundError(err: unknown): boolean {
    return isPrismaError(err) && err.code === "P2025";
}

export function isPrismaForeignKeyError(err: unknown): boolean {
    if (isPrismaError(err) && err.code === "P2003") return true;
    if (err instanceof Error && err.message.includes("violates") && err.message.includes("foreign key constraint")) return true;
    return false;
}
