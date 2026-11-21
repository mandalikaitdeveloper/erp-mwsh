import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import { loadSupplierCoverage } from "../../../modules/application/purchase/internal/purchase.coverage.shared.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { seedOrderedPo } from "../../purchase/receipt/receipt.fixtures.js";
import {
    cleanupQcIncoming,
    createInput,
    LOCAL_PURCHASE_KEYS,
    pdfFile,
    QC_INCOMING_KEYS,
    seedQcContext,
    seedQcWarehouse,
    staffActor,
    SYSTEM_ACTOR,
} from "./incoming.fixture.js";

beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

const activeAllocation = async (poId: string): Promise<number> => {
    const rows = await loadSupplierCoverage(prisma, [poId]);
    return rows.reduce((sum, row) => sum + row.active_incoming_qty.toNumber(), 0);
};

describe("QC Incoming create (QC-01)", () => {
    test("creates one PO/SJ arrival with an allocation and no stock or receipt", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const { incoming, replayed } = await incomingService.create(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 60 }] }), SYSTEM_ACTOR);

        expect(replayed).toBe(false);
        expect(incoming.status).toBe("AWAITING_RECEIPT");
        expect(incoming.version).toBe(1);
        expect(incoming.incoming_number).toMatch(/^QCI-\d{6}-\d{5}$/);
        expect(incoming.qc_warehouse.slug).toBe(ctx.qcWarehouse.slug);
        // The PO destination stays the RM warehouse.
        expect(incoming.destination_warehouse.slug).toBe(ctx.destination.slug);
        expect(incoming.receipt).toBeNull();
        expect(incoming.items?.[0]).toMatchObject({ sj_qty: 60, allocated_qty: 60, received_qty: 0, lots: [] });
        expect(incoming.summary).toMatchObject({ sj_qty: 60, received_qty: 0, hold_qty: 0, supplier_open_qty: 100, lot_count: 0 });
        // The create writes the arrival event and one event for its Surat Jalan file in one transaction; their order is not defined.
        expect(incoming.timeline?.map((event) => event.event_type).sort()).toEqual(["ATTACHMENT_ADDED", "INCOMING_CREATED"]);

        // No stock, movement, receipt, or PO change (QC-01).
        expect(await prisma.rMStock.count({ where: { rm_id: ctx.po.rm_ids[0]! } })).toBe(0);
        expect(await prisma.stockMovement.count({ where: { entity_id: ctx.po.rm_ids[0]! } })).toBe(0);
        expect(await prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } })).toBe(0);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: ctx.po.po_id } });
        expect(po.status).toBe("ORDERED");
        expect(po.version).toBe(1);
        const [coverage] = await loadSupplierCoverage(prisma, [ctx.po.po_id]);
        expect(coverage?.supplier_received_qty.toNumber()).toBe(0);
        expect(coverage?.active_incoming_qty.toNumber()).toBe(60);
    });

    test("one SJ number can be used by Incoming documents of different POs", async () => {
        const first = await seedQcContext({ ordered: [10] });
        const second = await seedQcContext({ ordered: [20] });
        const sj = `SJ-SHARED-${crypto.randomUUID().slice(0, 4)}`;
        const a = await incomingService.create(createInput(first, { sj_number: sj, items: [{ po_item_slug: first.po.po_item_slugs[0]!, sj_qty: 10 }] }), SYSTEM_ACTOR);
        const b = await incomingService.create(createInput(second, { sj_number: sj, items: [{ po_item_slug: second.po.po_item_slugs[0]!, sj_qty: 20 }] }), SYSTEM_ACTOR);
        expect(a.incoming.sj_number).toBe(sj);
        expect(b.incoming.sj_number).toBe(sj);
        expect(a.incoming.po.slug).not.toBe(b.incoming.po.slug);
    });

    test("concurrent arrivals never allocate the same remaining quantity twice (QC-14, QC-22)", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const item = ctx.po.po_item_slugs[0]!;
        const results = await Promise.allSettled([
            incomingService.create(createInput(ctx, { items: [{ po_item_slug: item, sj_qty: 70 }] }), SYSTEM_ACTOR),
            incomingService.create(createInput(ctx, { items: [{ po_item_slug: item, sj_qty: 70 }] }), SYSTEM_ACTOR),
        ]);
        expect(results.every((result) => result.status === "fulfilled")).toBe(true);
        const allocations = await prisma.qCIncomingItem.findMany({ where: { po_id: ctx.po.po_id }, select: { allocated_qty: true } });
        expect(allocations.map((row) => Number(row.allocated_qty)).sort((a, b) => a - b)).toEqual([30, 70]);
        expect(await activeAllocation(ctx.po.po_id)).toBe(100);

        await expect(incomingService.create(createInput(ctx, { items: [{ po_item_slug: item, sj_qty: 5 }] }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_QUANTITY_MISMATCH", statusCode: 400 });
    });

    test("stale PO version, wrong warehouse, foreign PO item, and destination mismatch are rejected", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        await expect(incomingService.create(createInput(ctx, { expected_po_version: 2 }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "STALE_VERSION", statusCode: 409 });
        // The PO destination is a STANDARD warehouse, not a QC warehouse.
        await expect(incomingService.create(createInput(ctx, { qc_warehouse_slug: ctx.destination.slug }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "WAREHOUSE_STOCK_ROLE_INVALID", statusCode: 400 });
        const otherQc = await seedQcWarehouse();
        await expect(incomingService.create(createInput(ctx, { destination_warehouse_slug: otherQc.slug }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_DESTINATION_MISMATCH", statusCode: 400 });
        const foreign = await seedOrderedPo({ version: 1, ordered_quantities: [5] });
        await expect(incomingService.create(createInput(ctx, { items: [{ po_item_slug: foreign.po_item_slugs[0]!, sj_qty: 5 }] }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_DOCUMENT_NOT_FOUND", statusCode: 404 });
        expect(await prisma.qCIncoming.count({ where: { po_id: ctx.po.po_id } })).toBe(0);
    });

    test("a PO outside ORDERED or PARTIALLY_RECEIVED cannot receive an arrival", async () => {
        const ctx = await seedQcContext({ ordered: [10] });
        await prisma.purchaseOrder.update({ where: { id: ctx.po.po_id }, data: { status: "RECEIVED" } });
        await expect(incomingService.create(createInput(ctx), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_STATE_INVALID", statusCode: 400 });
    });

    // Replaces the legacy direct-receipt test for spec §7.6 rule 4 (#179).
    test("a fully cancelled PO line has no remaining quantity to allocate", async () => {
        const ctx = await seedQcContext({ ordered: [20, 10] });
        await prisma.purchaseOrderItem.update({ where: { id: ctx.po.po_item_ids[0]! }, data: { cancelled_qty: 20 } });
        await expect(incomingService.create(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 4 }] }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_QUANTITY_MISMATCH", statusCode: 400 });
        expect(await activeAllocation(ctx.po.po_id)).toBe(0);
    });

    test("an identical retry returns the first arrival; the same key with another payload is a conflict", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const input = createInput(ctx);
        const first = await incomingService.create(input, SYSTEM_ACTOR);
        const retry = await incomingService.create(input, SYSTEM_ACTOR);
        expect(retry.replayed).toBe(true);
        expect(retry.incoming.slug).toBe(first.incoming.slug);
        expect(await prisma.qCIncoming.count({ where: { po_id: ctx.po.po_id } })).toBe(1);
        await expect(incomingService.create({ ...input, sj_number: "SJ-OTHER" }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", statusCode: 409 });
    });

    test("a retry after a cancel returns the first result, not the current aggregate (F4)", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const input = createInput(ctx);
        const first = await incomingService.create(input, SYSTEM_ACTOR);
        await incomingService.cancel(first.incoming.slug, { expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Batal" }, SYSTEM_ACTOR);
        const retry = await incomingService.create(input, SYSTEM_ACTOR);
        expect(retry.replayed).toBe(true);
        expect(retry.incoming).toEqual(first.incoming);
        expect(retry.incoming).toMatchObject({ status: "AWAITING_RECEIPT", version: 1 });
    });
});

describe("QC Incoming edit and cancel before receive", () => {
    test("edit recalculates the allocation and increments the version", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const { incoming } = await incomingService.create(createInput(ctx), SYSTEM_ACTOR);
        const { incoming: edited } = await incomingService.update(incoming.slug, {
            expected_version: 1,
            idempotency_key: crypto.randomUUID(),
            sj_number: "SJ-EDITED",
            items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 80 }],
        }, SYSTEM_ACTOR);
        expect(edited.version).toBe(2);
        expect(edited.sj_number).toBe("SJ-EDITED");
        expect(edited.items?.[0]?.allocated_qty).toBe(80);
        expect(await activeAllocation(ctx.po.po_id)).toBe(80);
        await expect(incomingService.update(incoming.slug, { expected_version: 1, idempotency_key: crypto.randomUUID(), notes: "lama" }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "STALE_VERSION" });
    });

    test("cancel releases the allocation once and blocks later edits", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const { incoming } = await incomingService.create(createInput(ctx), SYSTEM_ACTOR);
        const { incoming: cancelled } = await incomingService.cancel(incoming.slug, {
            expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Supplier batal kirim",
        }, SYSTEM_ACTOR);
        expect(cancelled.status).toBe("CANCELLED");
        expect(cancelled.cancel_reason).toBe("Supplier batal kirim");
        expect(cancelled.items?.[0]?.allocated_qty).toBe(0);
        expect(await activeAllocation(ctx.po.po_id)).toBe(0);
        await expect(incomingService.cancel(incoming.slug, { expected_version: 2, idempotency_key: crypto.randomUUID(), reason: "lagi" }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_STATE_INVALID" });
        await expect(incomingService.update(incoming.slug, { expected_version: 2, idempotency_key: crypto.randomUUID(), notes: "x" }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_STATE_INVALID" });
        // The released quantity is available for a new arrival.
        const next = await incomingService.create(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 100 }] }), SYSTEM_ACTOR);
        expect(next.incoming.items?.[0]?.allocated_qty).toBe(100);
    });
});

describe("QC Incoming Purchase category access (QC-24)", () => {
    test("a retry after the actor lost the category key is refused, not replayed (SEC-QC-02)", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const local = staffActor([...QC_INCOMING_KEYS, ...LOCAL_PURCHASE_KEYS]);
        const input = createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 60 }] });
        const first = await incomingService.create(input, local);
        // Same actor id (same idempotency scope) without the Purchase category key.
        await expect(incomingService.create(input, staffActor(QC_INCOMING_KEYS))).rejects.toMatchObject({ statusCode: 403 });
        const retry = await incomingService.create(input, local);
        expect(retry).toMatchObject({ replayed: true, incoming: { slug: first.incoming.slug } });
    });

    test("create needs the PO category receive key; list and detail need the category read key", async () => {
        const ctx = await seedQcContext({ ordered: [100], category: "IMPORT" });
        const localOnly = staffActor([...QC_INCOMING_KEYS, ...LOCAL_PURCHASE_KEYS]);
        await expect(incomingService.create(createInput(ctx), localOnly)).rejects.toMatchObject({ statusCode: 403 });

        const { incoming } = await incomingService.create(createInput(ctx), SYSTEM_ACTOR);
        const list = await incomingService.list({ page: 1, take: 25, sortBy: "created_at", sortOrder: "desc" }, localOnly);
        expect(list.items.map((item) => item.slug)).not.toContain(incoming.slug);
        await expect(incomingService.detail(incoming.slug, localOnly)).rejects.toMatchObject({ statusCode: 403 });

        const importReader = staffActor([...QC_INCOMING_KEYS, "purchase:po:import:read"]);
        const visible = await incomingService.list({ page: 1, take: 25, sortBy: "created_at", sortOrder: "desc", po_slug: ctx.po.po_slug }, importReader);
        expect(visible.items.map((item) => item.slug)).toEqual([incoming.slug]);
        expect((await incomingService.detail(incoming.slug, importReader)).slug).toBe(incoming.slug);
        await expect(incomingService.detail("qci-unknown", SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_DOCUMENT_NOT_FOUND", statusCode: 404 });
    });

    test("list filters by status and prefix search on the Incoming or SJ number", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const { incoming } = await incomingService.create(createInput(ctx, { sj_number: "SJ-FIND-1", items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 10 }] }), SYSTEM_ACTOR);
        const bySj = await incomingService.list({ page: 1, take: 25, sortBy: "created_at", sortOrder: "desc", search: "SJ-FIND" }, SYSTEM_ACTOR);
        expect(bySj.items.map((item) => item.slug)).toEqual([incoming.slug]);
        const byNumber = await incomingService.list({ page: 1, take: 25, sortBy: "created_at", sortOrder: "desc", search: incoming.incoming_number }, SYSTEM_ACTOR);
        expect(byNumber.items.map((item) => item.slug)).toEqual([incoming.slug]);
        const cancelledOnly = await incomingService.list({ page: 1, take: 25, sortBy: "created_at", sortOrder: "desc", status: "CANCELLED" }, SYSTEM_ACTOR);
        expect(cancelledOnly.items).toHaveLength(0);
        expect(bySj.items[0]?.items).toBeUndefined();
    });
});

