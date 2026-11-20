import { afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { QC_INCOMING_CREATE_MAX_TOTAL_BYTES, ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import * as s3Lib from "../../../lib/s3.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { cleanupQcIncoming, createInput, jakartaDate, LOCAL_PURCHASE_KEYS, pdfFile, QC_INCOMING_KEYS, seedQcContext, type QcContext } from "./incoming.fixture.js";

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
let ctx: QcContext;
beforeEach(async () => {
    await cleanupQcIncoming();
    ctx = await seedQcContext({ ordered: [100] });
});
afterEach(cleanupQcIncoming);

const json = (t: string) => ({ Authorization: `Bearer ${t}`, "content-type": "application/json" });
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const filesOf = (value: unknown): File[] => (Array.isArray(value) ? value.filter((item): item is File => item instanceof File) : []);
/** The create is multipart (api.md): part `payload` holds the JSON fields, `sj_files` and `packing_list_files` hold the files. */
const createForm = (input: Record<string, unknown>): FormData => {
    const { sj_files, packing_list_files, ...fields } = input;
    const form = new FormData();
    form.append("payload", JSON.stringify(fields));
    for (const file of filesOf(sj_files)) form.append("sj_files", file);
    for (const file of filesOf(packing_list_files)) form.append("packing_list_files", file);
    return form;
};
// A POST to the create path sends the fields and files of `createInput` as multipart; every other call stays JSON.
const send = (t: string, method: string, path: string, payload: Record<string, unknown>) =>
    method === "POST" && path === BASE
        ? app.request(path, { method, headers: auth(t), body: createForm(payload) })
        : app.request(path, { method, headers: json(t), body: JSON.stringify(payload) });
type IncomingBody = { data: { slug: string; version: number; status: string; items?: Array<{ allocated_qty: number }> } };

describe("POST /qc/incoming", () => {
    test("401 without a token and 403 without qc:incoming:create or the PO category key", async () => {
        expect((await app.request(BASE, { method: "POST", body: createForm(createInput(ctx)) })).status).toBe(401);
        expect((await app.request(BASE)).status).toBe(401);
        expect((await send(tokens.none, "POST", BASE, createInput(ctx))).status).toBe(403);
        expect((await send(tokens.readOnly, "POST", BASE, createInput(ctx))).status).toBe(403);
        expect((await send(tokens.createNoCategory, "POST", BASE, createInput(ctx))).status).toBe(403);
        expect(await prisma.qCIncoming.count()).toBe(0);
    });

    test("403 for a token without the PO category key, with a large valid body and no storage call (SF1)", async () => {
        // A spy from another test file may be active already (createInput installs one): clear its calls, never restore it.
        const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
        putSpy.mockClear();
        const large = new Uint8Array(30 * 1024 * 1024);
        large.set(Buffer.from("%PDF-1.7\n"));
        const input = createInput(ctx, { sj_files: [new File([large], "besar.pdf", { type: "application/pdf" })] });
        const response = await send(tokens.createNoCategory, "POST", BASE, input);
        expect(response.status).toBe(403);
        expect(putSpy).not.toHaveBeenCalled();
        expect(await prisma.qCIncoming.count()).toBe(0);
    });

    test("201 once, 200 on an identical retry with one activity log, 409 on another payload, 422 on server-owned fields", async () => {
        const payload = createInput(ctx);
        const first = await send(tokens.local, "POST", BASE, payload);
        expect(first.status).toBe(201);
        const created = await first.json() as IncomingBody;
        expect(ResponseQCIncomingSchema.safeParse(created.data).success).toBe(true);
        const retry = await send(tokens.local, "POST", BASE, payload);
        expect(retry.status).toBe(200);
        expect(((await retry.json()) as IncomingBody).data.slug).toBe(created.data.slug);
        expect(await prisma.loggingActivity.count({ where: { description: { contains: created.data.slug } } })).toBe(1);
        expect((await send(tokens.local, "POST", BASE, { ...payload, sj_number: "SJ-CHANGED" })).status).toBe(409);
        expect((await send(tokens.local, "POST", BASE, { ...payload, idempotency_key: undefined })).status).toBe(422);
        expect((await send(tokens.local, "POST", BASE, { ...payload, idempotency_key: crypto.randomUUID(), status: "QUANTITY_CHECK" })).status).toBe(422);
        // Create does not accept received_qty (route picks po_item_slug and sj_qty).
        expect((await send(tokens.local, "POST", BASE, {
            ...payload, idempotency_key: crypto.randomUUID(), items: [{ po_item_slug: ctx.po.po_item_slugs[0], sj_qty: 5, received_qty: 5 }],
        })).status).toBe(422);
        expect((await send(tokens.local, "POST", BASE, {
            ...payload, idempotency_key: crypto.randomUUID(),
            items: [{ po_item_slug: ctx.po.po_item_slugs[0], sj_qty: 5 }, { po_item_slug: ctx.po.po_item_slugs[0], sj_qty: 5 }],
        })).status).toBe(422);
        expect((await send(tokens.local, "POST", BASE, { ...payload, idempotency_key: crypto.randomUUID(), expected_po_version: 9 })).status).toBe(409);
    });

    test("201 multipart returns the arrival with typed files, writes one activity log, and a changed file is 409 (AC1, AC5, AB1)", async () => {
        const input = createInput(ctx, { sj_files: [pdfFile("sj.pdf", "a")], packing_list_files: [pdfFile("packing.pdf", "b")] });
        const first = await send(tokens.local, "POST", BASE, input);
        expect(first.status).toBe(201);
        const body = await first.json() as IncomingBody & { data: { attachments: Array<{ document_type: string }> } };
        expect(ResponseQCIncomingSchema.safeParse(body.data).success).toBe(true);
        expect(body.data.attachments.map((item) => item.document_type)).toEqual(["SURAT_JALAN", "PACKING_LIST"]);
        expect(await prisma.loggingActivity.count({ where: { description: { contains: body.data.slug } } })).toBe(1);
        expect((await send(tokens.local, "POST", BASE, input)).status).toBe(200);
        expect((await send(tokens.local, "POST", BASE, { ...input, sj_files: [pdfFile("sj.pdf", "other")] })).status).toBe(409);
        expect(await prisma.qCIncoming.count()).toBe(1);
    });

    test("400 without sj_files or with only a Packing List, and the error names the part (AC2, AC3)", async () => {
        for (const input of [createInput(ctx, { sj_files: [] }), createInput(ctx, { sj_files: [], packing_list_files: [pdfFile("packing.pdf")] })]) {
            const response = await send(tokens.local, "POST", BASE, input);
            expect(response.status).toBe(400);
            const error = await response.json() as { code: string; details: Array<{ path: unknown[] }> };
            expect(error.code).toBe("QC_SJ_DOCUMENT_REQUIRED");
            expect(error.details[0]?.path).toEqual(["sj_files"]);
        }
        expect(await prisma.qCIncoming.count()).toBe(0);
    });

    test("400 on a sixth file, a file of the wrong type names its part and index, and nothing is saved (BR9, AC15)", async () => {
        const sixth = await send(tokens.local, "POST", BASE, createInput(ctx, {
            sj_files: [pdfFile("1.pdf", "1"), pdfFile("2.pdf", "2"), pdfFile("3.pdf", "3")], packing_list_files: [pdfFile("4.pdf", "4"), pdfFile("5.pdf", "5"), pdfFile("6.pdf", "6")],
        }));
        expect(sixth.status).toBe(400);
        expect(((await sixth.json()) as { code: string }).code).toBe("DOCUMENT_LIMIT_REACHED");

        const docx = new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04])], "sj.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
        const wrong = await send(tokens.local, "POST", BASE, createInput(ctx, { sj_files: [pdfFile("ok.pdf", "ok"), docx] }));
        expect(wrong.status).toBe(400);
        const error = await wrong.json() as { code: string; details: Array<{ path: unknown[] }> };
        expect(error.code).toBe("DOCUMENT_FILE_INVALID");
        expect(error.details[0]?.path).toEqual(["sj_files", 1]);
        expect(await prisma.qCIncoming.count()).toBe(0);
    });

    test("413 over the body limit, before the body is parsed or any arrival is saved (S06, S22)", async () => {
        const huge = new File([new Uint8Array(QC_INCOMING_CREATE_MAX_TOTAL_BYTES + 2 * 1024 * 1024)], "besar.pdf", { type: "application/pdf" });
        const response = await send(tokens.local, "POST", BASE, createInput(ctx, { sj_files: [huge] }));
        expect(response.status).toBe(413);
        expect(((await response.json()) as { code: string }).code).toBe("DOCUMENT_FILE_TOO_LARGE");
        expect(await prisma.qCIncoming.count()).toBe(0);
    });

    test("400 on a JSON body, and 400 on a missing or broken payload part", async () => {
        const { sj_files: _files, ...fields } = createInput(ctx);
        const asJson = await app.request(BASE, { method: "POST", headers: json(tokens.local), body: JSON.stringify(fields) });
        expect(asJson.status).toBe(400);
        const withoutPayload = new FormData();
        withoutPayload.append("sj_files", pdfFile());
        expect((await app.request(BASE, { method: "POST", headers: auth(tokens.local), body: withoutPayload })).status).toBe(400);
        const broken = new FormData();
        broken.append("payload", "{not json");
        broken.append("sj_files", pdfFile());
        expect((await app.request(BASE, { method: "POST", headers: auth(tokens.local), body: broken })).status).toBe(400);
        // A file sent as text, and a part the route does not know, never reach the service.
        const textFile = new FormData();
        textFile.append("payload", JSON.stringify(fields));
        textFile.append("sj_files", "not a file");
        expect((await app.request(BASE, { method: "POST", headers: auth(tokens.local), body: textFile })).status).toBe(400);
        const unknownPart = createForm(createInput(ctx));
        unknownPart.append("title", "x");
        expect((await app.request(BASE, { method: "POST", headers: auth(tokens.local), body: unknownPart })).status).toBe(422);
        expect(await prisma.qCIncoming.count()).toBe(0);
    });
});

