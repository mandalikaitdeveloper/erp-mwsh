import { afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { ResponseQCIncomingListSchema, ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import { attachReceiveDocuments } from "../qc.fixture.js";
import { cleanupQcIncoming, createInput, jakartaDate, LOCAL_PURCHASE_KEYS, pdfFile, QC_INCOMING_KEYS, seedQcContext, type QcContext } from "./incoming.fixture.js";
import { auth, BASE, legacyIncoming, receivedIncoming, receiveForm, routeTokens, send, sendReceive, SJ_FIELDS, token } from "./incoming.routes.fixture.js";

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
