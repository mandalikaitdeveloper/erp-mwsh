import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, setSystemTime, spyOn, test } from "bun:test";
import type { Client } from "pg";
import {
    QC_INCOMING_RECEIVE_PAYLOAD_FIELD,
    QC_INCOMING_RECEIVE_SJ_FILES_FIELD,
    ResponseQCIncomingSamplingPlansSchema,
    ResponseQCIncomingSchema,
    type ResponseQCIncomingSamplingPlansDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as s3Lib from "../../../lib/s3.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { seedItemQcContext, shipToQc, type ItemQcContext } from "../qc-item.fixture.js";
import { cleanupDirectScenario } from "./incoming.direct.fixture.js";
import { createInput, fakeS3Storage, jakartaDate, LOCAL_PURCHASE_KEYS, pdfFile, QC_INCOMING_KEYS } from "./incoming.fixture.js";
import {
    commitArchive,
    commitDefaultMove,
    countedLot,
    decisionRequestOf,
    decisionStateOf,
    planKeysOf,
    publishNamedVersion,
    publishPlanVersion,
    seedPlanIncoming,
    type SeededPlanIncoming,
} from "./incoming.sampling-plan.fixture.js";
import { commitTemplateDraft, commitTemplateVersion, connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";

// Q04 Langkah 5: every Incoming route has a validator and a permission (QC-24).
const BASE = "/api/app/qc/incoming";
const ALL_PERMS = getAllPermissions().map((permission) => permission.key);
const tokens = { super: "", none: "", readOnly: "", createNoCategory: "", local: "" };
const token = (perms: string[], is_system = false, sub = TEST_STAFF_ID) =>
    encryptAccess({ sub, role: is_system ? "superadmin" : "staff", perms, is_system, email: is_system ? "superadmin@test.local" : "staff@test.local" });

beforeAll(async () => {
    tokens.super = await token(ALL_PERMS, true, TEST_SUPERADMIN_ID);
    tokens.none = await token([]);
    tokens.readOnly = await token([PERMISSIONS.qc.incomingRead, ...LOCAL_PURCHASE_KEYS]);
    tokens.createNoCategory = await token(QC_INCOMING_KEYS);
    tokens.local = await token([...QC_INCOMING_KEYS, ...LOCAL_PURCHASE_KEYS]);
});
// S4-2b T13: the routes on an item incoming at the QC Warehouse Q (a shipment save made it, BR28). The success paths of the LEGACY
// PATCH and cancel retire with their rule (BR8, BR10 shipment-arrival: a linked incoming answers 409 INCOMING_FROM_SHIPMENT, proved
// in `incoming.shipment-guard.test.ts`); their 403 and 422 cases stay here.
let ctx: ItemQcContext;
beforeEach(async () => {
    await cleanupDirectScenario();
    fakeS3Storage();
    ctx = await seedItemQcContext({ ordered: [100] });
});
afterEach(cleanupDirectScenario);

const json = (t: string) => ({ Authorization: `Bearer ${t}`, "content-type": "application/json" });
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const send = (t: string, method: string, path: string, payload: Record<string, unknown>) =>
    app.request(path, { method, headers: json(t), body: JSON.stringify(payload) });
type IncomingBody = { data: { slug: string; version: number; status: string; items?: Array<{ allocated_qty: number }> } };

/**
 * An item incoming for the suites below: one shipment save of the PO line (the route refuses a create, AB5). The shipped quantity
 * and the SJ data follow the old create body; the shipment has its Surat Jalan file, so the receive needs no new file (BR4).
 */
const itemIncoming = async (input: ReturnType<typeof createInput>, options: { packingListOnly?: boolean } = {}): Promise<IncomingBody> => {
    const quantity = input.items.reduce((sum, item) => sum + item.sj_qty, 0);
    // A Packing List only save has no Surat Jalan file and no SJ data (BR1): the receive must bring the SJ file.
    const incoming = options.packingListOnly
        ? await shipToQc(ctx, quantity, { sj_number: null, sj_date: null, fileInput: { sj_files: [], packing_list_files: [pdfFile("pl.pdf")] } })
        : await shipToQc(ctx, quantity, { sj_number: input.sj_number, sj_date: input.sj_date });
    return { data: incoming };
};

// T26: the receive route is multipart (api.md → Receive request). Part `payload` holds the JSON fields, `sj_files` the files.
const SJ_FIELDS = { sj_number: "SJ-ROUTE-01", sj_date: jakartaDate() };
const receiveForm = (payload: Record<string, unknown>, files: File[] = [pdfFile()]): FormData => {
    // A test file that restored its own spies still stores its files without S3 (same as arrivalFiles).
    fakeS3Storage();
    const form = new FormData();
    form.append(QC_INCOMING_RECEIVE_PAYLOAD_FIELD, JSON.stringify({ ...SJ_FIELDS, ...payload }));
    for (const file of files) form.append(QC_INCOMING_RECEIVE_SJ_FILES_FIELD, file);
    return form;
};
const sendReceive = (t: string, path: string, payload: Record<string, unknown>, files?: File[]) =>
    app.request(path, { method: "POST", headers: auth(t), body: receiveForm(payload, files) });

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
        const created = await itemIncoming(createInput(ctx));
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

    test("list take: 500 is accepted, 501 is 422, and no take answers 25 (ADR 0026)", async () => {
        await itemIncoming(createInput(ctx));
        const take = async (search: string) => app.request(`${BASE}${search}`, { headers: auth(tokens.local) });
        const max = await take("?take=500");
        expect(max.status).toBe(200);
        expect(((await max.json()) as { data: { take: number } }).data.take).toBe(500);
        const over = await take("?take=501");
        expect(over.status).toBe(422);
        expect(((await over.json()) as { code: string }).code).toBe("VALIDATION_ERROR");
        expect(((await (await take("")).json()) as { data: { take: number } }).data.take).toBe(25);
    });

    test("PATCH is 403 for a read-only token and 422 for a bad body; the PATCH and the cancel of a shipment-linked incoming answer 409 INCOMING_FROM_SHIPMENT", async () => {
        const created = await itemIncoming(createInput(ctx));
        const slug = created.data.slug;
        expect((await send(tokens.readOnly, "PATCH", `${BASE}/${slug}`, { expected_version: 1, idempotency_key: crypto.randomUUID(), notes: "x" })).status).toBe(403);
        expect((await send(tokens.local, "PATCH", `${BASE}/${slug}`, { expected_version: 2, idempotency_key: crypto.randomUUID(), status: "CANCELLED" })).status).toBe(422);
        expect((await send(tokens.local, "POST", `${BASE}/${slug}/cancel`, { expected_version: 1, idempotency_key: crypto.randomUUID() })).status).toBe(422);

        const edited = await send(tokens.local, "PATCH", `${BASE}/${slug}`, { expected_version: 1, idempotency_key: crypto.randomUUID(), notes: "x" });
        expect(edited.status).toBe(409);
        expect(((await edited.json()) as { code?: string }).code).toBe("INCOMING_FROM_SHIPMENT");
        const cancelled = await send(tokens.local, "POST", `${BASE}/${slug}/cancel`, { expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Batal" });
        expect(cancelled.status).toBe(409);
        expect(((await cancelled.json()) as { code?: string }).code).toBe("INCOMING_FROM_SHIPMENT");
    });
});

describe("POST /qc/incoming/:slug/receive", () => {
    test("needs qc:incoming:receive; 201 once, 200 on retry, 422 on create-only fields or a missing received_on", async () => {
        const created = await itemIncoming(createInput(ctx));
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
        const created = await itemIncoming(createInput(ctx));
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
        const created = await itemIncoming(createInput(ctx));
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
        const created = await itemIncoming(createInput(ctx, { sj_number: "SJ-01", sj_date: "2026-12-08" }));
        // The item save sets the ship date to the server date; the receive date of 2026-12-08 must not be before it (BR39).
        await prisma.purchaseTrackingShipment.updateMany({ where: { qc_incoming: { slug: created.data.slug } }, data: { shipped_on: new Date("2026-12-01T00:00:00.000Z") } });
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

    test("AB2: a receive without the SJ fields answers 422, and SJ fields without an SJ file answer 400 QC_SJ_DOCUMENT_REQUIRED and keep AWAITING_RECEIPT", async () => {
        const created = await itemIncoming(createInput(ctx), { packingListOnly: true });
        const path = `${BASE}/${created.data.slug}/receive`;
        const payload = {
            expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
            items: [{ po_item_slug: ctx.po.po_item_slugs[0], received_qty: 60 }],
        };

        expect((await sendReceive(tokens.local, path, { ...payload, sj_number: undefined, sj_date: undefined })).status).toBe(422);
        const noFile = await sendReceive(tokens.local, path, payload, []);

        expect(noFile.status).toBe(400);
        expect((await noFile.json() as { code?: string }).code).toBe("QC_SJ_DOCUMENT_REQUIRED");
        const stored = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: created.data.slug }, select: { status: true } });
        expect(stored.status).toBe("AWAITING_RECEIPT");
    });

    test("AB4: a receive by an actor without the PO category receive grant answers 403 and stores no file", async () => {
        const created = await itemIncoming(createInput(ctx));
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
        const created = await itemIncoming(createInput(ctx));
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

describe("POST /qc/incoming/:slug/counts and /corrections", () => {
    const receiveOne = async () => {
        const created = await itemIncoming(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 100 }] }));
        const received = await sendReceive(tokens.local, `${BASE}/${created.data.slug}/receive`, {
            expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
            items: [{ po_item_slug: ctx.po.po_item_slugs[0], received_qty: 100 }],
        });
        return (await received.json()) as { data: { slug: string; version: number; po: { version: number }; items: Array<{ lots: Array<{ slug: string; version: number; counts: Array<{ slug: string }> }> }> } };
    };

    test("counts need qc:incoming:count and the category receive key; 201 then corrections need qc:incoming:correct", async () => {
        const { data } = await receiveOne();
        const lot = data.items[0]!.lots[0]!;
        const countPath = `${BASE}/${data.slug}/counts`;
        const countBody = {
            expected_version: data.version, expected_po_version: data.po.version, idempotency_key: crypto.randomUUID(),
            count_items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, matches_sj: false, actual_qty: 98, reason: "Kurang 2" }],
        };
        const noCount = await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingReceive, ...LOCAL_PURCHASE_KEYS]);
        expect((await send(noCount, "POST", countPath, countBody)).status).toBe(403);
        expect((await send(tokens.local, "POST", countPath, { ...countBody, count_items: [{ ...countBody.count_items[0], actual_qty: undefined }] })).status).toBe(422);
        const noReason = await send(tokens.local, "POST", countPath, { ...countBody, count_items: [{ ...countBody.count_items[0], reason: undefined }] });
        expect(noReason.status).toBe(422);
        expect(await noReason.json()).toMatchObject({
            code: "VALIDATION_ERROR",
            details: [{ path: ["count_items", 0, "reason"], message: "Alasan selisih wajib diisi" }],
        });
        const counted = await send(tokens.local, "POST", countPath, countBody);
        expect(counted.status).toBe(201);
        const countedBody = await counted.json() as { data: { version: number; po: { version: number }; items: Array<{ lots: Array<{ counts: Array<{ slug: string }> }> }> } };
        expect(ResponseQCIncomingSchema.safeParse(countedBody.data).success).toBe(true);
        expect((await send(tokens.local, "POST", countPath, countBody)).status).toBe(200);

        const correctionPath = `${BASE}/${data.slug}/corrections`;
        const correctionBody = {
            expected_version: countedBody.data.version, expected_po_version: countedBody.data.po.version, idempotency_key: crypto.randomUUID(),
            correction_kind: "COUNT", source_event_slug: countedBody.data.items[0]!.lots[0]!.counts[0]!.slug, reason: "Salah hitung",
        };
        // BR15: a COUNT correction needs the count keys, not the correct key (the 403 cases are in the AC31 test).
        const correctWithoutCount = await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCorrect, ...LOCAL_PURCHASE_KEYS]);
        expect((await send(correctWithoutCount, "POST", correctionPath, correctionBody)).status).toBe(403);
        const noReceiveKey = await token([...QC_INCOMING_KEYS, PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localReverse]);
        expect((await send(noReceiveKey, "POST", correctionPath, correctionBody)).status).toBe(403);
        expect((await send(tokens.local, "POST", correctionPath, { ...correctionBody, expected_po_version: undefined })).status).toBe(422);
        expect((await send(tokens.local, "POST", correctionPath, { ...correctionBody, correction_kind: "OTHER" })).status).toBe(422);
        const corrected = await send(tokens.local, "POST", correctionPath, correctionBody);
        expect(corrected.status).toBe(201);
        expect(await prisma.loggingActivity.count({ where: { description: { contains: "Corrected QC Incoming" } } })).toBe(1);
    });

    test("AC24, AC27: a COUNT correction carries one replacement count; another shape gives 422 and a replay is stable", async () => {
        const { data } = await receiveOne();
        const lot = data.items[0]!.lots[0]!;
        const counted = await send(tokens.local, "POST", `${BASE}/${data.slug}/counts`, {
            expected_version: data.version, expected_po_version: data.po.version, idempotency_key: crypto.randomUUID(),
            count_items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, matches_sj: false, actual_qty: 98, reason: "Kurang 2" }],
        });
        const countedBody = await counted.json() as { data: { version: number; po: { version: number }; items: Array<{ lots: Array<{ slug: string; version: number; counts: Array<{ slug: string }> }> }> } };
        const countedLot = countedBody.data.items[0]!.lots[0]!;
        const path = `${BASE}/${data.slug}/corrections`;
        const body = {
            expected_version: countedBody.data.version, expected_po_version: countedBody.data.po.version, idempotency_key: crypto.randomUUID(),
            correction_kind: "COUNT", source_event_slug: countedLot.counts[0]!.slug, reason: "Salah hitung",
            count_items: [{ lot_slug: countedLot.slug, expected_lot_version: countedLot.version, matches_sj: false, actual_qty: 99, reason: "Salah hitung" }],
        };

        const twoRows = await send(tokens.local, "POST", path, { ...body, count_items: [body.count_items[0], body.count_items[0]] });
        expect(twoRows.status).toBe(422);
        const withReceive = await send(tokens.local, "POST", path, { ...body, correction_kind: "RECEIVE" });
        expect(withReceive.status).toBe(422);
        expect(await prisma.qCCount.count({ where: { lot: { slug: lot.slug } } })).toBe(1);

        const corrected = await send(tokens.local, "POST", path, body);
        expect(corrected.status).toBe(201);
        const correctedBody = await corrected.json() as { data: { items: Array<{ lots: Array<{ accepted_qty: number; counts: unknown[] }> }> } };
        expect(correctedBody.data.items[0]!.lots[0]).toMatchObject({ accepted_qty: 99 });
        expect(correctedBody.data.items[0]!.lots[0]!.counts).toHaveLength(2);
        expect((await send(tokens.local, "POST", path, body)).status).toBe(200);
        const conflict = await send(tokens.local, "POST", path, { ...body, count_items: [{ ...body.count_items[0], actual_qty: 97 }] });
        expect(conflict.status).toBe(409);
        expect(await conflict.json()).toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    });

    test("AC31, BR15: a COUNT correction needs the count keys; RECEIVE and DECISION corrections keep the correct key", async () => {
        const { data } = await receiveOne();
        const lot = data.items[0]!.lots[0]!;
        const counted = await send(tokens.local, "POST", `${BASE}/${data.slug}/counts`, {
            expected_version: data.version, expected_po_version: data.po.version, idempotency_key: crypto.randomUUID(),
            count_items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, matches_sj: false, actual_qty: 98, reason: "Kurang 2" }],
        });
        const countedBody = await counted.json() as { data: { version: number; po: { version: number }; items: Array<{ lots: Array<{ slug: string; version: number; counts: Array<{ slug: string }> }> }> } };
        const countedLot = countedBody.data.items[0]!.lots[0]!;
        const path = `${BASE}/${data.slug}/corrections`;
        const base = { expected_version: countedBody.data.version, expected_po_version: countedBody.data.po.version, reason: "Salah hitung" };
        const countBody = () => ({
            ...base, idempotency_key: crypto.randomUUID(), correction_kind: "COUNT", source_event_slug: countedLot.counts[0]!.slug,
            count_items: [{ lot_slug: countedLot.slug, expected_lot_version: countedLot.version, matches_sj: false, actual_qty: 99, reason: "Salah hitung" }],
        });
        const otherBody = (kind: "RECEIVE" | "DECISION") => ({ ...base, idempotency_key: crypto.randomUUID(), correction_kind: kind, source_event_slug: countedLot.slug });
        const holder = (keys: string[]) => token(keys);

        // 401 stays.
        expect((await app.request(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(countBody()) })).status).toBe(401);
        // A COUNT correction without the count key is 403, even with the correct and reverse keys.
        const correctOnly = await holder([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCorrect, ...LOCAL_PURCHASE_KEYS]);
        expect((await send(correctOnly, "POST", path, countBody())).status).toBe(403);
        // The count key without the category receive key is 403.
        const noReceive = await holder([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCount, PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localReverse]);
        expect((await send(noReceive, "POST", path, countBody())).status).toBe(403);
        // RECEIVE and DECISION corrections without the correct key are 403, even with the count keys.
        const countOnly = await holder([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCount, ...LOCAL_PURCHASE_KEYS]);
        expect((await send(countOnly, "POST", path, otherBody("RECEIVE"))).status).toBe(403);
        expect((await send(countOnly, "POST", path, otherBody("DECISION"))).status).toBe(403);
        expect(await prisma.qCCount.count({ where: { lot: { slug: lot.slug } } })).toBe(1);

        // The count key and the category receive key are enough: no correct key, no reverse key.
        const countHolder = await holder([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCount, PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localReceive]);
        const corrected = await send(countHolder, "POST", path, countBody());
        expect(corrected.status).toBe(201);
        expect(await prisma.qCCount.count({ where: { lot: { slug: lot.slug } } })).toBe(2);
    });

    test("401 for a count without a token and with a malformed Bearer token", async () => {
        const { data } = await receiveOne();
        const lot = data.items[0]!.lots[0]!;
        const countPath = `${BASE}/${data.slug}/counts`;
        const body = JSON.stringify({
            expected_version: data.version, expected_po_version: data.po.version, idempotency_key: crypto.randomUUID(),
            count_items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, matches_sj: true }],
        });

        expect((await app.request(countPath, { method: "POST", headers: { "content-type": "application/json" }, body })).status).toBe(401);
        expect((await app.request(countPath, { method: "POST", headers: { Authorization: "Bearer not-a-token", "content-type": "application/json" }, body })).status).toBe(401);
        expect(await prisma.qCCount.count({ where: { lot: { slug: lot.slug } } })).toBe(0);
    });

    test("AC11: matches_sj false with the SJ quantity and no reason is 201 with delta 0 and no reason stored", async () => {
        const { data } = await receiveOne();
        const lot = data.items[0]!.lots[0]!;

        const counted = await send(tokens.local, "POST", `${BASE}/${data.slug}/counts`, {
            expected_version: data.version, expected_po_version: data.po.version, idempotency_key: crypto.randomUUID(),
            count_items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, matches_sj: false, actual_qty: 100 }],
        });

        expect(counted.status).toBe(201);
        const body = (await counted.json()) as { data: { items: Array<{ lots: Array<{ counts: Array<{ delta_qty: number; reason: string | null }> }> }> } };
        expect(body.data.items[0]!.lots[0]!.counts[0]).toMatchObject({ delta_qty: 0, reason: null });
    });

    test("AB1: a second count on a counted lot with fresh versions is 409 QC_LOT_ALREADY_COUNTED and changes nothing", async () => {
        const { data } = await receiveOne();
        const lot = data.items[0]!.lots[0]!;
        const countPath = `${BASE}/${data.slug}/counts`;
        const first = await send(tokens.local, "POST", countPath, {
            expected_version: data.version, expected_po_version: data.po.version, idempotency_key: crypto.randomUUID(),
            count_items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, matches_sj: false, actual_qty: 98, reason: "Kurang 2" }],
        });
        expect(first.status).toBe(201);
        const fresh = (await first.json()) as { data: { version: number; po: { version: number }; items: Array<{ lots: Array<{ version: number }> }> } };
        const before = await prisma.qCLot.findUniqueOrThrow({ where: { slug: lot.slug }, select: { hold_qty: true, accepted_qty: true, version: true } });

        const second = await send(tokens.local, "POST", countPath, {
            expected_version: fresh.data.version, expected_po_version: fresh.data.po.version, idempotency_key: crypto.randomUUID(),
            count_items: [{ lot_slug: lot.slug, expected_lot_version: fresh.data.items[0]!.lots[0]!.version, matches_sj: false, actual_qty: 97, reason: "Hitung ulang" }],
        });

        expect(second.status).toBe(409);
        expect(((await second.json()) as { code: string }).code).toBe("QC_LOT_ALREADY_COUNTED");
        expect(await prisma.qCLot.findUniqueOrThrow({ where: { slug: lot.slug }, select: { hold_qty: true, accepted_qty: true, version: true } })).toEqual(before);
        expect(await prisma.qCCount.count({ where: { lot: { slug: lot.slug } } })).toBe(1);
    });

    test("(Q12R CR-5) the list row of a counted Incoming parses and keeps the summary without the detail sections", async () => {
        const { data } = await receiveOne();
        const lot = data.items[0]!.lots[0]!;
        expect((await send(tokens.local, "POST", `${BASE}/${data.slug}/counts`, {
            expected_version: data.version, expected_po_version: data.po.version, idempotency_key: crypto.randomUUID(),
            count_items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, matches_sj: false, actual_qty: 98, reason: "Kurang 2" }],
        })).status).toBe(201);
        const list = await app.request(`${BASE}?po_slug=${ctx.po.po_slug}`, { headers: auth(tokens.readOnly) });
        expect(list.status).toBe(200);
        const [row] = ((await list.json()) as { data: { items: unknown[] } }).data.items;
        const parsed = ResponseQCIncomingSchema.parse(row);
        expect(parsed).toMatchObject({ slug: data.slug, status: "QUALITY_CHECK", po: { status: "PARTIALLY_RECEIVED" } });
        expect(parsed.summary).toMatchObject({
            received_qty: 100, accepted_qty: 98, count_adjustment_qty: -2, hold_qty: 98, supplier_open_qty: 2, lot_count: 1, counted_lot_count: 1,
        });
        expect([parsed.items, parsed.timeline, parsed.attachments]).toEqual([undefined, undefined, undefined]);
    });
});

