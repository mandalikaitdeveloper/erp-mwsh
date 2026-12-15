import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { ResponseQCPenyerahanPrintSchema, ResponseQCPenyerahanSchema } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { seedItemTrackingPo } from "../../purchase/tracking/tracking.fixture.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { cleanupDirectScenario } from "../incoming/incoming.direct.fixture.js";
import { fakeS3Storage, LOCAL_PURCHASE_KEYS, SYSTEM_ACTOR } from "../incoming/incoming.fixture.js";
import { countAllLots, receiveAtQc, seedItemQcContext, shipToQc, type ItemQcContext } from "../qc-item.fixture.js";

// S4-2b T17: the `Penyerahan` routes through app.request (L558). Keys: read (list, detail, print), submit, reverse, and the category
// key of the PO supplier (N12: read, and receive for the submit, reverse for the reverse). The set-up runs the real services.
// bun test --serial src/test/qc/penyerahan/penyerahan.routes.test.ts
const BASE = "/api/app/qc/penyerahan";
const ROLL_LINE = { unit: "ROLL", ratio: 500, item_unit: "PCS" };
const ALL_PERMS = getAllPermissions().map((permission) => permission.key);
const PENYERAHAN_KEYS = [PERMISSIONS.qc.penyerahanRead, PERMISSIONS.qc.penyerahanSubmit, PERMISSIONS.qc.penyerahanReverse];

fakeS3Storage();

const token = (perms: string[], is_system = false, sub = TEST_STAFF_ID) =>
    encryptAccess({ sub, role: is_system ? "superadmin" : "staff", perms, is_system, email: is_system ? "superadmin@test.local" : "staff@test.local" });
const tokens = { super: "", none: "", full: "", readOnly: "", handover: "", noReceive: "", noReverse: "", incomingRead: "" };
beforeAll(async () => {
    tokens.super = await token(ALL_PERMS, true, TEST_SUPERADMIN_ID);
    tokens.none = await token([]);
    tokens.full = await token([...PENYERAHAN_KEYS, ...LOCAL_PURCHASE_KEYS]);
    tokens.readOnly = await token([PERMISSIONS.qc.penyerahanRead, ...LOCAL_PURCHASE_KEYS]);
    // AC53: a role row with only the removed handover key.
    tokens.handover = await token(["qc:handover:write", ...LOCAL_PURCHASE_KEYS]);
    tokens.noReceive = await token([...PENYERAHAN_KEYS, PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localReverse]);
    tokens.noReverse = await token([...PENYERAHAN_KEYS, PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localReceive]);
    tokens.incomingRead = await token([PERMISSIONS.qc.incomingRead, ...LOCAL_PURCHASE_KEYS]);
});
beforeEach(cleanupDirectScenario);
afterEach(cleanupDirectScenario);

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const get = (t: string, path: string) => app.request(path, { headers: auth(t) });
const post = (t: string, path: string, payload: unknown) =>
    app.request(path, { method: "POST", headers: { ...auth(t), "content-type": "application/json" }, body: JSON.stringify(payload) });
type Data = {
    slug: string; version: number; penyerahan_number: string; status: string; replayed?: boolean; total: number;
    items: Array<{ slug: string; created_at: string }>; penyerahan: Array<Record<string, unknown>>; lines: Array<Record<string, unknown>>;
};
type Json = { code?: string; details?: Array<{ path: Array<string | number>; message: string }>; data: Data };
const body = async (response: Response) => (await response.json()) as Json;

type Seeded = { ctx: ItemQcContext; incomingSlug: string; incomingId: string; lotId: string };
/**
 * One incoming of 3 units of an item PO, received, counted, and decided GOOD 3 (the real services); a GOOD decision creates the DRAFT.
 * `base` puts the incoming of another category in the Warehouses of an earlier one.
 */
