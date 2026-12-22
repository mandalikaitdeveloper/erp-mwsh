import { createHash } from "node:crypto";
import { afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { ResponseQCIncomingListSchema, ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import { cleanupRecipientAccounts, seedRecipientAccount } from "../../purchase/po/payment/payment.fixture.js";
import { attachReceiveDocuments } from "../qc.fixture.js";
import { cleanupQcIncoming, createInput, jakartaDate, LOCAL_PURCHASE_KEYS, pdfFile, QC_INCOMING_KEYS, seedQcContext, type QcContext } from "./incoming.fixture.js";
import { auth, BASE, legacyIncoming, receivedIncoming, receiveForm, routeTokens, send, sendReceive, SJ_FIELDS, token } from "./incoming.routes.fixture.js";
import { receiveRequest, seedDirectScenario } from "./incoming.direct.fixture.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { qcRequestHash } from "../../../modules/application/qc/internal/qc.shared.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";

// Q04 Langkah 5: every Incoming route has a validator and a permission (QC-24). The counts and the COUNT corrections are in
// incoming.count.routes.test.ts; the decisions and the sampling plans are in incoming.decision.routes.test.ts.
let tokens: Awaited<ReturnType<typeof routeTokens>>;
beforeAll(async () => {
    tokens = await routeTokens();
});
let ctx: QcContext;
beforeEach(async () => {
    await cleanupQcIncoming();
    ctx = await seedQcContext({ ordered: [100] });
});
afterEach(cleanupQcIncoming);

type IncomingBody = { data: { slug: string; version: number; status: string; items?: Array<{ allocated_qty: number }> } };

describe("POST /qc/incoming (refused since the receipt flow, AB5)", () => {
    test("401 without a token and 403 without qc:incoming:create", async () => {
        expect((await app.request(BASE, { method: "POST", body: JSON.stringify(createInput(ctx)) })).status).toBe(401);
        expect((await app.request(BASE)).status).toBe(401);
        expect((await send(tokens.none, "POST", BASE, createInput(ctx))).status).toBe(403);
        expect((await send(tokens.readOnly, "POST", BASE, createInput(ctx))).status).toBe(403);
        expect(await prisma.qCIncoming.count()).toBe(0);
    });

    test("409 ARRIVAL_VIA_TRACKING for a valid create body, with one activity log row and no incoming; 422 stays for a bad body", async () => {
        const payload = createInput(ctx);
        const refused = await send(tokens.local, "POST", BASE, payload);

        expect(refused.status).toBe(409);
        const refusedBody = await refused.json() as { code?: string; message?: string };
        expect(refusedBody.code).toBe("ARRIVAL_VIA_TRACKING");
        // AC24 (BR10): the refusal names the screen as PO Tracking.
        expect(refusedBody.message).toContain("PO Tracking (Tandai Tiba)");
        expect((await send(tokens.local, "POST", BASE, payload)).status).toBe(409);
        expect(await prisma.qCIncoming.count()).toBe(0);
        expect(await prisma.loggingActivity.count({ where: { description: { contains: ctx.po.po_slug } } })).toBe(2);
        expect((await send(tokens.local, "POST", BASE, { ...payload, idempotency_key: undefined })).status).toBe(422);
    });

});

describe("GET, PATCH, and cancel /qc/incoming", () => {
    test("list and detail need qc:incoming:read; unknown slug is 404", async () => {
        const created = await legacyIncoming(createInput(ctx));
        const list = await app.request(`${BASE}?po_slug=${ctx.po.po_slug}`, { headers: auth(tokens.readOnly) });
        expect(list.status).toBe(200);
        const listBody = await list.json() as { data: { items: Array<{ slug: string }>; total: number } };
        expect(listBody.data.items.map((item) => item.slug)).toEqual([created.data.slug]);
        const detail = await app.request(`${BASE}/${created.data.slug}`, { headers: auth(tokens.readOnly) });
        expect(detail.status).toBe(200);
        expect(ResponseQCIncomingSchema.safeParse(((await detail.json()) as IncomingBody).data).success).toBe(true);
        expect((await app.request(`${BASE}/${created.data.slug}`, { headers: auth(tokens.none) })).status).toBe(403);
        expect((await app.request(`${BASE}/qci-unknown`, { headers: auth(tokens.local) })).status).toBe(404);
        expect((await app.request(`${BASE}?take=501`, { headers: auth(tokens.local) })).status).toBe(422);
    });

    test("qc/incoming-item AC11, AB1, AB2: the list answers item names and no full items or lots; 401 anonymous, 403 without the read key", async () => {
        await prisma.purchaseOrderItem.update({ where: { id: ctx.po.po_item_ids[0]! }, data: { rm_name_snapshot: "Kemasan Uji" } });
        const created = await legacyIncoming(createInput(ctx));
        const path = `${BASE}?po_slug=${ctx.po.po_slug}`;

        expect((await app.request(path)).status).toBe(401);
        expect((await app.request(path, { headers: auth(tokens.none) })).status).toBe(403);
        const res = await app.request(path, { headers: auth(tokens.readOnly) });

        expect(res.status).toBe(200);
        const body = await res.json() as { data: unknown };
        const parsed = ResponseQCIncomingListSchema.safeParse(body.data);
        expect(parsed.success).toBe(true);
        const [row] = parsed.data!.items;
        expect(row!.item_previews).toEqual([{ slug: created.data.items![0]!.slug, name: "Kemasan Uji" }]);
        const raw = (body.data as { items: Array<Record<string, unknown>> }).items[0]!;
        expect(raw).not.toHaveProperty("items");
        expect(raw).not.toHaveProperty("timeline");
        expect(raw).not.toHaveProperty("attachments");
        for (const preview of raw["item_previews"] as Array<Record<string, unknown>>) expect(Object.keys(preview).sort()).toEqual(["name", "slug"]);
        const byNumber = await app.request(`${BASE}?search=${created.data.incoming_number}`, { headers: auth(tokens.readOnly) });
        expect(((await byNumber.json()) as { data: { items: Array<{ slug: string }> } }).data.items.map((item) => item.slug)).toEqual([created.data.slug]);
        expect((await app.request(`${BASE}?page=0`, { headers: auth(tokens.readOnly) })).status).toBe(422);
    });

    test("list take: 500 is accepted, 501 is 422, and no take answers 25 (ADR 0026)", async () => {
        await legacyIncoming(createInput(ctx));
        const take = async (search: string) => app.request(`${BASE}${search}`, { headers: auth(tokens.local) });
        const max = await take("?take=500");
        expect(max.status).toBe(200);
        expect(((await max.json()) as { data: { take: number } }).data.take).toBe(500);
        const over = await take("?take=501");
        expect(over.status).toBe(422);
        expect(((await over.json()) as { code: string }).code).toBe("VALIDATION_ERROR");
        expect(((await (await take("")).json()) as { data: { take: number } }).data.take).toBe(25);
    });

    test("PATCH edits before receive and cancel releases the allocation", async () => {
        const created = await legacyIncoming(createInput(ctx));
        const slug = created.data.slug;
        expect((await send(tokens.readOnly, "PATCH", `${BASE}/${slug}`, { expected_version: 1, idempotency_key: crypto.randomUUID(), notes: "x" })).status).toBe(403);
        const edited = await send(tokens.local, "PATCH", `${BASE}/${slug}`, {
            expected_version: 1, idempotency_key: crypto.randomUUID(), items: [{ po_item_slug: ctx.po.po_item_slugs[0], sj_qty: 40 }],
        });
        expect(edited.status).toBe(200);
        expect(((await edited.json()) as IncomingBody).data.items?.[0]?.allocated_qty).toBe(40);
        expect((await send(tokens.local, "PATCH", `${BASE}/${slug}`, { expected_version: 2, idempotency_key: crypto.randomUUID(), status: "CANCELLED" })).status).toBe(422);

        expect((await send(tokens.local, "POST", `${BASE}/${slug}/cancel`, { expected_version: 2, idempotency_key: crypto.randomUUID() })).status).toBe(422);
        const cancelKey = crypto.randomUUID();
        const cancelled = await send(tokens.local, "POST", `${BASE}/${slug}/cancel`, { expected_version: 2, idempotency_key: cancelKey, reason: "Batal" });
        expect(cancelled.status).toBe(200);
        expect(((await cancelled.json()) as IncomingBody).data.status).toBe("CANCELLED");
        const replay = await send(tokens.local, "POST", `${BASE}/${slug}/cancel`, { expected_version: 2, idempotency_key: cancelKey, reason: "Batal" });
        expect(replay.status).toBe(200);
        expect(await prisma.loggingActivity.count({ where: { description: { contains: `Cancelled QC Incoming` } } })).toBe(1);
    });
});

describe("POST /qc/incoming/:slug/receive", () => {
    test("needs qc:incoming:receive; 201 once, 200 on retry, 422 on create-only fields or a missing received_on", async () => {
        const created = await legacyIncoming(createInput(ctx));
        const path = `${BASE}/${created.data.slug}/receive`;
        const payload = {
            expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
            items: [{ po_item_slug: ctx.po.po_item_slugs[0], received_qty: 60, supplier_batch: "B-ROUTE" }],
        };
        expect((await app.request(path, { method: "POST", body: receiveForm(payload) })).status).toBe(401);
        const noReceive = await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCreate, ...LOCAL_PURCHASE_KEYS]);
        expect((await sendReceive(noReceive, path, payload)).status).toBe(403);
        expect((await sendReceive(tokens.local, path, { ...payload, received_on: undefined })).status).toBe(422);
        expect((await sendReceive(tokens.local, path, { ...payload, items: [{ po_item_slug: ctx.po.po_item_slugs[0], received_qty: 60, sj_qty: 60 }] })).status).toBe(422);
        expect((await sendReceive(tokens.local, path, { ...payload, items: [{ po_item_slug: ctx.po.po_item_slugs[0], received_qty: 0 }] })).status).toBe(422);
        // final-decision AB9: lines that do not add up to the received quantity, and the same lines in a request of 100 items (S22).
        const boxed = (received_qty: number) => ({ po_item_slug: ctx.po.po_item_slugs[0], received_qty, packing_lines: [{ box_count: 3, box_content_qty: 20 }] });
        const wrong = await sendReceive(tokens.local, path, { ...payload, items: [boxed(61)] });
        expect(wrong.status).toBe(422);
        expect(JSON.stringify(await wrong.json())).toContain("packing_lines");
        const lines = Array.from({ length: 20 }, () => ({ box_count: 100_000, box_content_qty: 123_456.78 }));
        const large = await sendReceive(tokens.local, path, { ...payload, items: Array.from({ length: 100 }, (_row, index) => ({ po_item_slug: `po-item-${"x".repeat(40)}-${index}`, received_qty: 1, packing_lines: lines })) });
        expect(JSON.stringify(await large.json())).not.toContain("payload terlalu besar");

        const first = await sendReceive(tokens.local, path, payload);
        expect(first.status).toBe(201);
        const body = await first.json() as IncomingBody;
        expect(ResponseQCIncomingSchema.safeParse(body.data).success).toBe(true);
        expect(body.data.status).toBe("QUANTITY_CHECK");
        const retry = await sendReceive(tokens.local, path, payload);
        expect(retry.status).toBe(200);
        expect(await prisma.loggingActivity.count({ where: { description: { contains: `Received QC Incoming` } } })).toBe(1);
        expect(await prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } })).toBe(1);
    });

    test("T26: 401 without a token, 403 without qc:incoming:receive, 422 for a file in an unknown part, and 400 for a JSON body", async () => {
        const created = await legacyIncoming(createInput(ctx));
        const path = `${BASE}/${created.data.slug}/receive`;
        const payload = {
            expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
            items: [{ po_item_slug: ctx.po.po_item_slugs[0], received_qty: 60 }],
        };
        expect((await app.request(path, { method: "POST", body: receiveForm(payload) })).status).toBe(401);
        const noReceive = await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCreate, ...LOCAL_PURCHASE_KEYS]);
        expect((await sendReceive(noReceive, path, payload)).status).toBe(403);
        const unknownPart = receiveForm(payload);
        unknownPart.append("lainnya", pdfFile("lain.pdf"));
        expect((await app.request(path, { method: "POST", headers: auth(tokens.local), body: unknownPart })).status).toBe(422);
        expect((await send(tokens.local, "POST", path, { ...payload, ...SJ_FIELDS })).status).toBe(400);
        expect((await sendReceive(tokens.local, path, payload)).status).toBe(201);
    });

    test("AC9: an SJ file with an empty SJ number is refused with a field error on sj_number, and nothing is received", async () => {
        const created = await legacyIncoming(createInput(ctx));
        const path = `${BASE}/${created.data.slug}/receive`;
        const payload = {
            expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
            items: [{ po_item_slug: ctx.po.po_item_slugs[0], received_qty: 60 }],
        };

        const response = await sendReceive(tokens.local, path, { ...payload, sj_number: "" });

        expect(response.status).toBe(422);
        const error = await response.json() as { details: Array<{ path: unknown[] }> };
        expect(error.details.some((detail) => detail.path[0] === "sj_number")).toBe(true);
        const stored = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: created.data.slug }, select: { status: true } });
        expect(stored.status).toBe("AWAITING_RECEIPT");
    });

    test("AC11: an Incoming with a stored SJ-01 file and SJ date 2026-12-08 receives with the same SJ data and no new file (BR4)", async () => {
        const created = await legacyIncoming(createInput(ctx, { sj_number: "SJ-01", sj_date: "2026-12-08" }));
        await attachReceiveDocuments(created.data.slug);
        const path = `${BASE}/${created.data.slug}/receive`;
        const payload = {
            expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: "2026-12-08",
            sj_number: "SJ-01", sj_date: "2026-12-08", items: [{ po_item_slug: ctx.po.po_item_slugs[0], received_qty: 60 }],
        };
        const attachmentsBefore = await prisma.qCAttachment.count({ where: { incoming: { slug: created.data.slug } } });

        const response = await sendReceive(tokens.local, path, payload, []);

        expect(response.status).toBe(201);
        expect(await prisma.qCAttachment.count({ where: { incoming: { slug: created.data.slug } } })).toBe(attachmentsBefore);
        const stored = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: created.data.slug }, select: { sj_number: true, status: true } });
        expect(stored).toEqual({ sj_number: "SJ-01", status: "QUANTITY_CHECK" });
    });

    test("AC32, AC33: a receive without a Packing List answers 400 QC_PACKING_LIST_REQUIRED; without the Surat Jalan it answers 400 QC_SJ_REQUIRED", async () => {
        const created = await legacyIncoming(createInput(ctx));
        const path = `${BASE}/${created.data.slug}/receive`;
        const payload = {
            expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
            items: [{ po_item_slug: ctx.po.po_item_slugs[0], received_qty: 60 }],
        };

        const noFile = await sendReceive(tokens.local, path, payload, []);
        expect(noFile.status).toBe(400);
        expect(await noFile.json()).toMatchObject({ code: "QC_PACKING_LIST_REQUIRED", details: [{ path: ["packing_list_files"] }] });
        const stored = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: created.data.slug }, select: { status: true } });
        expect(stored.status).toBe("AWAITING_RECEIPT");

        const noSj = await sendReceive(tokens.local, path, payload, [pdfFile()]);
        expect(noSj.status).toBe(400);
        expect(await noSj.json()).toMatchObject({ code: "QC_SJ_REQUIRED", details: [{ path: ["sj_files"] }] });
        // The stored number and date count, so the request needs the files only.
        expect((await sendReceive(tokens.local, path, { ...payload, sj_number: undefined, sj_date: undefined })).status).toBe(201);
    });

    test("AB4: a receive by an actor without the PO category receive grant answers 403 and stores no file", async () => {
        const created = await legacyIncoming(createInput(ctx));
        const path = `${BASE}/${created.data.slug}/receive`;
        const actor = await token([...QC_INCOMING_KEYS, PERMISSIONS.purchase.localRead]);
        const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
        putSpy.mockClear();
        const payload = {
            expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
            items: [{ po_item_slug: ctx.po.po_item_slugs[0], received_qty: 60 }],
        };

        const response = await sendReceive(actor, path, payload);

        expect(response.status).toBe(403);
        expect(putSpy).not.toHaveBeenCalled();
        const stored = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: created.data.slug }, select: { status: true } });
        expect(stored.status).toBe("AWAITING_RECEIPT");
    });

    test("AB6: a 60 MB PDF answers 413 DOCUMENT_FILE_TOO_LARGE, and a .docx answers 400 DOCUMENT_FILE_INVALID; no receive", async () => {
        const created = await legacyIncoming(createInput(ctx));
        const path = `${BASE}/${created.data.slug}/receive`;
        const payload = {
            expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
            items: [{ po_item_slug: ctx.po.po_item_slugs[0], received_qty: 60 }],
        };
        const big = new File([new Uint8Array(60 * 1024 * 1024)], "besar.pdf", { type: "application/pdf" });
        const docx = new File([new Uint8Array(Buffer.from("PK\u0003\u0004 surat"))], "surat.docx", {
            type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        });

        const large = await sendReceive(tokens.local, path, payload, [big]);
        expect(large.status).toBe(413);
        expect((await large.json() as { code?: string }).code).toBe("DOCUMENT_FILE_TOO_LARGE");
        const wrongType = await sendReceive(tokens.local, path, payload, [docx]);
        expect(wrongType.status).toBe(400);
        expect((await wrongType.json() as { code?: string }).code).toBe("DOCUMENT_FILE_INVALID");
        const stored = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: created.data.slug }, select: { status: true } });
        expect(stored.status).toBe("AWAITING_RECEIPT");
    });
});

