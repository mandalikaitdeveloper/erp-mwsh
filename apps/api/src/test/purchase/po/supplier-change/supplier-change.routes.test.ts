import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
    ResponseSupplierChangePreviewSchema,
    ResponseSupplierChangeSchema,
    ResponseSupplierOptionsSchema,
} from "@erp/shared/purchase/po/supplier-change/supplier-change.schema";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../../setup.js";
import { actAsTokenFor, cleanupActAsPair, createActAsPair, endActAs } from "../../../forecast/sign-off/sign-off.route-helpers.js";
import { poItemFixture, type PoItemRef } from "../po-item.fixture.js";

// T24 (be-supplier; README BR6, BR18, BR21; AC9, AC30, AB2, AB3; api.md → Supplier change, Activity log): the three routes of the
// supplier change. A scene is a LOCAL draft with one line of Botol; HELICONIA (LOCAL) holds it, SINAR (LOCAL) and OCEAN (IMPORT)
// link to Botol. The service rules have their own suites; this file proves the route chain, the permission keys, and the log.

const PREFIX = "SCR-";
const base = "/api/app/purchase/po";
const ACTOR_EMAIL = "supplier-change-routes@test.local";
const STAFF_EMAIL = "staff@test.local";
const fixture = poItemFixture(PREFIX);
const NOTE = "Harga lebih murah di supplier baru";

const envelope = <T extends z.ZodType>(schema: T) => z.object({ status: z.literal("success"), data: schema });
const claims = { sub: TEST_STAFF_ID, email: STAFF_EMAIL, role: "staff", position_id: 2, is_system: false };
const tokenOf = (perms: string[]) => encryptAccess({ ...claims, perms });
const LOCAL_WRITE = ["purchase:po:local:write", "purchase:po:local:read"];
let localToken = "";
let importOnlyToken = "";
let localImportToken = "";
let readOnlyToken = "";
let noneToken = "";
let systemToken = "";

const tagOf = (): string => randomUUID().slice(0, 8);
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const get = (path: string, token?: string) => app.request(`${base}${path}`, { headers: token ? auth(token) : {} });
const post = (path: string, body: unknown, token?: string) => app.request(`${base}${path}`, {
    method: "POST", headers: { "content-type": "application/json", ...(token ? auth(token) : {}) }, body: JSON.stringify(body),
});

async function cleanup(): Promise<void> {
    await prisma.purchaseOrderActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: "po-supplier-change:" } } });
    await prisma.loggingActivity.deleteMany({ where: { description: { contains: PREFIX.toLowerCase() } } });
    await fixture.cleanup();
    await prisma.supplier.deleteMany({ where: { code: { startsWith: `${PREFIX}S-` } } });
}

beforeAll(async () => {
    await cleanup();
    localToken = await tokenOf(LOCAL_WRITE);
    importOnlyToken = await tokenOf(["purchase:po:import:write", "purchase:po:import:read"]);
    localImportToken = await tokenOf([...LOCAL_WRITE, "purchase:po:import:write"]);
    readOnlyToken = await tokenOf(["purchase:po:local:read", "purchase:po:import:read", "purchase:po:fragrance:read"]);
    noneToken = await tokenOf([]);
    systemToken = await encryptAccess({ ...claims, sub: TEST_SUPERADMIN_ID, email: "superadmin@test.local", is_system: true, perms: [] });
});
afterEach(cleanup);
afterAll(async () => {
    await cleanup();
    await cleanupActAsPair();
});

type Scene = { slug: string; poId: string; lineSlug: string; botol: PoItemRef; heliconia: { id: number }; sinar: { slug: string; id: number }; ocean: { slug: string; id: number } };