describe("POST /qc/incoming/:slug/decisions", () => {
    test("needs qc:incoming:decide; 422 for a zero total or a reject without reason; 201 then 200 on retry", async () => {
        const created = await itemIncoming(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 100 }] }));
        const received = await (await sendReceive(tokens.local, `${BASE}/${created.data.slug}/receive`, {
            expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
            items: [{ po_item_slug: ctx.po.po_item_slugs[0], received_qty: 100 }],
        })).json() as { data: { version: number; po: { version: number }; items: Array<{ lots: Array<{ slug: string; version: number }> }> } };
        const lot = received.data.items[0]!.lots[0]!;
        const counted = await (await send(tokens.local, "POST", `${BASE}/${created.data.slug}/counts`, {
            expected_version: received.data.version, expected_po_version: received.data.po.version, idempotency_key: crypto.randomUUID(),
            count_items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, matches_sj: true }],
        })).json() as { data: { version: number; items: Array<{ lots: Array<{ slug: string; version: number }> }> } };
        const countedLot = counted.data.items[0]!.lots[0]!;
        const path = `${BASE}/${created.data.slug}/decisions`;
        const body = {
            expected_version: counted.data.version, idempotency_key: crypto.randomUUID(),
            decision_items: [{ lot_slug: countedLot.slug, expected_lot_version: countedLot.version, good_qty: 80, reject_qty: 20, reason: "Rusak" }],
        };
        const noDecide = await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCount, ...LOCAL_PURCHASE_KEYS]);
        expect((await send(noDecide, "POST", path, body)).status).toBe(403);
        expect((await send(tokens.local, "POST", path, { ...body, decision_items: [{ ...body.decision_items[0], good_qty: 0, reject_qty: 0 }] })).status).toBe(422);
        expect((await send(tokens.local, "POST", path, { ...body, decision_items: [{ ...body.decision_items[0], reason: undefined }] })).status).toBe(422);
        const first = await send(tokens.local, "POST", path, body);
        expect(first.status).toBe(201);
        expect(ResponseQCIncomingSchema.safeParse(((await first.json()) as IncomingBody).data).success).toBe(true);
        expect((await send(tokens.local, "POST", path, body)).status).toBe(200);
        expect(await prisma.loggingActivity.count({ where: { description: { contains: "Decided QC Incoming" } } })).toBe(1);
    });
});