// ─── Arrival with Surat Jalan files (BR1, BR2, BR8, BR9; AC1–AC5, AC14, AC15; AB1, AB2) ───
const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
afterAll(() => {
    putSpy.mockRestore();
    deleteSpy.mockRestore();
});

/** A PDF of the given size (the header keeps the magic bytes valid). */
const bigPdf = (name: string, bytes: number): File => {
    const content = new Uint8Array(bytes);
    content.set(Buffer.from("%PDF-1.7\n"));
    return new File([content], name, { type: "application/pdf" });
};
const openQuantity = async (ctx: Awaited<ReturnType<typeof seedQcContext>>) => {
    const [coverage] = await loadSupplierCoverage(prisma, [ctx.po.po_id]);
    return { open: coverage?.open_qty.toNumber(), active: coverage?.active_incoming_qty.toNumber() };
};

describe("QC Incoming create with Surat Jalan files", () => {
    beforeEach(() => {
        putSpy.mockClear();
        deleteSpy.mockClear();
    });

    test("saves the arrival with a Surat Jalan and a Packing List file, each with its type, title, and audit event (AC1, AC5, AB2)", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const input = createInput(ctx, { sj_number: "SJ-DOC-1", sj_files: [pdfFile("sj.pdf", "a")], packing_list_files: [pdfFile("packing.pdf", "b")] });
        const { incoming, replayed } = await incomingService.create(input, SYSTEM_ACTOR);

        expect(replayed).toBe(false);
        expect(incoming.attachments?.map((item) => ({ type: item.document_type, title: item.title, name: item.original_name, by: item.uploaded_by })))
            .toEqual([
                { type: "SURAT_JALAN", title: "Surat Jalan SJ-DOC-1", name: "sj.pdf", by: SYSTEM_ACTOR.email },
                { type: "PACKING_LIST", title: "Packing List SJ-DOC-1", name: "packing.pdf", by: SYSTEM_ACTOR.email },
            ]);
        expect(incoming.attachments?.every((item) => item.deleted_at === null)).toBe(true);
        expect(putSpy).toHaveBeenCalledTimes(2);
        const row = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: incoming.slug }, select: { id: true, sj_document_required: true, version: true } });
        expect(row).toMatchObject({ sj_document_required: true, version: 1 });
        const keys = (await prisma.qCAttachment.findMany({ where: { incoming_id: row.id }, select: { file_key: true } })).map((file) => file.file_key);
        expect(keys).toHaveLength(2);
        for (const key of keys) expect(key).toMatch(new RegExp(`^qc-attachments/incoming/${row.id}/[0-9a-f-]{36}\\.pdf$`));
        // The audit trail names the uploader for every file (AB2); the arrival and its files commit together.
        const events = await prisma.qCAuditEvent.findMany({ where: { incoming_id: row.id }, select: { event_type: true, actor_email: true } });
        expect(events.map((event) => event.event_type).sort()).toEqual(["ATTACHMENT_ADDED", "ATTACHMENT_ADDED", "INCOMING_CREATED"]);
        expect(events.every((event) => event.actor_email === SYSTEM_ACTOR.email)).toBe(true);
    });

    test("an arrival does not change the PO open quantity or status (BR8, AC14)", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        await incomingService.create(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 60 }] }), SYSTEM_ACTOR);
        expect(await openQuantity(ctx)).toEqual({ open: 100, active: 60 });
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: ctx.po.po_id } });
        expect(po).toMatchObject({ status: "ORDERED", version: 1 });
    });

    test("an arrival without a Surat Jalan file, or with only a Packing List, is refused and stores nothing (AC2, AC3)", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        await expect(incomingService.create(createInput(ctx, { sj_files: [] }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_SJ_DOCUMENT_REQUIRED", statusCode: 400, details: [{ path: ["sj_files"] }] });
        await expect(incomingService.create(createInput(ctx, { sj_files: [], packing_list_files: [pdfFile("packing.pdf")] }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_SJ_DOCUMENT_REQUIRED", statusCode: 400, details: [{ path: ["sj_files"] }] });
        expect(putSpy).not.toHaveBeenCalled();
        expect(await prisma.qCIncoming.count({ where: { po_id: ctx.po.po_id } })).toBe(0);
        expect(await prisma.qCAttachment.count()).toBe(0);
    });

    test("a 60 MB Surat Jalan file is refused with 413, no arrival exists, and the remainder stays (AC4)", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        await expect(incomingService.create(createInput(ctx, { sj_files: [bigPdf("besar.pdf", 60 * 1024 * 1024)] }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "DOCUMENT_FILE_TOO_LARGE", statusCode: 413, details: [{ path: ["sj_files", 0] }] });
        expect(putSpy).not.toHaveBeenCalled();
        expect(await prisma.qCIncoming.count({ where: { po_id: ctx.po.po_id } })).toBe(0);
        expect(await openQuantity(ctx)).toEqual({ open: 100, active: 0 });
    });

    test("a .docx file is refused with a file type error and stores nothing (AC15)", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const docx = new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00])], "sj.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
        await expect(incomingService.create(createInput(ctx, { sj_files: [docx] }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "DOCUMENT_FILE_INVALID", statusCode: 400, details: [{ path: ["sj_files", 0] }] });
        // A packing list file is checked as well: a good Surat Jalan file does not excuse a disguised one.
        // The error names the part and the index inside that part (ui.md → Forms).
        const disguised = new File([new Uint8Array(Buffer.from("MZ not a pdf"))], "packing.pdf", { type: "application/pdf" });
        await expect(incomingService.create(createInput(ctx, { packing_list_files: [pdfFile("ok.pdf", "ok"), disguised] }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "DOCUMENT_FILE_INVALID", statusCode: 400, details: [{ path: ["packing_list_files", 1] }] });
        expect(putSpy).not.toHaveBeenCalled();
        expect(await prisma.qCIncoming.count({ where: { po_id: ctx.po.po_id } })).toBe(0);
    });

    test("more than 5 files, and more than 100 MB in total, are refused before any object is stored (BR9)", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        await expect(incomingService.create(createInput(ctx, {
            sj_files: [pdfFile("1.pdf", "1"), pdfFile("2.pdf", "2"), pdfFile("3.pdf", "3")], packing_list_files: [pdfFile("4.pdf", "4"), pdfFile("5.pdf", "5"), pdfFile("6.pdf", "6")],
        }), SYSTEM_ACTOR)).rejects.toMatchObject({ code: "DOCUMENT_LIMIT_REACHED", statusCode: 400 });
        // Five files of 5 pass the count; two of 40 MB and one of 30 MB pass each file limit but not the 100 MB total.
        await expect(incomingService.create(createInput(ctx, {
            sj_files: [bigPdf("a.pdf", 40 * 1024 * 1024), bigPdf("b.pdf", 40 * 1024 * 1024)], packing_list_files: [bigPdf("c.pdf", 30 * 1024 * 1024)],
        }), SYSTEM_ACTOR)).rejects.toMatchObject({ code: "DOCUMENT_FILE_TOO_LARGE", statusCode: 413 });
        expect(putSpy).not.toHaveBeenCalled();
        expect(await prisma.qCIncoming.count({ where: { po_id: ctx.po.po_id } })).toBe(0);
    });

    test("five files in one save are accepted (BR9)", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const { incoming } = await incomingService.create(createInput(ctx, {
            sj_files: [pdfFile("1.pdf", "1"), pdfFile("2.pdf", "2")], packing_list_files: [pdfFile("3.pdf", "3"), pdfFile("4.pdf", "4"), pdfFile("5.pdf", "5")],
        }), SYSTEM_ACTOR);
        expect(incoming.attachments).toHaveLength(5);
        expect(putSpy).toHaveBeenCalledTimes(5);
    });

    test("a stale PO version or a PO that cannot receive is refused before any object is stored (SF2)", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        await expect(incomingService.create(createInput(ctx, { expected_po_version: 2, packing_list_files: [pdfFile("packing.pdf", "p")] }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "STALE_VERSION", statusCode: 409 });
        expect(putSpy).not.toHaveBeenCalled();
        expect(deleteSpy).not.toHaveBeenCalled();

        await prisma.purchaseOrder.update({ where: { id: ctx.po.po_id }, data: { status: "CANCELLED" } });
        await expect(incomingService.create(createInput(ctx), SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_STATE_INVALID", statusCode: 400 });
        expect(putSpy).not.toHaveBeenCalled();
        expect(await prisma.qCIncoming.count({ where: { po_id: ctx.po.po_id } })).toBe(0);
    });

    test("a forbidden actor is refused before any file is read (SF1)", async () => {
        const ctx = await seedQcContext({ ordered: [100], category: "IMPORT" });
        const sj = pdfFile("sj.pdf", "forbidden");
        const readSpy = spyOn(sj, "arrayBuffer");
        await expect(incomingService.create(createInput(ctx, { sj_files: [sj] }), staffActor([...QC_INCOMING_KEYS, ...LOCAL_PURCHASE_KEYS])))
            .rejects.toMatchObject({ statusCode: 403 });
        expect(readSpy).not.toHaveBeenCalled();
        expect(putSpy).not.toHaveBeenCalled();
        // An unknown PO is refused before any file is read, too.
        const other = pdfFile("sj.pdf", "unknown po");
        const otherSpy = spyOn(other, "arrayBuffer");
        await expect(incomingService.create({ ...createInput(ctx, { sj_files: [other] }), po_slug: "po-unknown" }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 404 });
        expect(otherSpy).not.toHaveBeenCalled();
    });

    test("a failed transaction deletes every stored object and leaves no arrival (BR2)", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        // The early check cannot see the remainder: a first arrival takes all of it, so only the transaction refuses the second.
        await incomingService.create(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 100 }] }), SYSTEM_ACTOR);
        putSpy.mockClear();
        deleteSpy.mockClear();
        await expect(incomingService.create(createInput(ctx, { packing_list_files: [pdfFile("packing.pdf", "p")] }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_QUANTITY_MISMATCH", statusCode: 400 });
        expect(putSpy).toHaveBeenCalledTimes(2);
        expect(deleteSpy).toHaveBeenCalledTimes(2);
        const stored = putSpy.mock.calls.map((call) => call[0]).sort();
        expect(deleteSpy.mock.calls.map((call) => call[0]).sort()).toEqual(stored);
        // Only the first arrival and its one file remain.
        expect(await prisma.qCIncoming.count({ where: { po_id: ctx.po.po_id } })).toBe(1);
        expect(await prisma.qCAttachment.count()).toBe(1);
        expect(await openQuantity(ctx)).toEqual({ open: 100, active: 100 });
    });

    test("a storage failure on one file removes the objects already stored and writes nothing (BR2)", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        putSpy.mockImplementationOnce(async () => {});
        putSpy.mockImplementationOnce(async () => { throw new Error("storage down"); });
        await expect(incomingService.create(createInput(ctx, { packing_list_files: [pdfFile("packing.pdf", "p")] }), SYSTEM_ACTOR)).rejects.toThrow("storage down");
        expect(deleteSpy).toHaveBeenCalledTimes(1);
        expect(deleteSpy.mock.calls[0]?.[0]).toBe(putSpy.mock.calls[0]?.[0]);
        expect(await prisma.qCIncoming.count({ where: { po_id: ctx.po.po_id } })).toBe(0);
        expect(await prisma.qCAttachment.count()).toBe(0);
        putSpy.mockImplementation(async () => {});
    });

    test("a replay with the same files returns the first arrival and stores no object; other file content is a conflict (AB1, T08)", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const input = createInput(ctx, { packing_list_files: [pdfFile("packing.pdf", "p")] });
        const first = await incomingService.create(input, SYSTEM_ACTOR);
        putSpy.mockClear();
        deleteSpy.mockClear();

        // The same key with the same content, in new File objects: the hash covers the content, not the objects.
        const retry = await incomingService.create({ ...input, sj_files: [pdfFile()], packing_list_files: [pdfFile("packing.pdf", "p")] }, SYSTEM_ACTOR);
        expect(retry.replayed).toBe(true);
        expect(retry.incoming).toEqual(first.incoming);
        expect(putSpy).not.toHaveBeenCalled();

        await expect(incomingService.create({ ...input, sj_files: [pdfFile("sj.pdf", "other content")] }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", statusCode: 409 });
        await expect(incomingService.create({ ...input, packing_list_files: [] }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", statusCode: 409 });
        expect(putSpy).not.toHaveBeenCalled();
        expect(await prisma.qCIncoming.count({ where: { po_id: ctx.po.po_id } })).toBe(1);
        expect(await prisma.qCAttachment.count()).toBe(2);
    });

    test("two parallel identical creates make one arrival, one set of files, and keep one set of objects (AB1, T08)", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const input = createInput(ctx, { packing_list_files: [pdfFile("packing.pdf", "p")] });
        const results = await Promise.all([
            incomingService.create({ ...input, sj_files: [pdfFile()], packing_list_files: [pdfFile("packing.pdf", "p")] }, SYSTEM_ACTOR),
            incomingService.create({ ...input, sj_files: [pdfFile()], packing_list_files: [pdfFile("packing.pdf", "p")] }, SYSTEM_ACTOR),
        ]);
        expect(results.filter((result) => result.replayed)).toHaveLength(1);
        expect(results[0].incoming.slug).toBe(results[1].incoming.slug);
        expect(await prisma.qCIncoming.count({ where: { po_id: ctx.po.po_id } })).toBe(1);
        expect(await prisma.qCAttachment.count()).toBe(2);
        // A loser that stored objects removes them; a late retry replays before any put. Two objects stay either way.
        expect(putSpy.mock.calls.length - deleteSpy.mock.calls.length).toBe(2);
    });
});