describe("GET, PATCH, and cancel /qc/incoming", () => {
    test("list and detail need qc:incoming:read; unknown slug is 404", async () => {
        const created = await (await send(tokens.local, "POST", BASE, createInput(ctx))).json() as IncomingBody;
        const list = await app.request(`${BASE}?po_slug=${ctx.po.po_slug}`, { headers: auth(tokens.readOnly) });
        expect(list.status).toBe(200);
        const listBody = await list.json() as { data: { items: Array<{ slug: string }>; total: number } };
        expect(listBody.data.items.map((item) => item.slug)).toEqual([created.data.slug]);
        const detail = await app.request(`${BASE}/${created.data.slug}`, { headers: auth(tokens.readOnly) });
        expect(detail.status).toBe(200);
        expect(ResponseQCIncomingSchema.safeParse(((await detail.json()) as IncomingBody).data).success).toBe(true);
        expect((await app.request(`${BASE}/${created.data.slug}`, { headers: auth(tokens.none) })).status).toBe(403);
        expect((await app.request(`${BASE}/qci-unknown`, { headers: auth(tokens.local) })).status).toBe(404);
        expect((await app.request(`${BASE}?take=500`, { headers: auth(tokens.local) })).status).toBe(422);
    });

    test("PATCH edits before receive and cancel releases the allocation", async () => {
        const created = await (await send(tokens.local, "POST", BASE, createInput(ctx))).json() as IncomingBody;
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
        const created = await (await send(tokens.local, "POST", BASE, createInput(ctx))).json() as IncomingBody;
        const path = `${BASE}/${created.data.slug}/receive`;
        const payload = {
            expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
            items: [{ po_item_slug: ctx.po.po_item_slugs[0], received_qty: 60, supplier_batch: "B-ROUTE" }],
        };
        expect((await app.request(path, { method: "POST", body: JSON.stringify(payload) })).status).toBe(401);
        const noReceive = await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCreate, ...LOCAL_PURCHASE_KEYS]);
        expect((await send(noReceive, "POST", path, payload)).status).toBe(403);
        expect((await send(tokens.local, "POST", path, { ...payload, received_on: undefined })).status).toBe(422);
        expect((await send(tokens.local, "POST", path, { ...payload, items: [{ po_item_slug: ctx.po.po_item_slugs[0], received_qty: 60, sj_qty: 60 }] })).status).toBe(422);
        expect((await send(tokens.local, "POST", path, { ...payload, items: [{ po_item_slug: ctx.po.po_item_slugs[0], received_qty: 0 }] })).status).toBe(422);

        const first = await send(tokens.local, "POST", path, payload);
        expect(first.status).toBe(201);
        const body = await first.json() as IncomingBody;
        expect(ResponseQCIncomingSchema.safeParse(body.data).success).toBe(true);
        expect(body.data.status).toBe("QUANTITY_CHECK");
        const retry = await send(tokens.local, "POST", path, payload);
        expect(retry.status).toBe(200);
        expect(await prisma.loggingActivity.count({ where: { description: { contains: `Received QC Incoming` } } })).toBe(1);
        expect(await prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } })).toBe(1);
    });
});