async function seedScene(): Promise<Scene> {
    const heliconia = await fixture.createSupplier("heliconia");
    const sinar = await fixture.createSupplier("sinar");
    const ocean = await prisma.supplier.create({
        data: { code: `${PREFIX}S-ocean`, slug: `${PREFIX}supplier-ocean`.toLowerCase(), name: `${PREFIX}S ocean`, source: "IMPORT", currency: "IDR", updated_by: ACTOR_EMAIL },
    });
    const botol = await fixture.createItem(`${PREFIX}botol`);
    await fixture.linkSupplier(botol.id, heliconia.id, 100);
    await fixture.linkSupplier(botol.id, sinar.id, 90);
    await fixture.linkSupplier(botol.id, ocean.id, 80);
    const unit = await prisma.unit.findUniqueOrThrow({ where: { id: botol.unitId } });
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `${PREFIX}po-${tagOf()}`.toLowerCase(), supplier_id: heliconia.id, source: "MANUAL", status: "DRAFT", currency: "IDR", exchange_rate: 1, version: 1,
            po_date: new Date(Date.UTC(2026, 11, 1)), subtotal_amount: 10_000, subtotal_amount_idr: 10_000, total_amount: 10_000, total_amount_idr: 10_000,
            supplier_payable_amount: 10_000, supplier_payable_amount_idr: 10_000, created_by: ACTOR_EMAIL, updated_by: ACTOR_EMAIL,
        },
    });
    const line = await prisma.purchaseOrderItem.create({
        data: {
            slug: `${PREFIX}line-${tagOf()}`.toLowerCase(), po_id: po.id, item_id: botol.id, item_type: "RM", unit_id: botol.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
            rm_code_snapshot: botol.sku, rm_name_snapshot: "Botol", rm_uom_snapshot: unit.name, ordered_qty: 100, cancelled_qty: 0, manual_qty: 100, manual_reason: "Stok",
            unit_price: 100, unit_price_idr: 100, line_total: 10_000, line_total_idr: 10_000,
        },
        select: { slug: true },
    });
    return { slug: po.slug, poId: po.id, lineSlug: line.slug, botol, heliconia, sinar, ocean };
}

const changeBody = (supplierSlug: string, extra: Record<string, unknown> = {}) => ({
    expected_version: 1, supplier_slug: supplierSlug, note: NOTE, idempotency_key: randomUUID(), ...extra,
});
const previewBody = (supplierSlug: string, extra: Record<string, unknown> = {}) => ({ expected_version: 1, supplier_slug: supplierSlug, ...extra });

const stateOf = async (scene: Scene) => ({
    po: await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: scene.poId }, select: { supplier_id: true, version: true, total_amount: true } }),
    changes: await prisma.purchaseOrderChange.count({ where: { po_id: scene.poId } }),
    keys: await prisma.purchaseOrderActionRequest.count({ where: { idempotency_scope: { startsWith: "po-supplier-change:" } } }),
    logs: await prisma.loggingActivity.count({ where: { description: { contains: scene.slug } } }),
});

describe("401 and 403 (S01, T02)", () => {
    test("401 without a token on the options, preview, and write routes", async () => {
        const scene = await seedScene();

        expect((await get(`/${scene.slug}/supplier-options`)).status).toBe(401);
        expect((await post(`/${scene.slug}/supplier-change/preview`, previewBody(scene.sinar.slug))).status).toBe(401);
        expect((await post(`/${scene.slug}/supplier-change`, changeBody(scene.sinar.slug))).status).toBe(401);
    });

    test("403 for a token without a :write key (none, or read keys only); nothing changes", async () => {
        const scene = await seedScene();
        const before = await stateOf(scene);

        for (const token of [noneToken, readOnlyToken]) {
            expect((await get(`/${scene.slug}/supplier-options`, token)).status).toBe(403);
            expect((await post(`/${scene.slug}/supplier-change/preview`, previewBody(scene.sinar.slug), token)).status).toBe(403);
            expect((await post(`/${scene.slug}/supplier-change`, changeBody(scene.sinar.slug), token)).status).toBe(403);
        }

        expect(await stateOf(scene)).toEqual(before);
    });

    test("S05: a token with only the import :write key gets 403 on a LOCAL draft (the old category)", async () => {
        const scene = await seedScene();
        const before = await stateOf(scene);

        expect((await get(`/${scene.slug}/supplier-options`, importOnlyToken)).status).toBe(403);
        expect((await post(`/${scene.slug}/supplier-change`, changeBody(scene.ocean.slug), importOnlyToken)).status).toBe(403);

        expect(await stateOf(scene)).toEqual(before);
    });

    test("404 for an unknown draft slug", async () => {
        expect((await get(`/${PREFIX.toLowerCase()}missing/supplier-options`, systemToken)).status).toBe(404);
    });
});

