import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { isPrismaTransactionStartTimeout } from "../../lib/prisma-errors.js";

const knownError = (code: string) =>
    new Prisma.PrismaClientKnownRequestError("Transaction API error: Unable to start a transaction in the given time.", {
        code,
        clientVersion: Prisma.prismaVersion.client,
    });

describe("isPrismaTransactionStartTimeout", () => {
    test("is true for P2028 (no pool connection within maxWait)", () => {
        expect(isPrismaTransactionStartTimeout(knownError("P2028"))).toBe(true);
    });

    test("is false for other Prisma codes and plain errors", () => {
        expect(isPrismaTransactionStartTimeout(knownError("P2002"))).toBe(false);
        expect(isPrismaTransactionStartTimeout(new Error("P2028"))).toBe(false);
        expect(isPrismaTransactionStartTimeout(null)).toBe(false);
    });
});