describe("Purchase category read on Incoming mutations (code-be r1 F3)", () => {
    // Every QC operation key plus the category receive and reverse keys, but not the category read key.
    const noCategoryRead = () => token([...QC_INCOMING_KEYS, PERMISSIONS.purchase.localReceive, PERMISSIONS.purchase.localReverse]);

    test("edit, cancel, and receive return 403 without the category read key", async () => {
        const actor = await noCategoryRead();
        const created = await itemIncoming(createInput(ctx));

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

    test("counts and RECEIVE corrections return 403 without the category read key", async () => {
        const actor = await noCategoryRead();
        const created = await itemIncoming(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 100 }] }));
        const received = await (await sendReceive(tokens.local, `${BASE}/${created.data.slug}/receive`, {
            expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
            items: [{ po_item_slug: ctx.po.po_item_slugs[0], received_qty: 100 }],
        })).json() as { data: { slug: string; version: number; po: { version: number }; items: Array<{ lots: Array<{ slug: string; version: number }> }> } };
        const lot = received.data.items[0]!.lots[0]!;
        expect((await send(actor, "POST", `${BASE}/${received.data.slug}/counts`, {
            expected_version: received.data.version, expected_po_version: received.data.po.version, idempotency_key: crypto.randomUUID(),
            count_items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, matches_sj: false, actual_qty: 98, reason: "Kurang 2" }],
        })).status).toBe(403);
        expect((await send(actor, "POST", `${BASE}/${received.data.slug}/corrections`, {
            expected_version: received.data.version, expected_po_version: received.data.po.version, idempotency_key: crypto.randomUUID(),
            correction_kind: "RECEIVE", source_event_slug: lot.slug, reason: "Salah PO",
        })).status).toBe(403);
        expect(await prisma.qCCount.count({ where: { lot: { slug: lot.slug } } })).toBe(0);
        expect(await prisma.qCIncomingCorrection.count({ where: { incoming: { slug: received.data.slug } } })).toBe(0);
    });
});