describe("AC9, AB3: a LOCAL-only buyer and an IMPORT supplier (BR6)", () => {
    test("the LOCAL buyer gets 403 to OCEAN and nothing changes; with the import :write key the change works and the draft is IMPORT", async () => {
        const scene = await seedScene();
        const before = await stateOf(scene);

        const refused = await post(`/${scene.slug}/supplier-change`, changeBody(scene.ocean.slug), localToken);

        expect(refused.status).toBe(403);
        expect(await stateOf(scene)).toEqual(before);

        const allowed = await post(`/${scene.slug}/supplier-change`, changeBody(scene.ocean.slug), localImportToken);

        expect(allowed.status).toBe(200);
        const body = envelope(ResponseSupplierChangeSchema).parse(await allowed.json());
        expect(body.data).toMatchObject({ origin: { slug: scene.slug, version: 2, line_count: 1 }, target: null, replayed: false });
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: scene.poId }, include: { supplier: true } });
        expect(po.supplier).toMatchObject({ id: scene.ocean.id, source: "IMPORT" });
    });
});

describe("T25 security: the preview and the options keep the category scope of BR6 (S05)", () => {
    test("the preview to a supplier of a category without the :write key answers 403 and leaks no draft", async () => {
        const scene = await seedScene();
        const before = await stateOf(scene);

        const refused = await post(`/${scene.slug}/supplier-change/preview`, previewBody(scene.ocean.slug), localToken);

        expect(refused.status).toBe(403);
        expect(await stateOf(scene)).toEqual(before);
        expect((await post(`/${scene.slug}/supplier-change/preview`, previewBody(scene.ocean.slug), localImportToken)).status).toBe(200);
    });

    test("the options list only suppliers of the categories that the token may write", async () => {
        const scene = await seedScene();

        const local = envelope(ResponseSupplierOptionsSchema).parse(await (await get(`/${scene.slug}/supplier-options`, localToken)).json()).data;
        const both = envelope(ResponseSupplierOptionsSchema).parse(await (await get(`/${scene.slug}/supplier-options`, localImportToken)).json()).data;

        expect(local.suppliers.map((row) => row.slug)).toEqual([scene.sinar.slug]);
        expect(both.suppliers.map((row) => row.slug)).toContain(scene.ocean.slug);
    });

    test("an EXISTING target draft of a category without the :write key answers 404 on the preview", async () => {
        const scene = await seedScene();
        const importDraft = await prisma.purchaseOrder.create({
            data: {
                slug: `${PREFIX}po-imp-${tagOf()}`.toLowerCase(), supplier_id: scene.ocean.id, source: "MANUAL", status: "DRAFT", currency: "IDR", exchange_rate: 1, version: 1,
                po_date: new Date(Date.UTC(2026, 11, 1)), subtotal_amount: 777_000, subtotal_amount_idr: 777_000, total_amount: 777_000, total_amount_idr: 777_000,
                supplier_payable_amount: 777_000, supplier_payable_amount_idr: 777_000, created_by: ACTOR_EMAIL, updated_by: ACTOR_EMAIL,
            },
        });
        // A second line, so that the request moves a part of the lines (the line move path).
        const tutup = await fixture.createItem(`${PREFIX}tutup`);
        await fixture.linkSupplier(tutup.id, scene.sinar.id, 50);
        await prisma.purchaseOrderItem.create({
            data: {
                slug: `${PREFIX}line-b-${tagOf()}`.toLowerCase(), po_id: scene.poId, item_id: tutup.id, item_type: "RM", unit_id: tutup.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
                rm_code_snapshot: tutup.sku, rm_name_snapshot: "Tutup", rm_uom_snapshot: "pcs", ordered_qty: 10, cancelled_qty: 0, manual_qty: 10, manual_reason: "Stok",
                unit_price: 100, unit_price_idr: 100, line_total: 1_000, line_total_idr: 1_000,
            },
        });

        const response = await post(`/${scene.slug}/supplier-change/preview`, previewBody(scene.sinar.slug, {
            line_slugs: [scene.lineSlug], target: { kind: "EXISTING", slug: importDraft.slug, expected_version: 1 },
        }), localToken);

        expect(response.status).toBe(404);
        expect(JSON.stringify(await response.json())).not.toContain("777");
    });
});

