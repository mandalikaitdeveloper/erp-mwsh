import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../../../config/prisma.js";
import * as s3Lib from "../../../../../lib/s3.js";
import { purgeAttachmentBatch } from "../../../../../modules/application/inventory/fg/stock/reject/purge/purge.service.js";
import { countingTx } from "../../../../fixtures/counting-tx.js";

// D09, BR27, AC44: the purge marks its rows with the same number of statements for 3 and for 30 tombstones.
// The S3 delete stays one external call per row; only database statements are counted.
const ACTOR = "purge.batch@test.local";
const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
let documentId = "";

async function cleanup() {
    const docs = await prisma.stockConditionDocument.findMany({ where: { created_by: ACTOR }, select: { id: true } });
    await prisma.stockDocumentAttachment.deleteMany({ where: { document_id: { in: docs.map((doc) => doc.id) } } });
    await prisma.stockConditionDocument.deleteMany({ where: { created_by: ACTOR } });
}

const tombstones = async (count: number) => {
    const rows = [];
    for (let index = 0; index < count; index += 1) {
        rows.push(await prisma.stockDocumentAttachment.create({
            data: {
                slug: `purgeb-${index}-${crypto.randomUUID()}`, document_id: documentId, title: `t${index}`, file_key: `purgeb/${index}-${crypto.randomUUID()}.pdf`,
                original_name: `t${index}.pdf`, mime_type: "application/pdf", size_bytes: 10, uploaded_by: ACTOR,
                idempotency_key: crypto.randomUUID(), request_hash: "p".repeat(64),
                deleted_at: new Date(Date.now() - 40 * 86_400_000), deleted_by: ACTOR, delete_reason: "uji",
            },
            select: { id: true, file_key: true },
        }));
    }
    return rows;
};

beforeEach(async () => {
    await cleanup();
    deleteSpy.mockReset();
    deleteSpy.mockImplementation(async () => {});
    const document = await prisma.stockConditionDocument.create({
        data: {
            slug: `purgeb-doc-${crypto.randomUUID()}`, document_number: `PRB-${crypto.randomUUID().slice(0, 8)}`, operation: "RECLASSIFY",
            entity_type: "FG", entity_id: "purgeb-fg", location_type: "WAREHOUSE", location_id: "purgeb-wh",
            from_condition: "GOOD", to_condition: "REJECT", qty: 1, occurred_on: new Date("2026-10-01T00:00:00.000Z"), reason: "uji",
            posting_group_id: crypto.randomUUID(), idempotency_scope: "purgeb", idempotency_key: crypto.randomUUID(),
            request_hash: "p".repeat(64), created_by: ACTOR,
        },
        select: { id: true },
    });
    documentId = document.id;
});
afterEach(cleanup);
afterAll(() => deleteSpy.mockRestore());

const statementsFor = async (batch: Array<{ id: string; file_key: string }>) => {
    let calls = 0;
    const result = await prisma.$transaction((tx) => purgeAttachmentBatch(batch, countingTx(tx, () => { calls += 1; })));
    return { calls, result };
};

describe("purgeAttachmentBatch statement count (D09, AC44)", () => {
    test("runs the same number of statements for 3 and for 30 tombstones", async () => {
        const few = await statementsFor(await tombstones(3));
        const many = await statementsFor(await tombstones(30));

        expect(many.calls).toBe(few.calls);
        expect(few.result).toEqual({ purged: 3, failed: 0 });
        expect(many.result).toEqual({ purged: 30, failed: 0 });
    });

    test("marks only the rows whose object it deleted, and a failed delete stays for the next run", async () => {
        const rows = await tombstones(4);
        deleteSpy.mockImplementation(async (key: string) => { if (key === rows[1]!.file_key) throw new Error("s3 down"); });

        const { result } = await statementsFor(rows);

        expect(result).toEqual({ purged: 3, failed: 1 });
        const marked = await prisma.stockDocumentAttachment.findMany({ where: { id: { in: rows.map((row) => row.id) } }, select: { id: true, object_purged_at: true } });
        expect(marked.filter((row) => row.object_purged_at !== null).map((row) => row.id).sort()).toEqual([rows[0]!.id, rows[2]!.id, rows[3]!.id].sort());
    });

    test("a row that another run already marked is not counted again", async () => {
        const rows = await tombstones(3);
        await prisma.stockDocumentAttachment.update({ where: { id: rows[0]!.id }, data: { object_purged_at: new Date() } });

        const { result } = await statementsFor(rows);

        expect(result).toEqual({ purged: 2, failed: 0 });
    });
});