describe("T14.12 GET /qc/incoming/:slug with a sampling plan (S01, S05, AB4)", () => {
    let observer: Client;
    beforeAll(async () => {
        observer = await connectTestClient();
    });
    afterAll(async () => {
        await observer.end();
    });

    type PlanBody = { data: { items?: Array<{ lots: Array<{ sampling_plan?: unknown }> }> } };

    /** The path of an Incoming whose one lot has a computed plan of the active version: a PCS snapshot, counted 150. */
    const incomingWithPlan = async (): Promise<string> => {
        await commitTemplateVersion(observer, 1, { default_level: "III", full_inspection_limit: 3, effective_from: "2026-07-13" });
        const seeded = await seedPlanIncoming([{ unit: "PCS", lots: [{ received: "152", counted: "150" }] }]);
        return `${BASE}/${seeded.slug}`;
    };

    /** Positive control: a token that is not a system account, with qc:incoming:read and the LOCAL category grant. */
    const expectPlanRead = async (path: string): Promise<void> => {
        const res = await app.request(path, { headers: auth(await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.purchase.localRead])) });
        expect(res.status).toBe(200);
        const body = (await res.json()) as PlanBody;
        expect(ResponseQCIncomingSchema.safeParse(body.data).success).toBe(true);
        expect(body.data.items?.[0]?.lots[0]?.sampling_plan).toMatchObject({
            state: "APPLICABLE", lot_qty: 150, sample_size: 32, ac: 3, re: 4, plan_key: expect.stringMatching(/^[0-9a-f]{64}$/),
        });
    };

    test("T14.12 key refusal: 401 without a token and 403 without qc:incoming:read; a staff token with the key and the grant reads the plan", async () => {
        const path = await incomingWithPlan();

        const anonymous = await app.request(path);
        const withoutKey = await app.request(path, { headers: auth(await token([PERMISSIONS.purchase.localRead])) });

        expect(anonymous.status).toBe(401);
        expect(withoutKey.status).toBe(403);
        expect(await withoutKey.text()).not.toContain("plan_key");
        await expectPlanRead(path);
    });

    test("T14.12 scope refusal (AB4): the key without the PO category grant gives 403 for a detail with a plan; a staff token with the grant reads it", async () => {
        const path = await incomingWithPlan();

        const withoutGrant = await app.request(path, { headers: auth(await token([PERMISSIONS.qc.incomingRead])) });

        expect(withoutGrant.status).toBe(403);
        expect(await withoutGrant.text()).not.toContain("plan_key");
        await expectPlanRead(path);
    });
});