describe("the three routes resolve under /:slug (plan N8)", () => {
    test("options and preview answer 200 with the shared schemas and write nothing", async () => {
        const scene = await seedScene();
        const before = await stateOf(scene);

        const options = await get(`/${scene.slug}/supplier-options`, localToken);
        const preview = await post(`/${scene.slug}/supplier-change/preview`, previewBody(scene.sinar.slug), localToken);

        expect(options.status).toBe(200);
        const optionList = envelope(ResponseSupplierOptionsSchema).parse(await options.json()).data;
        expect(optionList.line_count).toBe(1);
        expect(optionList.suppliers.map((row) => row.slug)).toContain(scene.sinar.slug);
        expect(optionList.suppliers.map((row) => row.slug)).not.toContain(`${PREFIX}supplier-heliconia`.toLowerCase());
        expect(preview.status).toBe(200);
        const previewData = envelope(ResponseSupplierChangePreviewSchema).parse(await preview.json()).data;
        expect(previewData.blockers).toEqual([]);
        expect(previewData.lines[0]).toMatchObject({ line_slug: scene.lineSlug, unit_price_before: 100, unit_price_after: 90 });
        // The preview writes no key row, no history, and no activity log (D16).
        expect(await stateOf(scene)).toEqual(before);
    });

    test("the options query takes a line_slugs list and refuses an unknown key with 400", async () => {
        const scene = await seedScene();

        expect((await get(`/${scene.slug}/supplier-options?line_slugs=${scene.lineSlug}`, localToken)).status).toBe(200);
        expect((await get(`/${scene.slug}/supplier-options?foo=1`, localToken)).status).toBe(400);
    });
});

describe("AC30, BR21: the change note", () => {
    test("an empty or blank note, a missing note, and a note above 500 characters answer 400 on `note`; nothing changes", async () => {
        const scene = await seedScene();
        const before = await stateOf(scene);

        for (const note of ["", "   ", "\u0000\u0007", "x".repeat(501)]) {
            const res = await post(`/${scene.slug}/supplier-change`, changeBody(scene.sinar.slug, { note }), localToken);
            expect(res.status).toBe(400);
            expect(JSON.stringify(await res.json())).toContain("note");
        }
        const { note: _omitted, ...withoutNote } = changeBody(scene.sinar.slug);
        const missing = await post(`/${scene.slug}/supplier-change`, withoutNote, localToken);

        expect(missing.status).toBe(400);
        expect(await stateOf(scene)).toEqual(before);
    });

    test("a note of 500 characters passes", async () => {
        const scene = await seedScene();

        const res = await post(`/${scene.slug}/supplier-change`, changeBody(scene.sinar.slug, { note: "y".repeat(500) }), localToken);

        expect(res.status).toBe(200);
    });

    test("control characters are removed before the note is stored", async () => {
        const scene = await seedScene();

        const res = await post(`/${scene.slug}/supplier-change`, changeBody(scene.sinar.slug, { note: "Harga\u0000 lebih\u0007 murah" }), localToken);

        expect(res.status).toBe(200);
        const row = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po_id: scene.poId, type: "SUPPLIER_CHANGED" } });
        expect(row.reason).toBe("Harga lebih murah");
    });
});