const seedDecided = async (input: { category?: "LOCAL" | "IMPORT"; base?: ItemQcContext; roll?: boolean } = {}): Promise<Seeded> => {
    // A second PO of a `base` reuses the Warehouses of the first (the main marks stay on its W1).
    const poInput = { quantities: [3], ...(input.category && { category: input.category }), ...(input.roll && { lines: [ROLL_LINE] }) };
    const ctx: ItemQcContext = input.base
        ? { ...input.base, po: await seedItemTrackingPo(poInput) }
        : await seedItemQcContext({ ordered: [3], ...(input.category && { category: input.category }), ...(input.roll && { lines: [ROLL_LINE] }) });
    const created = await shipToQc(ctx, 3);
    await receiveAtQc(ctx, created.slug, [{ qty: 3 }]);
    const counted = await countAllLots(created.slug);
    const lot = counted.items![0]!.lots[0]!;
    await incomingService.recordDecisions(created.slug, {
        expected_version: counted.version, idempotency_key: crypto.randomUUID(),
        decision_items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, good_qty: 3, reject_qty: 0 }],
    }, SYSTEM_ACTOR);
    const incoming = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: created.slug }, select: { id: true } });
    const lotRow = await prisma.qCLot.findUniqueOrThrow({ where: { slug: lot.slug }, select: { id: true } });
    return { ctx, incomingSlug: created.slug, incomingId: incoming.id, lotId: lotRow.id };
};
const draftOf = (incomingSlug: string) =>
    prisma.qCPenyerahan.findFirstOrThrow({ where: { incoming: { slug: incomingSlug }, status: "DRAFT" }, include: { lines: { orderBy: { id: "asc" } } } });
type Draft = Awaited<ReturnType<typeof draftOf>>;
const submitBody = (draft: Draft, qty = 3, key = crypto.randomUUID()) => ({
    expected_version: draft.version, idempotency_key: key, lines: [{ line_slug: draft.lines[0]!.slug, qty }],
});
const movementCount = (ctx: ItemQcContext) => prisma.itemStockMovement.count({ where: { item_id: ctx.po.item_ids[0]! } });

describe("authentication (401)", () => {
    test("the five routes answer 401 without a token", async () => {
        expect((await app.request(BASE)).status).toBe(401);
        expect((await app.request(`${BASE}/qcp-x`)).status).toBe(401);
        expect((await app.request(`${BASE}/qcp-x/print-data`)).status).toBe(401);
        expect((await app.request(`${BASE}/qcp-x/submit`, { method: "POST", body: "{}" })).status).toBe(401);
        expect((await app.request(`${BASE}/qcp-x/reverse`, { method: "POST", body: "{}" })).status).toBe(401);
    });
});