describe("T15.15 and T15.16 POST /qc/incoming/:slug/decisions with a sampling plan key (AC20, AB4, AB5, AB13, S01, S05)", () => {
    let observer: Client;
    beforeAll(async () => {
        observer = await connectTestClient();
    });
    afterAll(async () => {
        await observer.end();
    });

    /** A decidable lot of 150 with a PCS snapshot under version 1, its decision path, and the valid body with the live key. */
    const decidablePlan = async () => {
        await publishPlanVersion(observer, 1);
        const seeded = await seedPlanIncoming([{ unit: "PCS", lots: [countedLot("150")] }], { hold_balance: true });
        const [key] = await planKeysOf(seeded);
        const body = await decisionRequestOf(seeded, [{ lot: 0, good: 150, sampling_plan_key: key! }]);
        return { seeded, path: `${BASE}/${seeded.slug}/decisions`, body };
    };

    /** Positive control: a token that is not a system account, with qc:incoming:decide and the LOCAL grant, sends the body: 201 and one plan row. */
    const expectDecisionStored = async (seeded: SeededPlanIncoming, path: string, body: Record<string, unknown>): Promise<void> => {
        const res = await send(await token([PERMISSIONS.qc.incomingDecide, PERMISSIONS.purchase.localRead]), "POST", path, body);
        expect(res.status).toBe(201);
        expect(await prisma.qCDecision.count({ where: { incoming_id: seeded.id } })).toBe(1);
        expect(await prisma.qCDecisionSamplingPlan.count({ where: { decision: { incoming_id: seeded.id } } })).toBe(1);
    };

    type DecisionItem = Record<string, unknown>;
    const BAD_ITEMS: Array<[label: string, change: (item: DecisionItem) => DecisionItem]> = [
        ["an item with sample_size", (item) => ({ ...item, sample_size: 32 })],
        ["an item with ac", (item) => ({ ...item, ac: 3 })],
        ["an item with re", (item) => ({ ...item, re: 4 })],
        ["a key of 63 characters", (item) => ({ ...item, sampling_plan_key: String(item.sampling_plan_key).slice(0, 63) })],
        ["a key with a capital letter", (item) => ({ ...item, sampling_plan_key: `A${String(item.sampling_plan_key).slice(1)}` })],
    ];

    test.each(BAD_ITEMS)("T15.15 %s answers 422 and stores no decision, stock posting, or plan row; the valid body then stores them", async (_label, change) => {
        const { seeded, path, body } = await decidablePlan();
        const before = await decisionStateOf(seeded);

        const res = await send(tokens.local, "POST", path, { ...body, decision_items: body.decision_items.map((item) => change({ ...item })) });

        expect(res.status).toBe(422);
        expect(((await res.json()) as { code?: string }).code).toBe("VALIDATION_ERROR");
        expect(await decisionStateOf(seeded)).toEqual(before);
        await expectDecisionStored(seeded, path, body);
    });

    test("T15.16 key refusal: 401 without a token and 403 without qc:incoming:decide store nothing; the positive control stores the decision and its plan", async () => {
        const { seeded, path, body } = await decidablePlan();
        const before = await decisionStateOf(seeded);

        const anonymous = await app.request(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
        const withoutKey = await send(await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.purchase.localRead]), "POST", path, body);

        expect(anonymous.status).toBe(401);
        expect(withoutKey.status).toBe(403);
        expect(await decisionStateOf(seeded)).toEqual(before);
        await expectDecisionStored(seeded, path, body);
    });

    const SCOPE_BODIES: Array<[label: string, withPlanKey: boolean]> = [["without", false], ["with", true]];

    test.each(SCOPE_BODIES)("T15.16 scope refusal (AB4): the key without the PO category grant gives 403 for an item %s a valid sampling_plan_key and stores nothing; the positive control stores the decision and its plan", async (_label, withPlanKey) => {
        const { seeded, path, body } = await decidablePlan();
        const sent = withPlanKey
            ? body
            : { ...body, decision_items: body.decision_items.map(({ lot_slug, expected_lot_version, good_qty, reject_qty }) => ({ lot_slug, expected_lot_version, good_qty, reject_qty })) };
        const before = await decisionStateOf(seeded);

        const withoutGrant = await send(await token([PERMISSIONS.qc.incomingDecide]), "POST", path, sent);

        expect(withoutGrant.status).toBe(403);
        expect(await decisionStateOf(seeded)).toEqual(before);
        await expectDecisionStored(seeded, path, sent);
    });
});