describe("AB2: forged allocation and price columns (strict schema)", () => {
    test("a body with recommendation_sign_off_id, work_order_priority, a line Priority, a price, or a total answers 400 on the preview and the write", async () => {
        const scene = await seedScene();
        const before = await stateOf(scene);
        const forged: Array<Record<string, unknown>> = [
            { recommendation_sign_off_id: randomUUID() },
            { work_order_priority: "PRIORITY" },
            { priority: "PRIORITY" },
            { unit_price: 1 },
            { lines: [{ line_slug: scene.lineSlug, unit_price: 1, priority: "PRIORITY" }] },
            { total_amount: 1 },
        ];

        for (const extra of forged) {
            expect((await post(`/${scene.slug}/supplier-change`, changeBody(scene.sinar.slug, extra), localToken)).status).toBe(400);
            expect((await post(`/${scene.slug}/supplier-change/preview`, previewBody(scene.sinar.slug, extra), localToken)).status).toBe(400);
        }

        expect(await stateOf(scene)).toEqual(before);
    });
});

describe("act-as is allowed (README Actors)", () => {
    test("an act-as token with the :write key changes the supplier", async () => {
        const scene = await seedScene();
        const { actor, target } = await createActAsPair(LOCAL_WRITE);
        const token = await actAsTokenFor(actor, target, LOCAL_WRITE);
        try {
            const res = await post(`/${scene.slug}/supplier-change`, changeBody(scene.sinar.slug), token);

            expect(res.status).toBe(200);
            expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: scene.poId } })).supplier_id).toBe(scene.sinar.id);
        } finally {
            await endActAs(actor);
            await cleanupActAsPair();
        }
    });
});

describe("the activity log of the write (S02, api.md → Activity log) and the replay (BR18, S11)", () => {
    test("the write logs once with the text of api.md; the same key and body replays the first result and logs nothing more", async () => {
        const scene = await seedScene();
        const body = changeBody(scene.sinar.slug);

        const first = await post(`/${scene.slug}/supplier-change`, body, localToken);
        const second = await post(`/${scene.slug}/supplier-change`, body, localToken);

        expect(first.status).toBe(200);
        expect(second.status).toBe(200);
        const firstData = envelope(ResponseSupplierChangeSchema).parse(await first.json()).data;
        const secondData = envelope(ResponseSupplierChangeSchema).parse(await second.json()).data;
        expect(firstData.replayed).toBe(false);
        expect(secondData).toEqual({ ...firstData, replayed: true });
        const rows = await prisma.loggingActivity.findMany({ where: { description: { contains: scene.slug } } });
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ email: STAFF_EMAIL, activity: "UPDATE" });
        expect(rows[0]!.description).toBe(`Supplier Purchase Order draft diganti ${scene.slug}: ${PREFIX.toLowerCase()}supplier-heliconia → ${scene.sinar.slug}, 1 baris`);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: scene.poId, type: "SUPPLIER_CHANGED" } })).toBe(1);
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: scene.poId } })).version).toBe(2);
    });

    test("the same key with another body answers 409 IDEMPOTENCY_CONFLICT and writes no second log row", async () => {
        const scene = await seedScene();
        const key = randomUUID();

        expect((await post(`/${scene.slug}/supplier-change`, changeBody(scene.sinar.slug, { idempotency_key: key }), localToken)).status).toBe(200);
        const conflict = await post(`/${scene.slug}/supplier-change`, changeBody(scene.sinar.slug, { idempotency_key: key, note: "Catatan lain" }), localToken);

        expect(conflict.status).toBe(409);
        expect(((await conflict.json()) as { code?: string }).code).toBe("IDEMPOTENCY_CONFLICT");
        expect(await prisma.loggingActivity.count({ where: { description: { contains: scene.slug } } })).toBe(1);
    });

    test("a stale version answers 409 and writes no log row", async () => {
        const scene = await seedScene();

        const res = await post(`/${scene.slug}/supplier-change`, changeBody(scene.sinar.slug, { expected_version: 9 }), localToken);

        expect(res.status).toBe(409);
        expect(await prisma.loggingActivity.count({ where: { description: { contains: scene.slug } } })).toBe(0);
    });
});

