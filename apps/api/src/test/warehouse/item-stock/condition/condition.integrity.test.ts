import { afterAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { create } from "../../../../modules/application/warehouse/item-stock/condition/condition.service.js";
import { readRejectDocument } from "../../../../modules/application/warehouse/item-stock/condition/condition-read.shared.js";
import { REJECT_ACTOR, cleanupRejects, documentIdOf, newRejectFixture, rejectBody, type RejectFixture } from "./condition.fixture.js";

// B2-F1 (code review r1): a condition document that lacks the movement of its from or to condition answers a stable
// domain error (STOCK_DOCUMENT_INTEGRITY, 500), not a TypeError. The movements are deleted inside a transaction that
// rolls back, so the fixture stays intact for the cleanup.

const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
const ROLLBACK = new Error("rollback the test transaction");
let fixture: RejectFixture;

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    fixture = await newRejectFixture();
});

afterAll(async () => {
    setSystemTime();
    await cleanupRejects();
});

// Runs the read with the given condition movement deleted, then rolls the transaction back and returns the error.
async function readWithoutMovement(documentId: string, condition: "GOOD" | "REJECT"): Promise<unknown> {
    let captured: unknown;
    await prisma
        .$transaction(async (tx) => {
            await tx.itemStockMovement.deleteMany({ where: { condition_document_id: documentId, stock_condition: condition } });
            captured = await readRejectDocument(tx, documentId).then(
                () => undefined,
                (error: unknown) => error,
            );
            throw ROLLBACK;
        })
        .catch((error: unknown) => {
            if (error !== ROLLBACK) throw error;
        });
    return captured;
}

describe("condition document integrity (B2-F1)", () => {
    test("B2-F1: a document without its from-condition movement answers STOCK_DOCUMENT_INTEGRITY", async () => {
        const created = await create(rejectBody(fixture, { occurred_on: "2026-12-01", qty: 4 }), REJECT_ACTOR);
        const documentId = await documentIdOf(created.document.slug);

        const error = await readWithoutMovement(documentId, "GOOD");

        expect(error).toMatchObject({ statusCode: 500, code: "STOCK_DOCUMENT_INTEGRITY" });
    });

    test("B2-F1: a document without its to-condition movement answers STOCK_DOCUMENT_INTEGRITY", async () => {
        const created = await create(rejectBody(fixture, { occurred_on: "2026-12-01", qty: 4 }), REJECT_ACTOR);
        const documentId = await documentIdOf(created.document.slug);

        const error = await readWithoutMovement(documentId, "REJECT");

        expect(error).toMatchObject({ statusCode: 500, code: "STOCK_DOCUMENT_INTEGRITY" });
    });
});
