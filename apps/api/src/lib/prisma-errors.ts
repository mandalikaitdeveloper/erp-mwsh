import { Prisma } from "@prisma/client";

function isPrismaError(err: unknown): err is Prisma.PrismaClientKnownRequestError {
    if (typeof err !== "object" || err === null) return false;
    return "code" in err && typeof (err as { code: unknown }).code === "string";
}

export function isPrismaUniqueError(err: unknown): boolean {
    return isPrismaError(err) && err.code === "P2002";
}

export function isPrismaUniqueErrorOn(err: unknown, field: string): boolean {
    if (!isPrismaError(err) || err.code !== "P2002") return false;
    const containsField = (value: unknown): boolean => {
        if (Array.isArray(value)) return value.some((item) => containsField(item));
        if (typeof value !== "object" || value === null) return false;

        for (const [key, nested] of Object.entries(value)) {
            if ((key === "target" || key === "fields") && Array.isArray(nested)) {
                if (nested.some((item) => item === field)) return true;
            }
            if (key === "constraint" || key === "cause" || key === "driverAdapterError") {
                if (containsField(nested)) return true;
            }
        }
        return false;
    };

    return containsField(err.meta);
}

export function isPrismaNotFoundError(err: unknown): boolean {
    return isPrismaError(err) && err.code === "P2025";
}

export function isPrismaForeignKeyError(err: unknown): boolean {
    if (isPrismaError(err) && err.code === "P2003") return true;
    if (err instanceof Error && err.message.includes("violates") && err.message.includes("foreign key constraint")) return true;
    return false;
}

// P2028: transaction tidak mendapat koneksi pool dalam maxWait (pool penuh).
export function isPrismaTransactionStartTimeout(err: unknown): boolean {
    return isPrismaError(err) && err.code === "P2028";
}

export function isPrismaSerializationError(err: unknown): boolean {
    return isPrismaError(err) && (err.code === "P2034" || err.code === "P2028");
}
