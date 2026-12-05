import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { ResponseItemStockConditionDocumentSchema } from "@erp/shared/warehouse/item-stock/condition/condition.schema";
import prisma from "../../../../config/prisma.js";
import { jakartaToday } from "../../../../lib/outlet-safety-stock.js";
import { create, detail, reverse } from "../../../../modules/application/warehouse/item-stock/condition/condition.service.js";
import { restoreItem, trashItem } from "../stock.fixture.js";
import {
    GFG_SLUG,
    REJECT_ACTOR,
    cleanupRejects,
    holdGoodBalance,
    movementsOf,
    newRejectFixture,
    postNovemberReject,
    rejectBody,
    reverseBody,
    waitUntilLockWaits,
    type RejectFixture,
} from "./condition.fixture.js";

// Service tests of the FG reject document page (api.md → Response shapes; flow.md → Reads; README AC57, A27, AC58, S7b-8).
// Each assertion reads the document, movement, and attachment rows back from the tables (T07).

const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
let fixture: RejectFixture;

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    fixture = await newRejectFixture();
});

afterEach(() => {
    setSystemTime();
});

afterAll(async () => {
    await cleanupRejects();
});

describe("reject document page: balances and dates (AC57, A27)", () => {
    test("AC57: the detail shows the document date, the GOOD and REJECT balance change, and empty links", async () => {
        const created = await create(rejectBody(fixture, { occurred_on: "2026-12-01", qty: 4 }), REJECT_ACTOR);

        const { document } = await detail(created.document.slug);

        expect(ResponseItemStockConditionDocumentSchema.parse(document)).toBeDefined();
        expect(document).toMatchObject({
            slug: created.document.slug,
            document_number: created.document.document_number,
            status: "POSTED",
            operation: "RECLASSIFY",
            version: 1,
            item: { id: fixture.fgId },
            location: { slug: GFG_SLUG, name: "IRJ Gudang FG" },
            occurred_on: "2026-12-01",
            qty: 4,
            reason: "Kemasan rusak",
            notes: null,
            created_by: REJECT_ACTOR.email,
            reversal_of: null,
            reversed_by: null,
            attachments: [],
            balances: [
                { condition: "GOOD", before: 10, after: 6 },
                { condition: "REJECT", before: 0, after: 4 },
            ],
        });
    });

    test("A27: posted_at is the earliest movement time, and it is later than the document time when a lock wait sits between them", async () => {
        // The database clock and the application clock are both real here: the wait must show in the time difference.
        setSystemTime();
        const today = jakartaToday(new Date());
        const hold = await holdGoodBalance(fixture.fgId, fixture.gfgId);
        try {
            const pending = create(rejectBody(fixture, { occurred_on: today, qty: 4 }), REJECT_ACTOR);
            await waitUntilLockWaits();
            hold.release();
            await hold.done;
            const result = await pending;

            const documentRow = await prisma.itemStockConditionDocument.findUniqueOrThrow({
                where: { slug: result.document.slug },
                select: { id: true, created_at: true },
            });
            const movements = await movementsOf(documentRow.id);
            const earliest = Math.min(...movements.map((movement) => movement.created_at.getTime()));
            const { document } = await detail(result.document.slug);

            expect(document.posted_at.getTime()).toBe(earliest);
            expect(document.posted_at.getTime()).toBeGreaterThan(documentRow.created_at.getTime());
        } finally {
            hold.release();
            await hold.done.catch(() => undefined);
        }
    });
});

describe("reject document page: links (AC58, S7b-8)", () => {
    test("AC58: the original shows reversed_by, and the reversal shows reversal_of", async () => {
        const original = await postNovemberReject(fixture, 4);
        const reversal = await reverse(original.slug, reverseBody(), REJECT_ACTOR);

        const { document: before } = await detail(original.slug);
        expect(before).toMatchObject({
            status: "REVERSED",
            version: 2,
            reversal_of: null,
            reversed_by: { slug: reversal.document.slug, document_number: reversal.document.document_number },
        });

        const { document: after } = await detail(reversal.document.slug);
        expect(after).toMatchObject({
            operation: "REVERSAL",
            status: "POSTED",
            reversed_by: null,
            reversal_of: { slug: original.slug, document_number: before.document_number },
        });
        expect(after.balances).toEqual([
            { condition: "REJECT", before: 4, after: 0 },
            { condition: "GOOD", before: 6, after: 10 },
        ]);
    });

    test("S7b-8: a document of a trashed item still answers", async () => {
        const created = await create(rejectBody(fixture), REJECT_ACTOR);
        await trashItem(fixture.fgId);
        try {
            const { document } = await detail(created.document.slug);

            expect(document.slug).toBe(created.document.slug);
            expect(document.status).toBe("POSTED");
        } finally {
            await restoreItem(fixture.fgId);
        }
    });
});

describe("reject document page: attachments and errors (S19, api.md)", () => {
    test("the attachments show the title and the file name, and never the file key", async () => {
        const created = await create(rejectBody(fixture), REJECT_ACTOR);
        const documentRow = await prisma.itemStockConditionDocument.findUniqueOrThrow({
            where: { slug: created.document.slug },
            select: { id: true },
        });
        const fileKey = `irj-key-${randomUUID()}`;
        const attachment = await prisma.itemStockDocumentAttachment.create({
            data: {
                slug: `irj-att-${randomUUID()}`,
                document_id: documentRow.id,
                title: "Foto kemasan",
                file_key: fileKey,
                original_name: "kemasan.pdf",
                mime_type: "application/pdf",
                size_bytes: 2048,
                uploaded_by: REJECT_ACTOR.email,
                idempotency_key: randomUUID(),
                request_hash: "0".repeat(64),
            },
        });

        const { document } = await detail(created.document.slug);

        expect(document.attachments).toEqual([
            { slug: attachment.slug, title: "Foto kemasan", original_name: "kemasan.pdf", mime_type: "application/pdf", size_bytes: 2048 },
        ]);
        expect(JSON.stringify(document)).not.toContain(fileKey);
    });

    test("an unknown slug answers 404 STOCK_DOCUMENT_NOT_FOUND", async () => {
        await expect(detail(`icd-${randomUUID()}`)).rejects.toMatchObject({ statusCode: 404, code: "STOCK_DOCUMENT_NOT_FOUND" });
    });
});