// ─── T47 (QA Q13): the version of the plan through GET /qc/incoming/:slug ──────
// Plan 2026-12-09 T11: these cases proved the old BR6 (the Jakarta day selects the version, BB10, BB11). The default
// now selects it and no date does (sampling-standard-simplify BR11), as the service cases "T11 BR11" of
// incoming.sampling-plan.test.ts, sent through `app` with the same versions, lot, and instants.

describe("T47.6 to T47.8 GET /qc/incoming/:slug gives the plan of the default version on every Jakarta day (BR11)", () => {
    let observer: Client;
    beforeAll(async () => {
        observer = await connectTestClient();
    });
    afterAll(async () => {
        await observer.end();
    });
    afterEach(() => {
        setSystemTime();
    });

    type PlanBody = { data: { items?: Array<{ lots: Array<{ sampling_plan?: { state: string; standard?: { version_number: number } } }> }> } };

    /** An Incoming with one counted lot of 150 under a PCS snapshot. */
    const seedLot = async (): Promise<string> => {
        const seeded = await seedPlanIncoming([{ unit: "PCS", lots: [countedLot("150")] }]);
        return `${BASE}/${seeded.slug}`;
    };

    /** The version number of the plan that GET returns at `instant`: the clock and the token both start at that instant. */
    const versionAt = async (path: string, instant: string): Promise<number | undefined> => {
        setSystemTime(new Date(instant));
        const res = await app.request(path, { headers: auth(await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.purchase.localRead])) });
        setSystemTime();
        expect(res.status).toBe(200);
        const body = (await res.json()) as PlanBody;
        expect(ResponseQCIncomingSchema.safeParse(body.data).success).toBe(true);
        const plan = body.data.items?.[0]?.lots[0]?.sampling_plan;
        return plan?.state === "APPLICABLE" ? plan.standard?.version_number : undefined;
    };

    test("T47.6 at 2026-12-09 23:59:59 Asia/Jakarta (16:59:59 UTC) the detail plan uses the default version 1", async () => {
        await publishPlanVersion(observer, 1, { effective_from: "2026-07-13" });
        await publishPlanVersion(observer, 2, { effective_from: "2026-12-10" });
        const path = await seedLot();

        expect(await versionAt(path, "2026-12-09T16:59:59.000Z")).toBe(1);
    });

    test("T47.7 at 2026-12-10 00:00:00 Asia/Jakarta (2026-12-09 17:00:00 UTC), the effective date of version 2, the detail plan still uses the default version 1", async () => {
        await publishPlanVersion(observer, 1, { effective_from: "2026-07-13" });
        await publishPlanVersion(observer, 2, { effective_from: "2026-12-10" });
        const path = await seedLot();

        expect(await versionAt(path, "2026-12-09T17:00:00.000Z")).toBe(1);
    });

    test("T47.8 with versions 2 and 3 both effective 2026-12-10, the detail plan uses version 1 until the default moves to version 3", async () => {
        await publishPlanVersion(observer, 1, { effective_from: "2026-07-13" });
        await publishPlanVersion(observer, 2, { effective_from: "2026-12-10" });
        const three = await publishPlanVersion(observer, 3, { effective_from: "2026-12-10" });
        const path = await seedLot();
        expect(await versionAt(path, "2026-12-10T03:00:00.000Z")).toBe(1);

        await commitDefaultMove(observer, three);

        expect(await versionAt(path, "2026-12-10T03:00:00.000Z")).toBe(3);
    });
});