describe("POST /qc/incoming/:slug/counts and /corrections", () => {
    const receiveOne = async () => {
        const created = await (await send(tokens.local, "POST", BASE, createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 100 }] }))).json() as IncomingBody;
        const received = await send(tokens.local, "POST", `${BASE}/${created.data.slug}/receive`, {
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
        expect((await send(tokens.local, "POST", countPath, { ...countBody, count_items: [{ ...countBody.count_items[0], reason: undefined }] })).status).toBe(422);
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
        const noCorrect = await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCount, ...LOCAL_PURCHASE_KEYS]);
        expect((await send(noCorrect, "POST", correctionPath, correctionBody)).status).toBe(403);
        // RECEIVE and COUNT corrections also need the Purchase category reverse key.
        const noReverse = await token([...QC_INCOMING_KEYS, PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localReceive]);
        expect((await send(noReverse, "POST", correctionPath, correctionBody)).status).toBe(403);
        expect((await send(tokens.local, "POST", correctionPath, { ...correctionBody, expected_po_version: undefined })).status).toBe(422);
        expect((await send(tokens.local, "POST", correctionPath, { ...correctionBody, correction_kind: "OTHER" })).status).toBe(422);
        const corrected = await send(tokens.local, "POST", correctionPath, correctionBody);
        expect(corrected.status).toBe(201);
        expect(await prisma.loggingActivity.count({ where: { description: { contains: "Corrected QC Incoming" } } })).toBe(1);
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
        const created = await (await send(tokens.local, "POST", BASE, createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 100 }] }))).json() as IncomingBody;
        const received = await (await send(tokens.local, "POST", `${BASE}/${created.data.slug}/receive`, {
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

    test("create, its replay, edit, cancel, and receive return 403 without the category read key", async () => {
        const actor = await noCategoryRead();
        expect((await send(actor, "POST", BASE, createInput(ctx))).status).toBe(403);
        expect(await prisma.qCIncoming.count()).toBe(0);

        // The same account (TEST_STAFF_ID) created the Incoming while it held the read key; the replay needs it again.
        const payload = createInput(ctx);
        const created = await (await send(tokens.local, "POST", BASE, payload)).json() as IncomingBody;
        expect((await send(actor, "POST", BASE, payload)).status).toBe(403);

        const slug = created.data.slug;
        expect((await send(actor, "PATCH", `${BASE}/${slug}`, { expected_version: 1, idempotency_key: crypto.randomUUID(), notes: "x" })).status).toBe(403);
        expect((await send(actor, "POST", `${BASE}/${slug}/cancel`, { expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Batal" })).status).toBe(403);
        expect((await send(actor, "POST", `${BASE}/${slug}/receive`, {
            expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
            items: [{ po_item_slug: ctx.po.po_item_slugs[0], received_qty: 60 }],
        })).status).toBe(403);
        const after = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug }, select: { status: true, version: true } });
        expect(after).toEqual({ status: "AWAITING_RECEIPT", version: 1 });
    });

    test("counts and RECEIVE corrections return 403 without the category read key", async () => {
        const actor = await noCategoryRead();
        const created = await (await send(tokens.local, "POST", BASE, createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 100 }] }))).json() as IncomingBody;
        const received = await (await send(tokens.local, "POST", `${BASE}/${created.data.slug}/receive`, {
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