// receive-quantity-difference BR1-BR3, BR6: the reference of a legacy Incoming is its allocation (100 here).
describe("POST /qc/incoming/:slug/receive with a quantity difference", () => {
    type ErrorBody = { code?: string; message?: string; details?: { items?: unknown[] } };
    const REASON = "Supplier kirim lebih";
    const incomingOf100 = async (target: QcContext = ctx) =>
        (await legacyIncoming(createInput(target, { items: target.po.po_item_slugs.map((slug, index) => ({ po_item_slug: slug, sj_qty: index === 0 ? 100 : 50 })) }))).data;
    const receiveBody = (rows: Array<Record<string, unknown>>, idempotency_key: string = crypto.randomUUID()) => ({
        expected_version: 1, expected_po_version: 1, idempotency_key, received_on: jakartaDate(), items: rows,
    });
    const itemA = (received_qty: number, extra: Record<string, unknown> = {}) => ({ po_item_slug: ctx.po.po_item_slugs[0], received_qty, ...extra });
    const receiptCount = () => prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } });

    test("AC2, AC5: 105 without a reason answers 400 with the reason message; 110 with a reason and no confirmation saves", async () => {
        const path = `${BASE}/${(await incomingOf100()).slug}/receive`;

        const refused = await sendReceive(tokens.local, path, receiveBody([itemA(105)]));
        expect(refused.status).toBe(400);
        expect(await refused.json() as ErrorBody).toMatchObject({ code: "QC_QUANTITY_MISMATCH", message: `Alasan kelebihan terima wajib diisi untuk item PO ${ctx.po.po_item_slugs[0]}` });
        expect(await receiptCount()).toBe(0);

        expect((await sendReceive(tokens.local, path, receiveBody([itemA(110, { over_receipt_reason: REASON })]))).status).toBe(201);
    });

    test("AC3: 80 without a reason saves 80", async () => {
        const path = `${BASE}/${(await incomingOf100()).slug}/receive`;

        expect((await sendReceive(tokens.local, path, receiveBody([itemA(80)]))).status).toBe(201);

        expect((await prisma.purchaseReceiptItem.findFirstOrThrow({ where: { po_id: ctx.po.po_id } })).qty.toNumber()).toBe(80);
    });

    test("AC4, AC1: 125 with a reason answers 422 with both quantities and writes nothing; with the confirmation it saves 125 HOLD", async () => {
        const path = `${BASE}/${(await incomingOf100()).slug}/receive`;

        const refused = await sendReceive(tokens.local, path, receiveBody([itemA(125, { over_receipt_reason: REASON })]));
        expect(refused.status).toBe(422);
        expect(await refused.json() as ErrorBody).toMatchObject({
            code: "QC_RECEIVE_CONFIRMATION_REQUIRED", message: "Jumlah diterima lebih dari 110% jumlah dikirim. Konfirmasi dulu, lalu simpan lagi.",
            details: { items: [{ po_item_slug: ctx.po.po_item_slugs[0], reference_qty: 100, received_qty: 125 }] },
        });
        expect(await receiptCount()).toBe(0);

        const saved = await sendReceive(tokens.local, path, receiveBody([itemA(125, { over_receipt_reason: REASON, confirm_over_tolerance: true })]));
        expect(saved.status).toBe(201);
        const lot = await prisma.qCLot.findFirstOrThrow({ where: { po_item_id: ctx.po.po_item_ids[0]! }, select: { received_qty: true, hold_qty: true } });
        expect([lot.received_qty.toNumber(), lot.hold_qty.toNumber()]).toEqual([125, 125]);
    });

    test("AB2: the confirmation never replaces the reason, with or without the flag", async () => {
        const path = `${BASE}/${(await incomingOf100()).slug}/receive`;

        for (const extra of [{ confirm_over_tolerance: true }, {}]) {
            const refused = await sendReceive(tokens.local, path, receiveBody([itemA(125, extra)]));
            expect(refused.status).toBe(400);
            expect(((await refused.json()) as ErrorBody).code).toBe("QC_QUANTITY_MISMATCH");
        }
        expect(await receiptCount()).toBe(0);
    });

    test("BR2: two confirmed batches of 60 and 65 need the reason on both rows", async () => {
        const path = `${BASE}/${(await incomingOf100()).slug}/receive`;
        const batch = (received_qty: number, supplier_batch: string, reason?: string) =>
            itemA(received_qty, { supplier_batch, confirm_over_tolerance: true, ...(reason && { over_receipt_reason: reason }) });

        for (const rows of [[batch(60, "B-1", REASON), batch(65, "B-2")], [batch(60, "B-1"), batch(65, "B-2", REASON)]]) {
            const refused = await sendReceive(tokens.local, path, receiveBody(rows));
            expect(refused.status).toBe(400);
            expect(((await refused.json()) as ErrorBody).code).toBe("QC_QUANTITY_MISMATCH");
        }
        expect(await receiptCount()).toBe(0);
        expect(await prisma.stockMovement.count({ where: { entity_id: ctx.po.rm_ids[0]! } })).toBe(0);
        expect(await prisma.notification.count({ where: { po_id: ctx.po.po_id } })).toBe(0);
    });

    test("AC17: two batches of 60 and 65 need the confirmation on both rows", async () => {
        const path = `${BASE}/${(await incomingOf100()).slug}/receive`;
        const batch = (received_qty: number, supplier_batch: string, confirm: boolean) =>
            itemA(received_qty, { supplier_batch, over_receipt_reason: REASON, ...(confirm && { confirm_over_tolerance: true }) });

        const refused = await sendReceive(tokens.local, path, receiveBody([batch(60, "B-1", true), batch(65, "B-2", false)]));
        expect(refused.status).toBe(422);
        expect(((await refused.json()) as ErrorBody).code).toBe("QC_RECEIVE_CONFIRMATION_REQUIRED");
        expect(await receiptCount()).toBe(0);

        expect((await sendReceive(tokens.local, path, receiveBody([batch(60, "B-1", true), batch(65, "B-2", true)]))).status).toBe(201);
    });

    test("AC27: two items above 110% without confirmations answer one 422 that lists both", async () => {
        await cleanupQcIncoming();
        ctx = await seedQcContext({ ordered: [100, 50] });
        const path = `${BASE}/${(await incomingOf100()).slug}/receive`;

        const refused = await sendReceive(tokens.local, path, receiveBody([
            itemA(125, { over_receipt_reason: REASON }), { po_item_slug: ctx.po.po_item_slugs[1], received_qty: 60, over_receipt_reason: REASON },
        ]));

        expect(refused.status).toBe(422);
        // The order of the Incoming items is not part of AC27; both items are listed once.
        const listed = ((await refused.json()) as ErrorBody).details?.items as Array<{ po_item_slug: string }> | undefined;
        expect(listed).toHaveLength(2);
        expect(listed).toEqual(expect.arrayContaining([
            { po_item_slug: ctx.po.po_item_slugs[0], reference_qty: 100, received_qty: 125 },
            { po_item_slug: ctx.po.po_item_slugs[1], reference_qty: 50, received_qty: 60 },
        ]));
        expect(await receiptCount()).toBe(0);
    });

    test("AC18, N2: a key keeps its old hash without the flag or with false, and another confirmation answers 409", async () => {
        const slug = (await incomingOf100()).slug;
        const path = `${BASE}/${slug}/receive`;
        const key = crypto.randomUUID();
        // The request of an old client: no confirm_over_tolerance, so its hash is the hash of the code before this change.
        const old = receiveBody([itemA(110, { over_receipt_reason: REASON })], key);
        // N2: the request hash of the code before T10, from a hand-written payload, not from the changed item helper.
        // sendReceive adds SJ_FIELDS, one Surat Jalan PDF ("sj"), and one Packing List PDF; their hash part is unchanged by T10.
        const pdf = (name: string, variant: string) => {
            const bytes = Buffer.from(`%PDF-1.7\n1 0 obj\n<<>>\nendobj\n${variant}`);
            return { original_name: name, mime_type: "application/pdf", size_bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
        };
        const beforeT10 = qcRequestHash({
            slug, expected_version: 1, expected_po_version: 1, received_on: old.received_on, notes: null,
            items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, received_qty: "110.00", over_receipt_reason: REASON, supplier_batch: null }],
            sj_number: SJ_FIELDS.sj_number, sj_date: SJ_FIELDS.sj_date,
            sj_files: [{ kind: "PACKING_LIST", ...pdf("sj.pdf", "") }, { kind: "SURAT_JALAN", ...pdf("sj.pdf", "sj") }],
        });

        expect((await sendReceive(tokens.local, path, old)).status).toBe(201);
        const event = await prisma.qCAuditEvent.findFirstOrThrow({ where: { idempotency_key: key }, select: { request_hash: true } });
        expect(event.request_hash).toBe(beforeT10);
        expect((await sendReceive(tokens.local, path, old)).status).toBe(200);
        expect((await sendReceive(tokens.local, path, receiveBody([itemA(110, { over_receipt_reason: REASON, confirm_over_tolerance: false })], key))).status).toBe(200);
        const conflict = await sendReceive(tokens.local, path, receiveBody([itemA(110, { over_receipt_reason: REASON, confirm_over_tolerance: true })], key));
        expect(conflict.status).toBe(409);
        expect(((await conflict.json()) as ErrorBody).code).toBe("IDEMPOTENCY_CONFLICT");
        expect(await receiptCount()).toBe(1);
    });

    test("AC18: a key saved with the confirmation answers 409 for the same request without it", async () => {
        const path = `${BASE}/${(await incomingOf100()).slug}/receive`;
        const key = crypto.randomUUID();
        const recipient = await seedRecipientAccount("qc-route-ntf", "r1", ["purchase:tracking:read", "purchase:po:local:read"], { user: "active" });
        try {
            const effects = async () => [
                await receiptCount(),
                await prisma.stockMovement.count({ where: { entity_id: ctx.po.rm_ids[0]! } }),
                await prisma.notification.count({ where: { account_id: recipient.id, type: "QC_RECEIVE_DIFFERENCE" } }),
            ];
            expect((await sendReceive(tokens.local, path, receiveBody([itemA(125, { over_receipt_reason: REASON, confirm_over_tolerance: true })], key))).status).toBe(201);
            expect(await effects()).toEqual([1, 1, 1]);

            const conflict = await sendReceive(tokens.local, path, receiveBody([itemA(125, { over_receipt_reason: REASON })], key));

            expect(conflict.status).toBe(409);
            expect(((await conflict.json()) as ErrorBody).code).toBe("IDEMPOTENCY_CONFLICT");
            expect(await effects()).toEqual([1, 1, 1]);
        } finally {
            await cleanupRecipientAccounts("qc-route-ntf");
        }
    });

    test("AC12, AB1, N10: a serial replay answers 201 then 200 with the same receipt and replayed; two parallel requests give one effect", async () => {
        const recipient = await seedRecipientAccount("qc-route-ntf", "r1", ["purchase:tracking:read", "purchase:po:local:read"], { user: "active" });
        try {
            const effects = async () => [
                await receiptCount(),
                await prisma.stockMovement.count({ where: { reason: { startsWith: "QC receive" }, entity_id: ctx.po.rm_ids[0]! } }),
                await prisma.notification.count({ where: { account_id: recipient.id, type: "QC_RECEIVE_DIFFERENCE" } }),
            ];
            type ReceiveBody = { data: { receipt?: { slug: string } | null; replayed: boolean } };
            const serialPath = `${BASE}/${(await incomingOf100()).slug}/receive`;
            // AC6: 125 against 100 with the reason and the confirmation.
            const serial = receiveBody([itemA(125, { over_receipt_reason: REASON, confirm_over_tolerance: true })]);

            const first = await sendReceive(tokens.local, serialPath, serial);
            const second = await sendReceive(tokens.local, serialPath, serial);

            expect([first.status, second.status]).toEqual([201, 200]);
            const [firstBody, secondBody] = [await first.json() as ReceiveBody, await second.json() as ReceiveBody];
            expect([firstBody.data.replayed, secondBody.data.replayed]).toEqual([false, true]);
            expect(firstBody.data.receipt?.slug).toEqual(expect.any(String));
            expect(secondBody.data.receipt?.slug).toBe(firstBody.data.receipt?.slug);
            expect(await effects()).toEqual([1, 1, 1]);

            await cleanupQcIncoming();
            ctx = await seedQcContext({ ordered: [100] });
            const parallelPath = `${BASE}/${(await incomingOf100()).slug}/receive`;
            const parallel = receiveBody([itemA(80)]);
            const answers = await Promise.all([1, 2].map(() => sendReceive(tokens.local, parallelPath, parallel)));

            expect(answers.map((answer) => answer.status).sort()).toEqual([200, 201]);
            expect(await effects()).toEqual([1, 1, 1]);
        } finally {
            await cleanupQcIncoming();
            await cleanupRecipientAccounts("qc-route-ntf");
        }
    });

    test("AC24: a quantity above 1.000.000.000 is refused by the schema (the FG whole-number rule: incoming.direct-receive.test.ts)", async () => {
        const path = `${BASE}/${(await incomingOf100()).slug}/receive`;

        const refused = await sendReceive(tokens.local, path, receiveBody([itemA(1_000_000_001, { over_receipt_reason: REASON, confirm_over_tolerance: true })]));

        expect(refused.status).toBe(422);
        expect(((await refused.json()) as ErrorBody).code).toBe("VALIDATION_ERROR");
        expect(await receiptCount()).toBe(0);
    });

    test("AC24: an FG row of 12,5 Pcs answers 422 QC_FG_QTY_NOT_WHOLE with no receipt and no stock posting", async () => {
        const s = await seedDirectScenario();

        const refused = await sendReceive(tokens.local, `${BASE}/${s.incoming.slug}/receive`, receiveRequest(s, [{ index: 0, qty: 60 }, { index: 1, qty: 12.5 }]));

        expect(refused.status).toBe(422);
        expect(((await refused.json()) as ErrorBody).code).toBe("QC_FG_QTY_NOT_WHOLE");
        expect(await prisma.purchaseReceipt.count({ where: { po_id: s.po.po_id } })).toBe(0);
        expect(await prisma.stockMovement.count({ where: { entity_id: { in: s.po.rm_ids } } })).toBe(0);
    });

    test("T08: one idempotency key of two actors saves two receives (the key scope is per actor)", async () => {
        const key = crypto.randomUUID();
        const firstPath = `${BASE}/${(await incomingOf100()).slug}/receive`;
        const other = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "staff", perms: [...QC_INCOMING_KEYS, ...LOCAL_PURCHASE_KEYS], is_system: false, email: "superadmin@test.local" });
        const otherCtx = await seedQcContext({ ordered: [100] });
        const second = await incomingOf100(otherCtx);

        const answers = [
            await sendReceive(tokens.local, firstPath, receiveBody([itemA(100)], key)),
            await sendReceive(other, `${BASE}/${second.slug}/receive`, receiveBody([{ po_item_slug: otherCtx.po.po_item_slugs[0], received_qty: 100 }], key)),
        ];

        expect(answers.map((answer) => answer.status)).toEqual([201, 201]);
        expect(await prisma.purchaseReceipt.count({ where: { po_id: { in: [ctx.po.po_id, otherCtx.po.po_id] } } })).toBe(2);
    });
});