// ─── T12 (plan 2026-12-09-qc-sampling-standard-simplify): the plans of a chosen version through the route ──────
// api.md → GET /api/app/qc/incoming/:slug/sampling-plans?standard: qc:incoming:sampling-choose + qc:incoming:read + the
// PO category grant; 200, 401, 403, 404, 409, 422. The service cases are "T11 AC14" of incoming.sampling-plan.test.ts.

describe("T12 GET /qc/incoming/:slug/sampling-plans?standard (AC14, BR12, S01, S05)", () => {
    let observer: Client;
    beforeAll(async () => {
        observer = await connectTestClient();
    });
    afterAll(async () => {
        await observer.end();
    });

    type PlansBody = { data: ResponseQCIncomingSamplingPlansDTO };
    type ErrorBody = { code?: string };

    /**
     * The default "Umum AQL 4,0" as version 1 and "Kritis AQL 1,0" as version 2, both Level II with their ISO matrix, and
     * an Incoming of the LOCAL category with one counted lot of 1.000 under a PCS snapshot.
     */
    const seedChoice = async () => {
        await publishNamedVersion(observer, 1, { name: "Umum AQL 4,0", aql: 4 });
        const kritis = await publishNamedVersion(observer, 2, { name: "Kritis AQL 1,0", aql: 1 });
        const seeded = await seedPlanIncoming([{ unit: "PCS", lots: [countedLot("1000")] }]);
        const plansPath = (standard: string, incomingSlug = seeded.slug) => `${BASE}/${incomingSlug}/sampling-plans?standard=${standard}`;
        return { kritis, seeded, plansPath };
    };

    /** A staff token (not a system account) with the choose key, the Incoming read key, and the LOCAL category grant. */
    const chooserToken = () => token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingSamplingChoose, PERMISSIONS.purchase.localRead]);

    test("T12 AC14: a staff token with the choose key, the read key, and the grant gets 200 with 'Kritis AQL 1,0': 80 pcs, Ac 2 / Re 3 for the lot of 1.000", async () => {
        const { kritis, seeded, plansPath } = await seedChoice();

        const res = await app.request(plansPath(kritis.slug), { headers: auth(await chooserToken()) });

        expect(res.status).toBe(200);
        const body = (await res.json()) as PlansBody;
        expect(ResponseQCIncomingSamplingPlansSchema.safeParse(body.data).success).toBe(true);
        expect(body.data.standard).toEqual({ slug: kritis.slug, version_number: 2, name: "Kritis AQL 1,0", is_default: false });
        expect(body.data.lots).toEqual([{
            lot_slug: seeded.lot_slugs[0]!,
            sampling_plan: expect.objectContaining({
                state: "APPLICABLE", level: "II", lot_qty: 1000, sample_size: 80, ac: 2, re: 3, plan_key: expect.stringMatching(/^[0-9a-f]{64}$/),
            }),
        }]);
    });

    test("T12 key refusal: 401 without a token; 403 without qc:incoming:sampling-choose and 403 without qc:incoming:read; the positive control reads the plans", async () => {
        const { kritis, plansPath } = await seedChoice();
        const path = plansPath(kritis.slug);

        const anonymous = await app.request(path);
        const withoutChoose = await app.request(path, {
            headers: auth(await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingDecide, PERMISSIONS.purchase.localRead])),
        });
        const withoutRead = await app.request(path, { headers: auth(await token([PERMISSIONS.qc.incomingSamplingChoose, PERMISSIONS.purchase.localRead])) });

        expect(anonymous.status).toBe(401);
        expect(withoutChoose.status).toBe(403);
        expect(await withoutChoose.text()).not.toContain("plan_key");
        expect(withoutRead.status).toBe(403);
        expect(await withoutRead.text()).not.toContain("plan_key");
        expect((await app.request(path, { headers: auth(await chooserToken()) })).status).toBe(200);
    });

    test("T12 scope refusal (AB4, S05): both keys without the PO category grant give 403 without a plan; the positive control reads the plans", async () => {
        const { kritis, plansPath } = await seedChoice();
        const path = plansPath(kritis.slug);

        const withoutGrant = await app.request(path, { headers: auth(await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingSamplingChoose])) });

        expect(withoutGrant.status).toBe(403);
        expect(await withoutGrant.text()).not.toContain("plan_key");
        expect((await app.request(path, { headers: auth(await chooserToken()) })).status).toBe(200);
    });

    test("T12 BR12: an archived version and the draft answer 409 SAMPLING_STANDARD_NOT_PUBLISHED", async () => {
        const { kritis, plansPath } = await seedChoice();
        await commitArchive(observer, kritis);
        const draft = await commitTemplateDraft(observer, { name: "Draft" });
        const chooser = await chooserToken();

        const archived = await app.request(plansPath(kritis.slug), { headers: auth(chooser) });
        const drafted = await app.request(plansPath(draft.slug), { headers: auth(chooser) });

        expect(archived.status).toBe(409);
        expect(((await archived.json()) as ErrorBody).code).toBe("SAMPLING_STANDARD_NOT_PUBLISHED");
        expect(drafted.status).toBe(409);
        expect(((await drafted.json()) as ErrorBody).code).toBe("SAMPLING_STANDARD_NOT_PUBLISHED");
    });

    test("T12 an unknown version answers 404 SAMPLING_STANDARD_NOT_FOUND, an unknown Incoming 404 QC_DOCUMENT_NOT_FOUND, and a missing standard 422", async () => {
        const { kritis, seeded, plansPath } = await seedChoice();
        const chooser = await chooserToken();

        const unknownVersion = await app.request(plansPath("qcs-unknown"), { headers: auth(chooser) });
        const unknownIncoming = await app.request(plansPath(kritis.slug, "qcsp-in-unknown"), { headers: auth(chooser) });
        const withoutStandard = await app.request(`${BASE}/${seeded.slug}/sampling-plans`, { headers: auth(chooser) });

        expect(unknownVersion.status).toBe(404);
        expect(((await unknownVersion.json()) as ErrorBody).code).toBe("SAMPLING_STANDARD_NOT_FOUND");
        expect(unknownIncoming.status).toBe(404);
        expect(((await unknownIncoming.json()) as ErrorBody).code).toBe("QC_DOCUMENT_NOT_FOUND");
        expect(withoutStandard.status).toBe(422);
        expect(((await withoutStandard.json()) as ErrorBody).code).toBe("VALIDATION_ERROR");
    });
});
