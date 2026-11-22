import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { nextStockDocumentNumber } from "../../lib/stock-document-number.js";

const periodKey = () => {
    const now = new Date();
    return `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
};

async function clean() {
    await prisma.stockDocumentSequence.deleteMany();
}

beforeEach(clean);
afterEach(clean);

describe("nextStockDocumentNumber", () => {
    test("allocates PREFIX-YYYYMM-NNNNN in sequence for SO", async () => {
        const first = await nextStockDocumentNumber("SO");
        const second = await nextStockDocumentNumber("SO");

        expect(first).toBe(`SO-${periodKey()}-00001`);
        expect(second).toBe(`SO-${periodKey()}-00002`);
    });

    test("allocates TRF-YYYYMM-NNNNN for the warehouse transfer", async () => {
        expect(await nextStockDocumentNumber("TRF")).toBe(`TRF-${periodKey()}-00001`);
        expect(await nextStockDocumentNumber("TRF")).toBe(`TRF-${periodKey()}-00002`);
    });

    test("counts in the period key of the caller, one counter per period", async () => {
        expect(await nextStockDocumentNumber("TRF", prisma, "209901")).toBe("TRF-209901-00001");
        expect(await nextStockDocumentNumber("TRF", prisma, "209901")).toBe("TRF-209901-00002");
        expect(await nextStockDocumentNumber("TRF", prisma, "209902")).toBe("TRF-209902-00001");
        expect(await nextStockDocumentNumber("TRF")).toBe(`TRF-${periodKey()}-00001`);
    });

    test("keeps one counter per prefix", async () => {
        await nextStockDocumentNumber("RJF");
        await nextStockDocumentNumber("RJF");

        expect(await nextStockDocumentNumber("RJR")).toBe(`RJR-${periodKey()}-00001`);
        expect(await nextStockDocumentNumber("SO")).toBe(`SO-${periodKey()}-00001`);
    });

    test("parallel calls never share a number", async () => {
        const numbers = await Promise.all(Array.from({ length: 8 }, () => nextStockDocumentNumber("SO")));

        expect(new Set(numbers).size).toBe(8);
    });

    test("allocates inside the caller's transaction when given a client", async () => {
        await expect(prisma.$transaction(async (tx) => {
            await nextStockDocumentNumber("SO", tx);
            throw new Error("rollback");
        })).rejects.toThrow("rollback");

        expect(await nextStockDocumentNumber("SO")).toBe(`SO-${periodKey()}-00001`);
    });

    test("refuses with 409 when the monthly sequence is exhausted", async () => {
        await prisma.stockDocumentSequence.create({ data: { document_type: "SO", period_key: periodKey(), next_value: 100000 } });

        await expect(nextStockDocumentNumber("SO")).rejects.toMatchObject({ statusCode: 409, code: "STOCK_DOCUMENT_SEQUENCE_EXHAUSTED" });
    });
});