describe("Purchase category read on Incoming mutations (code-be r1 F3)", () => {
    // Every QC operation key plus the category receive and reverse keys, but not the category read key.
    const noCategoryRead = () => token([...QC_INCOMING_KEYS, PERMISSIONS.purchase.localReceive, PERMISSIONS.purchase.localReverse]);

    test("edit, cancel, and receive return 403 without the category read key", async () => {
        const actor = await noCategoryRead();
        const created = await legacyIncoming(createInput(ctx));

        const slug = created.data.slug;
        expect((await send(actor, "PATCH", `${BASE}/${slug}`, { expected_version: 1, idempotency_key: crypto.randomUUID(), notes: "x" })).status).toBe(403);
        expect((await send(actor, "POST", `${BASE}/${slug}/cancel`, { expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Batal" })).status).toBe(403);
        expect((await sendReceive(actor, `${BASE}/${slug}/receive`, {
            expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
            items: [{ po_item_slug: ctx.po.po_item_slugs[0], received_qty: 60 }],
        })).status).toBe(403);
        const after = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug }, select: { status: true, version: true } });
        expect(after).toEqual({ status: "AWAITING_RECEIPT", version: 1 });
    });

    test("a RECEIVE correction returns 403 without the category read key", async () => {
        const received = await receivedIncoming(ctx, tokens.local);

        expect((await send(await noCategoryRead(), "POST", `${BASE}/${received.slug}/corrections`, {
            expected_version: received.version, expected_po_version: received.po.version, idempotency_key: crypto.randomUUID(),
            correction_kind: "RECEIVE", source_event_slug: received.items![0]!.lots[0]!.slug, reason: "Salah PO",
        })).status).toBe(403);
        expect(await prisma.qCIncomingCorrection.count({ where: { incoming: { slug: received.slug } } })).toBe(0);
    });
});