describe("AC53: the keys and the removed handover key", () => {
    test("without qc:penyerahan:submit → 403 on submit; without :reverse → 403 on reverse; read keys pass", async () => {
        const seeded = await seedDecided();
        const draft = await draftOf(seeded.incomingSlug);
        const base = `${BASE}/${draft.slug}`;

        expect((await get(tokens.none, BASE)).status).toBe(403);
        expect((await get(tokens.none, base)).status).toBe(403);
        expect((await get(tokens.none, `${base}/print-data`)).status).toBe(403);
        expect((await post(tokens.readOnly, `${base}/submit`, submitBody(draft))).status).toBe(403);
        expect((await post(tokens.readOnly, `${base}/reverse`, { expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Salah" })).status).toBe(403);
        expect((await get(tokens.readOnly, base)).status).toBe(200);
        expect((await get(tokens.readOnly, BASE)).status).toBe(200);
    });

    test("a role row with only qc:handover:write → 403 on both writes and on the reads; no create route exists", async () => {
        const seeded = await seedDecided();
        const draft = await draftOf(seeded.incomingSlug);
        const base = `${BASE}/${draft.slug}`;

        expect((await post(tokens.handover, `${base}/submit`, submitBody(draft))).status).toBe(403);
        expect((await post(tokens.handover, `${base}/reverse`, { expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Salah" })).status).toBe(403);
        expect((await get(tokens.handover, base)).status).toBe(403);
        // No create route and no line edit route (BR40): a full-key token and the system token get 404.
        for (const t of [tokens.full, tokens.super]) {
            expect((await post(t, BASE, { incoming_slug: seeded.incomingSlug })).status).toBe(404);
            expect((await app.request(base, { method: "PATCH", headers: { ...auth(t), "content-type": "application/json" }, body: "{}" })).status).toBe(404);
            expect((await app.request(base, { method: "DELETE", headers: auth(t) })).status).toBe(404);
        }
        expect((await prisma.qCPenyerahan.findUniqueOrThrow({ where: { id: draft.id } })).status).toBe("DRAFT");
    });
});

describe("category scope (N12)", () => {
    test("an IMPORT document with only the LOCAL category keys → 403 on detail, print, submit, reverse; the system token passes", async () => {
        const local = await seedDecided();
        const imported = await seedDecided({ category: "IMPORT", base: local.ctx });
        const draft = await draftOf(imported.incomingSlug);
        const base = `${BASE}/${draft.slug}`;
        const reverseBody = { expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Salah" };

        expect((await get(tokens.full, base)).status).toBe(403);
        expect((await get(tokens.full, `${base}/print-data`)).status).toBe(403);
        expect((await post(tokens.full, `${base}/submit`, submitBody(draft))).status).toBe(403);
        expect((await post(tokens.full, `${base}/reverse`, reverseBody)).status).toBe(403);
        expect((await prisma.qCPenyerahan.findUniqueOrThrow({ where: { id: draft.id } })).status).toBe("DRAFT");

        const posted = await post(tokens.super, `${base}/submit`, submitBody(draft));
        expect(posted.status).toBe(200);
        const after = (await body(posted)).data;
        expect((await get(tokens.full, base)).status).toBe(403);
        expect((await get(tokens.full, `${base}/print-data`)).status).toBe(403);
        expect((await post(tokens.full, `${base}/reverse`, { ...reverseBody, expected_version: after.version })).status).toBe(403);
        expect((await get(tokens.super, `${base}/print-data`)).status).toBe(200);
    });

    test("submit needs the category :receive and reverse needs :reverse", async () => {
        const seeded = await seedDecided();
        const draft = await draftOf(seeded.incomingSlug);
        const base = `${BASE}/${draft.slug}`;

        expect((await post(tokens.noReceive, `${base}/submit`, submitBody(draft))).status).toBe(403);
        expect((await prisma.qCPenyerahan.findUniqueOrThrow({ where: { id: draft.id } })).status).toBe("DRAFT");
        const posted = await post(tokens.full, `${base}/submit`, submitBody(draft));
        expect(posted.status).toBe(200);
        const version = (await body(posted)).data.version as number;
        const reverseBody = { expected_version: version, idempotency_key: crypto.randomUUID(), reason: "Salah serah" };
        expect((await post(tokens.noReverse, `${base}/reverse`, reverseBody)).status).toBe(403);
        expect((await prisma.qCPenyerahan.findUniqueOrThrow({ where: { id: draft.id } })).status).toBe("POSTED");
        const reversed = await post(tokens.full, `${base}/reverse`, reverseBody);
        expect(reversed.status).toBe(200);
        expect((await body(reversed)).data).toMatchObject({ status: "REVERSED", reverse_reason: "Salah serah" });
    });

    test("an unknown slug answers 404 for every route", async () => {
        expect((await get(tokens.full, `${BASE}/qcp-unknown`)).status).toBe(404);
        expect((await get(tokens.full, `${BASE}/qcp-unknown/print-data`)).status).toBe(404);
        expect((await post(tokens.full, `${BASE}/qcp-unknown/submit`, { expected_version: 1, idempotency_key: crypto.randomUUID(), lines: [{ line_slug: "x", qty: 1 }] })).status).toBe(404);
        expect((await post(tokens.full, `${BASE}/qcp-unknown/reverse`, { expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Salah" })).status).toBe(404);
    });
});

describe("AC51 route part: the submit body", () => {
    test("a line_slug of another DRAFT → 422 QC_PENYERAHAN_LINE_INVALID at lines.0.line_slug, and nothing posts", async () => {
        const first = await seedDecided();
        const second = await seedDecided({ base: first.ctx });
        const draft = await draftOf(first.incomingSlug);
        const other = await draftOf(second.incomingSlug);
        const baseline = await movementCount(first.ctx);

        const response = await post(tokens.full, `${BASE}/${draft.slug}/submit`, { ...submitBody(draft), lines: [{ line_slug: other.lines[0]!.slug, qty: 1 }] });

        expect(response.status).toBe(422);
        const error = await body(response);
        expect(error.code).toBe("QC_PENYERAHAN_LINE_INVALID");
        expect(error.details?.[0]?.path).toEqual(["lines", 0, "line_slug"]);
        expect(await movementCount(first.ctx)).toBe(baseline);
        expect((await prisma.qCPenyerahan.findUniqueOrThrow({ where: { id: draft.id } })).status).toBe("DRAFT");
    });

    test("0 lines, 201 lines, and a duplicate line_slug → 400 at the route", async () => {
        const seeded = await seedDecided();
        const draft = await draftOf(seeded.incomingSlug);
        const path = `${BASE}/${draft.slug}/submit`;
        const lineSlug = draft.lines[0]!.slug;

        const empty = await post(tokens.full, path, { ...submitBody(draft), lines: [] });
        expect(empty.status).toBe(400);
        expect((await body(empty)).details?.[0]?.path).toEqual(["lines"]);
        const many = await post(tokens.full, path, { ...submitBody(draft), lines: Array.from({ length: 201 }, (_, index) => ({ line_slug: `${lineSlug}-${index}`, qty: 1 })) });
        expect(many.status).toBe(400);
        const duplicate = await post(tokens.full, path, { ...submitBody(draft), lines: [{ line_slug: lineSlug, qty: 1 }, { line_slug: lineSlug, qty: 1 }] });
        expect(duplicate.status).toBe(400);
        expect((await body(duplicate)).details?.[0]?.path).toEqual(["lines", 1, "line_slug"]);
        expect((await post(tokens.full, path, { ...submitBody(draft), unexpected: true })).status).toBe(400);
        expect((await post(tokens.full, `${BASE}/${draft.slug}/reverse`, { expected_version: 1, idempotency_key: crypto.randomUUID() })).status).toBe(400);
    });
});

describe("AC54 route part: the idempotency key", () => {
    test("the same key and payload → the same document and no second posting; another payload → 409 IDEMPOTENCY_CONFLICT", async () => {
        const seeded = await seedDecided();
        const draft = await draftOf(seeded.incomingSlug);
        const path = `${BASE}/${draft.slug}/submit`;
        const payload = submitBody(draft, 2);
        const baseline = await movementCount(seeded.ctx);

        const first = await post(tokens.full, path, payload);
        expect(first.status).toBe(200);
        const firstData = (await body(first)).data;
        expect(ResponseQCPenyerahanSchema.safeParse(firstData).success).toBe(true);
        expect(firstData.replayed).toBe(false);
        const afterFirst = await movementCount(seeded.ctx);
        expect(afterFirst - baseline).toBe(2);

        const replay = await post(tokens.full, path, payload);
        expect(replay.status).toBe(200);
        const replayData = (await body(replay)).data;
        expect(replayData).toMatchObject({ slug: firstData.slug, penyerahan_number: firstData.penyerahan_number, replayed: true });
        expect(await movementCount(seeded.ctx)).toBe(afterFirst);

        const conflict = await post(tokens.full, path, { ...payload, lines: [{ line_slug: draft.lines[0]!.slug, qty: 1 }] });
        expect(conflict.status).toBe(409);
        expect((await body(conflict)).code).toBe("IDEMPOTENCY_CONFLICT");
        expect(await movementCount(seeded.ctx)).toBe(afterFirst);
    });
});

describe("activity log (S02) and act-as (S14)", () => {
    test("submit and reverse each write one activity log line; a replay writes none", async () => {
        const seeded = await seedDecided();
        const draft = await draftOf(seeded.incomingSlug);
        const payload = submitBody(draft);
        const logged = (needle: string) => prisma.loggingActivity.count({ where: { description: { contains: needle } } });

        const submitted = await post(tokens.full, `${BASE}/${draft.slug}/submit`, payload);
        const doc = (await body(submitted)).data;
        expect(await logged(doc.penyerahan_number)).toBe(1);
        await post(tokens.full, `${BASE}/${draft.slug}/submit`, payload);
        expect(await logged(doc.penyerahan_number)).toBe(1);

        const reverseBody = { expected_version: doc.version, idempotency_key: crypto.randomUUID(), reason: "Salah serah" };
        expect((await post(tokens.full, `${BASE}/${draft.slug}/reverse`, reverseBody)).status).toBe(200);
        expect(await logged(doc.penyerahan_number)).toBe(2);
        await post(tokens.full, `${BASE}/${draft.slug}/reverse`, reverseBody);
        expect(await logged(doc.penyerahan_number)).toBe(2);
    });
});

describe("AC67: list, detail, print, and the incoming detail", () => {
    const insertDocuments = async (seeded: Seeded, count: number, input: { reversed?: number; prefix: string; destinationId: string; startAt: number }) => {
        const incoming = await prisma.qCIncoming.findUniqueOrThrow({ where: { id: seeded.incomingId }, select: { qc_warehouse_id: true } });
        for (let index = 0; index < count; index += 1) {
            const reversed = index < (input.reversed ?? 0);
            await prisma.qCPenyerahan.create({
                data: {
                    slug: `${input.prefix}-${index}`, penyerahan_number: `${input.prefix.toUpperCase()}-${String(index).padStart(3, "0")}`,
                    status: reversed ? "REVERSED" : "POSTED", incoming_id: seeded.incomingId, qc_warehouse_id: incoming.qc_warehouse_id,
                    destination_kind: "RM", destination_warehouse_id: input.destinationId,
                    submitted_by: "staff@test.local", submitted_by_id: TEST_STAFF_ID, submitted_at: new Date(input.startAt + index * 1000),
                    created_at: new Date(input.startAt + index * 1000),
                    ...(reversed && { reversed_by: "staff@test.local", reversed_by_id: TEST_STAFF_ID, reversed_at: new Date(input.startAt + index * 1000), reverse_reason: "Uji" }),
                    lines: { create: { slug: `${input.prefix}-${index}-l`, lot_id: seeded.lotId, qty: 1, posting_group_id: crypto.randomUUID(), ...(reversed && { reverse_posting_group_id: crypto.randomUUID() }) } },
                },
            });
        }
    };

    test("60 LOCAL and 5 IMPORT documents: page 1 has 50 LOCAL rows newest first, page 2 has 10; the DRAFT has no number and the current main holder; POSTED total 58", async () => {
        const local = await seedDecided();
        const imported = await seedDecided({ category: "IMPORT", base: local.ctx });
        const past = Date.now() - 3_600_000;
        // 59 stored documents (58 POSTED and 1 REVERSED) older than the real DRAFT of the first incoming: 60 LOCAL in all.
        await insertDocuments(local, 59, { reversed: 1, prefix: "qcpt-l", destinationId: local.ctx.warehouses.w1.id, startAt: past });
        await insertDocuments(imported, 5, { prefix: "qcpt-i", destinationId: local.ctx.warehouses.w1.id, startAt: past });

        const first = await body(await get(tokens.full, `${BASE}?take=50&page=1`));
        expect(first.data.total).toBe(60);
        expect(first.data.items).toHaveLength(50);
        const slugs = first.data.items.map((row: { slug: string }) => row.slug);
        expect(slugs.some((slug: string) => slug.startsWith("qcpt-i"))).toBe(false);
        expect(first.data.items[0]).toMatchObject({
            status: "DRAFT", penyerahan_number: null, destination_kind: "RM", line_count: 1, submitted_at: null,
            incoming: { slug: local.incomingSlug }, destination_warehouse: { slug: local.ctx.warehouses.w1.slug },
        });
        const stamps = first.data.items.map((row: { created_at: string }) => Date.parse(row.created_at));
        expect([...stamps].sort((a, b) => b - a)).toEqual(stamps);
        const second = await body(await get(tokens.full, `${BASE}?take=50&page=2`));
        expect(second.data.items).toHaveLength(10);
        expect(second.data.total).toBe(60);

        const posted = await body(await get(tokens.full, `${BASE}?status=POSTED&take=50`));
        expect(posted.data.total).toBe(58);
        const withImport = await body(await get(tokens.super, `${BASE}?take=500`));
        // 60 LOCAL, the 5 stored IMPORT documents, and the real IMPORT DRAFT of the second incoming.
        expect(withImport.data.total).toBe(66);
        expect((await get(tokens.none, BASE)).status).toBe(403);
        expect((await get(tokens.full, `${BASE}?take=501`)).status).toBe(422);
    });

    test("the print of a POSTED document has number, submitter, Q, the main Warehouse, and lines with ROLL and its PCS; a DRAFT answers 409", async () => {
        const seeded = await seedDecided({ roll: true });
        const draft = await draftOf(seeded.incomingSlug);
        const base = `${BASE}/${draft.slug}`;

        const draftPrint = await get(tokens.full, `${base}/print-data`);
        expect(draftPrint.status).toBe(409);
        expect((await body(draftPrint)).code).toBe("QC_PENYERAHAN_STATE_INVALID");

        expect((await post(tokens.full, `${base}/submit`, submitBody(draft, 2))).status).toBe(200);
        const printed = await get(tokens.full, `${base}/print-data`);
        expect(printed.status).toBe(200);
        const data = (await body(printed)).data;
        expect(ResponseQCPenyerahanPrintSchema.safeParse(data).success).toBe(true);
        expect(data.penyerahan_number).toMatch(/^QCP-\d{6}-\d{5}$/);
        expect(data).toMatchObject({
            status: "POSTED", submitted_by: "staff@test.local",
            qc_warehouse: { slug: seeded.ctx.qcWarehouse.slug }, destination_warehouse: { slug: seeded.ctx.warehouses.w1.slug },
        });
        expect(data.lines).toHaveLength(1);
        expect(data.lines[0]).toMatchObject({ qty: 2, unit: { name: "ROLL" }, item_unit_qty: 1000, item_unit: { name: "PCS" } });

        const detail = await body(await get(tokens.full, base));
        expect(ResponseQCPenyerahanSchema.safeParse(detail.data).success).toBe(true);
        expect(detail.data).toMatchObject({ status: "POSTED", qc_warehouse: { slug: seeded.ctx.qcWarehouse.slug } });
    });

    test("the incoming detail lists penyerahan[]: the DRAFT with the current main holder, then the posted document", async () => {
        const seeded = await seedDecided();
        const draft = await draftOf(seeded.incomingSlug);
        const detailOf = async () => body(await get(tokens.incomingRead, `/api/app/qc/incoming/${seeded.incomingSlug}`));

        const before = await detailOf();
        expect(ResponseQCIncomingSchema.safeParse(before.data).success).toBe(true);
        expect(before.data.penyerahan).toEqual([{
            slug: draft.slug, penyerahan_number: null, status: "DRAFT", destination_kind: "RM",
            destination_warehouse: { slug: seeded.ctx.warehouses.w1.slug, name: expect.any(String) },
            line_count: 1, submitted_at: null, submitted_by: null,
        }]);

        const posted = (await body(await post(tokens.full, `${BASE}/${draft.slug}/submit`, submitBody(draft)))).data;
        const after = await detailOf();
        expect(after.data.penyerahan).toHaveLength(1);
        expect(after.data.penyerahan[0]).toMatchObject({
            slug: draft.slug, status: "POSTED", penyerahan_number: posted.penyerahan_number, submitted_by: "staff@test.local", line_count: 1,
        });
    });
});
