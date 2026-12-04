import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { isItemRestrictViolation } from "../../modules/application/item/shared/item-trash.shared.js";

// Security F1 (E04, D13): the Restrict FK refusal is detected by SQLSTATE, never by message text (BR13, AB7).

const rawQueryError = (sqlState: string, message: string) =>
    new Prisma.PrismaClientKnownRequestError(`Raw query failed. Code: \`${sqlState}\`. Message: \`${message}\``, {
        code: "P2010",
        clientVersion: "test",
        meta: { driverAdapterError: { cause: { originalCode: sqlState, originalMessage: message } } },
    });

describe("isItemRestrictViolation", () => {
    test("accepts SQLSTATE 23001 restrict_violation whose message is not English", () => {
        const error = rawQueryError("23001", "update atau delete pada tabel \"items\" melanggar batasan foreign key");

        expect(isItemRestrictViolation(error)).toBe(true);
    });

    test("accepts SQLSTATE 23503 foreign_key_violation whose message is not English", () => {
        const error = rawQueryError("23503", "la supresión en la tabla «items» viola la llave foránea");

        expect(isItemRestrictViolation(error)).toBe(true);
    });

    test("keeps the P2003 branch", () => {
        const error = new Prisma.PrismaClientKnownRequestError("Foreign key constraint failed", { code: "P2003", clientVersion: "test" });

        expect(isItemRestrictViolation(error)).toBe(true);
    });

    test("refuses another SQLSTATE even when the message names a foreign key", () => {
        const error = rawQueryError("23505", "violates foreign key constraint (text only)");

        expect(isItemRestrictViolation(error)).toBe(false);
    });

    test("refuses a plain Error that only carries the English message", () => {
        expect(isItemRestrictViolation(new Error("violates foreign key constraint"))).toBe(false);
        expect(isItemRestrictViolation("23503")).toBe(false);
        expect(isItemRestrictViolation(null)).toBe(false);
    });
});