describe("a move with a quantity per line (draft-move-panel AC5, AC6, AC14, AB2, AB3, AB4)", () => {
    const linesOf = (scene: Scene, quantity: unknown, extra: Record<string, unknown> = {}) => ({ lines: [{ line_slug: scene.lineSlug, quantity, ...extra }] });
    type ErrorBody = { message: string; code?: string; details?: Array<{ path: Array<string | number>; message: string }> };
    const errorOf = async (response: Response) => (await response.json()) as ErrorBody;
    const paths = (body: ErrorBody) => (body.details ?? []).map((detail) => detail.path.join("."));

    test("200: the preview and the write to the current supplier parse with the shared schemas; the log says that lines moved", async () => {
        const scene = await seedScene();
        const current = (await prisma.supplier.findUniqueOrThrow({ where: { id: scene.heliconia.id } })).slug;

        const preview = await post(`/${scene.slug}/supplier-change/preview`, previewBody(current, linesOf(scene, 40)), localToken);
        const write = await post(`/${scene.slug}/supplier-change`, changeBody(current, { ...linesOf(scene, 40), note: "" }), localToken);

        expect([preview.status, write.status]).toEqual([200, 200]);
        expect(envelope(ResponseSupplierChangePreviewSchema).parse(await preview.json()).data).toMatchObject({ blockers: [], drafts: [{ total_after: 6000 }, { total_after: 4000 }] });
        const { data } = envelope(ResponseSupplierChangeSchema).parse(await write.json());
        expect(data).toMatchObject({ origin: { slug: scene.slug, version: 2, line_count: 1 }, target: { created: true, version: 1 }, replayed: false });
        const logs = await prisma.loggingActivity.findMany({ where: { description: { contains: scene.slug } } });
        expect(logs.map((row) => row.description)).toEqual([`Baris Purchase Order draft dipindah ${scene.slug}: 1 baris ke ${data.target!.slug}`]);
    });

    test("401 without a token and 403 with read keys only; nothing changes", async () => {
        const scene = await seedScene();
        const before = await stateOf(scene);
        const body = changeBody(scene.sinar.slug, linesOf(scene, 40));

        expect((await post(`/${scene.slug}/supplier-change`, body)).status).toBe(401);
        expect((await post(`/${scene.slug}/supplier-change`, body, readOnlyToken)).status).toBe(403);
        expect(await stateOf(scene)).toEqual(before);
    });

    test("AC5: more than the line quantity answers 422 with QUANTITY_MISMATCH; nothing changes", async () => {
        const scene = await seedScene();
        const before = await stateOf(scene);

        const response = await post(`/${scene.slug}/supplier-change`, changeBody(scene.sinar.slug, linesOf(scene, 101)), localToken);

        expect(response.status).toBe(422);
        expect(await response.json()).toMatchObject({ code: "PO_ACTION_BLOCKED", details: { blockers: [{ cause: "QUANTITY_MISMATCH", details: { quantity: 101, original_quantity: 100 } }] } });
        expect(await stateOf(scene)).toEqual(before);
    });

    test("AC6: 0, a negative, a text, and a third decimal answer 400 on the quantity cell of the preview and the write", async () => {
        const scene = await seedScene();
        const before = await stateOf(scene);

        for (const quantity of [0, -1, "40", 1.234]) {
            for (const response of [
                await post(`/${scene.slug}/supplier-change/preview`, previewBody(scene.sinar.slug, linesOf(scene, quantity)), localToken),
                await post(`/${scene.slug}/supplier-change`, changeBody(scene.sinar.slug, linesOf(scene, quantity)), localToken),
            ]) {
                expect(response.status).toBe(400);
                expect(paths(await errorOf(response))).toEqual(["lines.0.quantity"]);
            }
        }
        expect(await stateOf(scene)).toEqual(before);
    });

    test("a quantity that the item unit does not allow answers 400 at lines.0.quantity", async () => {
        const scene = await seedScene();
        await prisma.purchaseOrderItem.update({ where: { slug: scene.lineSlug }, data: { item_unit_ratio_n: 1, item_unit_ratio_d: 3 } });

        const response = await post(`/${scene.slug}/supplier-change`, changeBody(scene.sinar.slug, linesOf(scene, 1)), localToken);

        expect(response.status).toBe(400);
        expect(paths(await errorOf(response))).toEqual(["lines.0.quantity"]);
    });

    test("AC14, AB7: another supplier with an empty or blank note answers 400 on note; nothing changes", async () => {
        const scene = await seedScene();
        const before = await stateOf(scene);

        for (const note of ["", "   "]) {
            const response = await post(`/${scene.slug}/supplier-change`, changeBody(scene.sinar.slug, { ...linesOf(scene, 40), note }), localToken);
            expect(response.status).toBe(400);
            expect(paths(await errorOf(response))).toEqual(["note"]);
        }
        expect(await stateOf(scene)).toEqual(before);
    });

    test("lines together with line_slugs answer 400 on lines", async () => {
        const scene = await seedScene();
        const response = await post(`/${scene.slug}/supplier-change`, changeBody(scene.sinar.slug, { ...linesOf(scene, 40), line_slugs: [scene.lineSlug] }), localToken);
        expect(response.status).toBe(400);
        expect(paths(await errorOf(response))).toEqual(["lines"]);
    });

    test("AB2: a price, a total, a sign-off, or a Priority in a row answers 400; nothing changes", async () => {
        const scene = await seedScene();
        const before = await stateOf(scene);
        for (const extra of [{ unit_price: 1 }, { line_total: 1 }, { recommendation_sign_off_id: "x" }, { work_order_priority: "PRIORITY" }]) {
            expect((await post(`/${scene.slug}/supplier-change`, changeBody(scene.sinar.slug, linesOf(scene, 40, extra)), localToken)).status).toBe(400);
        }
        expect(await stateOf(scene)).toEqual(before);
    });

    test("AB3: the LOCAL buyer gets 403 for a quantity to the IMPORT supplier; nothing changes", async () => {
        const scene = await seedScene();
        const before = await stateOf(scene);
        expect((await post(`/${scene.slug}/supplier-change/preview`, previewBody(scene.ocean.slug, linesOf(scene, 40)), localToken)).status).toBe(403);
        expect((await post(`/${scene.slug}/supplier-change`, changeBody(scene.ocean.slug, linesOf(scene, 40)), localToken)).status).toBe(403);
        expect(await stateOf(scene)).toEqual(before);
    });

    test("AB4: a destination draft of a category without the key answers 404 on the preview and the write; nothing changes", async () => {
        const scene = await seedScene();
        const hidden = await prisma.purchaseOrder.create({
            data: { slug: `${PREFIX}po-${tagOf()}`.toLowerCase(), supplier_id: scene.ocean.id, source: "MANUAL", status: "DRAFT", currency: "IDR", exchange_rate: 1, version: 1, po_date: new Date(Date.UTC(2026, 11, 1)), total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0, created_by: ACTOR_EMAIL, updated_by: ACTOR_EMAIL },
        });
        const before = await stateOf(scene);
        const target = { kind: "EXISTING", slug: hidden.slug, expected_version: 1 };

        const preview = await post(`/${scene.slug}/supplier-change/preview`, previewBody(scene.sinar.slug, { ...linesOf(scene, 40), target }), localToken);
        const write = await post(`/${scene.slug}/supplier-change`, changeBody(scene.sinar.slug, { ...linesOf(scene, 40), target }), localToken);

        expect([preview.status, write.status]).toEqual([404, 404]);
        expect(await stateOf(scene)).toEqual(before);
    });
});
