import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { Client } from "pg";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { createDraft, detail, replaceDraft } from "../../../modules/application/purchase/po/po.service.js";
import { createItemsAndAllocationsBatch } from "../../../modules/application/purchase/internal/purchase-order-lines.shared.js";
import { cleanupUnitFixtures } from "../../forecast/sign-off/sign-off.fixtures.js";
import { PO_ITEM_ACTOR, poItemFixture } from "./po-item.fixture.js";
import type { RequestUser } from "../../../types/index.js";

// S4-1 plan T9: the PO draft on items (docs/modules/purchase/po-qc-items BR1, BR6–BR8, BR11, BR12, BR15).
// Clock: 2027-01-11, so the fixture PO month is 2027-01.
const PREFIX = "POIL-";
const NOW = new Date("2027-01-11T12:00:00.000Z");
const PO_DATE = "2027-01-15";
const fixture = poItemFixture(PREFIX);
const system: RequestUser = { id: "po-item-system", role: "staff", perms: [], email: PO_ITEM_ACTOR, is_system: true };

let superToken = "";
let readToken = "";
let writeToken = "";
let supplierS = { id: 0, slug: "" };
let supplierT = { id: 0, slug: "" };
let shr = { id: "", pcs: 0, roll: 0, kg: 0 };
let ka = { id: "", kg: 0, pack: 0 };
let alc = { id: "", kg: 0, gr: 0 };
let fgPlain = { id: "" };
let rmTrashed = { id: "" };

const line = (itemId: string, unitId: number, qty: number, price: number, extra: Record<string, unknown> = {}) =>
    ({ item_id: itemId, unit_id: unitId, ordered_qty: qty, manual_qty: qty, unit_price: price, allocations: [], ...extra });
const body = (supplierSlug: string, items: unknown[]) =>
    ({ supplier_slug: supplierSlug, po_date: PO_DATE, items, idempotency_key: crypto.randomUUID() });
const post = (token: string, payload: unknown) =>
    app.request("/api/app/purchase/po", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify(payload),
    });
const messageOf = async (response: Response): Promise<string> => JSON.stringify(await response.json());
// The service takes the parsed body: `po_date` is a Date there.
const serviceBody = (supplierSlug: string, items: unknown[]) =>
    ({ ...body(supplierSlug, items), po_date: new Date(PO_DATE) });
const draftOf = (supplierSlug: string, items: unknown[]) =>
    createDraft(serviceBody(supplierSlug, items) as unknown as Parameters<typeof createDraft>[0], system, undefined, PO_ITEM_ACTOR);
const storedLines = (slug: string) =>
    prisma.purchaseOrderItem.findMany({ where: { po: { slug } }, orderBy: { created_at: "asc" } });

beforeAll(async () => {
    // Mint the tokens on the fixture clock, or they count as expired.
    setSystemTime(NOW);
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });
    readToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read"], is_system: false, email: PO_ITEM_ACTOR });
    writeToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:local:write"], is_system: false, email: PO_ITEM_ACTOR });
});
afterAll(() => setSystemTime());

beforeEach(async () => {
    setSystemTime(NOW);
    await cleanupUnitFixtures();
    await fixture.cleanup();
    supplierS = await fixture.createSupplier("S");
    supplierT = await fixture.createSupplier("T");
    // SHR-10: item unit PCS, 1 ROLL = 500 PCS.
    const shrConversion = await fixture.createConversion("SHR", "PCS", [["PCS", 500, "ROLL", 1]]);
    const shrItem = await fixture.createRm({ sku: `${PREFIX}SHR-10`, unit: "PCS", conversionId: shrConversion.conversionId });
    // KA-0.6MM: item unit KG, 5000 KG = 150 PACK, so 1 PACK = 100/3 KG.
    const kaConversion = await fixture.createConversion("KA", "KG", [["KG", 5000, "PACK", 150]]);
    const kaItem = await fixture.createRm({ sku: `${PREFIX}KA-0.6MM`, unit: "KG", conversionId: kaConversion.conversionId });
    // ALC-96: item unit KG, 1 KG = 1000 GR.
    const alcConversion = await fixture.createConversion("ALC", "KG", [["KG", 1, "GR", 1000]]);
    const alcItem = await fixture.createRm({ sku: `${PREFIX}ALC-96`, unit: "KG", conversionId: alcConversion.conversionId });
    shr = { id: shrItem.id, pcs: shrConversion.units.PCS!, roll: shrConversion.units.ROLL!, kg: kaConversion.units.KG! };
    ka = { id: kaItem.id, kg: kaConversion.units.KG!, pack: kaConversion.units.PACK! };
    alc = { id: alcItem.id, kg: alcConversion.units.KG!, gr: alcConversion.units.GR! };
    fgPlain = await fixture.createFg({ sku: `${PREFIX}KTL-HOL`, planPurchase: false });
    rmTrashed = await fixture.createRm({ sku: `${PREFIX}TRASHED`, unit: "PCS" });
    await prisma.item.update({ where: { id: rmTrashed.id }, data: { deleted_at: new Date() } });
    for (const item of [shr, ka, alc]) await fixture.linkSupplier(item.id, supplierS.id, 250);
});
afterEach(async () => {
    await cleanupUnitFixtures();
    await fixture.cleanup();
});

describe("PO draft line item (BR1)", () => {
    test("AC1: an FG item without the flag is refused with 422 and no line is stored", async () => {
        const response = await post(superToken, body(supplierS.slug, [line(fgPlain.id, shr.pcs, 5, 1000)]));

        expect(response.status).toBe(422);
        expect(await prisma.purchaseOrderItem.count({ where: { po: { supplier_id: supplierS.id } } })).toBe(0);
    });

    test("AC2: an RM item in Trash is refused with 422", async () => {
        const response = await post(superToken, body(supplierS.slug, [line(rmTrashed.id, shr.pcs, 5, 1000)]));

        expect(response.status).toBe(422);
        expect(await prisma.purchaseOrderItem.count({ where: { po: { supplier_id: supplierS.id } } })).toBe(0);
    });
});

describe("PO draft line unit (BR6, BR7, BR8)", () => {
    test("AC7: 3 ROLL at 100,000 totals 300,000 and holds 1,500 PCS in the item unit", async () => {
        const created = await draftOf(supplierS.slug, [line(shr.id, shr.roll, 3, 100_000)]);

        const [stored] = await storedLines(created.slug);
        expect(stored).toMatchObject({ unit_id: shr.roll, item_id: shr.id, item_type: "RM", rm_id: null });
        expect(Number(stored!.line_total)).toBe(300_000);
        expect(`${stored!.item_unit_ratio_n}/${stored!.item_unit_ratio_d}`).toBe("500/1");
        const shown = (await detail(created.slug, system)).items?.[0]!;
        expect(shown.item_unit_qty).toBe(1500);
        expect(shown.item_unit?.name).toBe(`${PREFIX}PCS`);
        expect(shown.unit?.id).toBe(shr.roll);
        expect(shown.line_total).toBe(300_000);
    });

    test("AC8: a unit outside the conversion of the item is refused with 422", async () => {
        const response = await post(superToken, body(supplierS.slug, [line(shr.id, shr.kg, 3, 100)]));

        expect(response.status).toBe(422);
        expect(await messageOf(response)).toContain("satuan");
        expect(await prisma.purchaseOrderItem.count({ where: { po: { supplier_id: supplierS.id } } })).toBe(0);
    });

    test("AC9: a draft with 3 ROLL takes 200 PCS of the same item as a second line", async () => {
        const created = await draftOf(supplierS.slug, [line(shr.id, shr.roll, 3, 100_000)]);

        const replaced = await replaceDraft(created.slug, {
            ...serviceBody(supplierS.slug, [line(shr.id, shr.roll, 3, 100_000), line(shr.id, shr.pcs, 200, 250)]),
            expected_version: created.version,
        } as unknown as Parameters<typeof replaceDraft>[1], system, undefined, PO_ITEM_ACTOR);

        expect((replaced.items ?? []).map((row) => row.unit?.id).sort()).toEqual([shr.pcs, shr.roll].sort());
    });

    // The service refuses the duplicate with 422 before any insert (BR7). The route body schema refuses it first
    // with its own 400 (validate(..., 400) of `po.route.ts`, superRefine of the contract).
    test("AC9: a second SHR-10 line in ROLL is refused with 422", async () => {
        await expect(draftOf(supplierS.slug, [line(shr.id, shr.roll, 3, 100_000), line(shr.id, shr.roll, 1, 100_000)]))
            .rejects.toMatchObject({ statusCode: 422 });

        expect(await prisma.purchaseOrderItem.count({ where: { po: { supplier_id: supplierS.id } } })).toBe(0);
        expect(await prisma.purchaseOrder.count({ where: { supplier_id: supplierS.id } })).toBe(0);
    });

    // The body check cannot see a line that a concurrent save committed after its read; the unique key is the last guard.
    test("BE1-b1-F1, AC9: a P2002 on (po_id, item_id, unit_id) from a concurrent save is 409, not 422, and writes nothing", async () => {
        const created = await draftOf(supplierS.slug, [line(shr.id, shr.roll, 3, 100_000)]);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: created.slug }, select: { id: true } });
        const duplicate = {
            item: { id: shr.id, type: "RM", sku: `${PREFIX}SHR-10`, name: "SHR" }, unit: { id: shr.roll, name: "ROLL" },
            ratio: { n: "500", d: "1" }, orderedQty: new Prisma.Decimal(1), manualQty: new Prisma.Decimal(1), manualReason: null,
            unitPrice: new Prisma.Decimal(100_000), expectedDeliveryDate: null, notes: null, overrideReason: null, allocations: [],
        } as unknown as Parameters<typeof createItemsAndAllocationsBatch>[2][number];

        await expect(prisma.$transaction((tx) => createItemsAndAllocationsBatch(tx, po.id, [duplicate], PO_ITEM_ACTOR, new Prisma.Decimal(1))))
            .rejects.toMatchObject({ statusCode: 409 });

        expect(await prisma.purchaseOrderItem.count({ where: { po_id: po.id } })).toBe(1);
    });

    test("AC9: a second SHR-10 ROLL line in the same save is refused with 400 and a field error at its unit", async () => {
        const response = await post(superToken, body(supplierS.slug, [line(shr.id, shr.roll, 3, 100_000), line(shr.id, shr.roll, 1, 100_000)]));

        expect(response.status).toBe(400);
        const text = await messageOf(response);
        expect(text).toContain("items");
        expect(text).toContain("unit_id");
        expect(await prisma.purchaseOrder.count({ where: { supplier_id: supplierS.id } })).toBe(0);
    });

    test("BR6: a save that keeps the unit keeps the ratio stored at insert, also after the conversion changes", async () => {
        const created = await draftOf(supplierS.slug, [line(shr.id, shr.roll, 3, 100_000)]);
        const conversionId = (await prisma.item.findUniqueOrThrow({ where: { id: shr.id }, select: { unit_conversion_id: true } })).unit_conversion_id!;
        await prisma.unitConversionLevel.updateMany({ where: { conversion_id: conversionId }, data: { parent_quantity: 400 } });

        await replaceDraft(created.slug, {
            ...serviceBody(supplierS.slug, [line(shr.id, shr.roll, 4, 100_000)]),
            expected_version: created.version,
        } as unknown as Parameters<typeof replaceDraft>[1], system, undefined, PO_ITEM_ACTOR);
        const other = await draftOf(supplierT.slug, [line(shr.id, shr.roll, 1, 100_000)]);

        const [kept] = await storedLines(created.slug);
        const [fresh] = await storedLines(other.slug);
        expect(`${kept!.item_unit_ratio_n}/${kept!.item_unit_ratio_d}`).toBe("500/1");
        expect(`${fresh!.item_unit_ratio_n}/${fresh!.item_unit_ratio_d}`).toBe("400/1");
    });
});

describe("PO draft one active PO per item (BR11)", () => {
    // A General item Work Order makes the PO non-MANUAL, so it holds the item for the month.
    const workOrderLine = (workOrderId: number, qty: number, itemId = shr.id) =>
        line(itemId, shr.pcs, qty, 250, { manual_qty: 0, allocations: [{ work_order_id: workOrderId, allocated_qty: qty }] });

    test("AC11: an ORDERED PO of supplier S holds SHR-10 for 2027-01 and refuses the PO of supplier T with 422 and its number", async () => {
        const workOrder = await fixture.createWorkOrder(shr.id, 1, 2027, 5000);
        const first = await draftOf(supplierS.slug, [workOrderLine(workOrder.id, 1000)]);
        await prisma.purchaseOrder.update({ where: { slug: first.slug }, data: { status: "ORDERED", po_number: "POIL-0001" } });
        await fixture.linkSupplier(shr.id, supplierT.id, 250);

        const response = await post(superToken, body(supplierT.slug, [workOrderLine(workOrder.id, 500)]));

        expect(response.status).toBe(422);
        expect(await messageOf(response)).toContain("POIL-0001");
        expect(await prisma.purchaseOrder.count({ where: { supplier_id: supplierT.id } })).toBe(0);
    });

    // L381: a held row lock makes the race deterministic. Both saves queue on the `items` row; the first to
    // commit holds the month, the second finds its line.
    test("AC30: two buyers saving SHR-10 for 2027-01 at once: one saves, the other gets 422 with the first PO", async () => {
        const workOrder = await fixture.createWorkOrder(shr.id, 1, 2027, 5000);
        const holder = new Client({ connectionString: process.env.DATABASE_URL });
        const watcher = new Client({ connectionString: process.env.DATABASE_URL });
        await holder.connect();
        await watcher.connect();
        try {
            await holder.query("BEGIN");
            await holder.query("SELECT id FROM items WHERE id = $1 FOR UPDATE", [shr.id]);
            const saves = [
                draftOf(supplierS.slug, [workOrderLine(workOrder.id, 1000)]),
                draftOf(supplierT.slug, [workOrderLine(workOrder.id, 500)]),
            ].map((promise) => promise.then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error })));
            // Both saves wait on a row lock (the first on the holder, the second behind the first). The system
            // clock is frozen, so the wait is bounded with the monotonic clock.
            const deadline = performance.now() + 3_000;
            let waiting = 0;
            while (performance.now() < deadline && waiting < 2) {
                const result = await watcher.query<{ count: string }>(
                    "SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND datname = current_database()",
                );
                waiting = Number(result.rows[0]?.count);
                if (waiting < 2) await Bun.sleep(10);
            }
            expect(waiting).toBeGreaterThanOrEqual(2);
            await holder.query("COMMIT");

            const results = await Promise.all(saves);

            const saved = results.filter((result) => result.ok);
            const refused = results.filter((result) => !result.ok);
            expect(saved).toHaveLength(1);
            expect(refused).toHaveLength(1);
            const [winnerResult] = saved;
            const [loserResult] = refused;
            const winner = winnerResult?.ok ? winnerResult.value.slug : "";
            const loser = loserResult?.ok === false ? loserResult.error : null;
            expect(loser).toMatchObject({ statusCode: 422 });
            expect((loser as Error).message).toContain(winner);
        } finally {
            await holder.query("ROLLBACK").catch(() => undefined);
            await holder.end();
            await watcher.end();
        }
    });
});

describe("PO draft master price (BR12)", () => {
    test("AC25: a sync on a ROLL line is refused with 422 and the master price stays 250", async () => {
        const response = await post(superToken, body(supplierS.slug, [line(shr.id, shr.roll, 3, 100_000, { sync_master_price: true })]));

        expect(response.status).toBe(422);
        const link = await prisma.itemSupplier.findUniqueOrThrow({ where: { item_id_supplier_id: { item_id: shr.id, supplier_id: supplierS.id } } });
        expect(Number(link.unit_price)).toBe(250);
    });

    test("AC25: a sync on a 500 PCS line at 240 sets the master price to 240", async () => {
        const response = await post(superToken, body(supplierS.slug, [line(shr.id, shr.pcs, 500, 240, { sync_master_price: true })]));

        expect(response.status).toBe(201);
        const link = await prisma.itemSupplier.findUniqueOrThrow({ where: { item_id_supplier_id: { item_id: shr.id, supplier_id: supplierS.id } } });
        expect(Number(link.unit_price)).toBe(240);
    });
});

describe("PO draft fraction in the item unit (BR15)", () => {
    test("AC26: 1 PACK of KA-0.6MM (33.33 KG) is refused with 422 and a message; 3 PACK (100 KG) passes", async () => {
        const refused = await post(superToken, body(supplierS.slug, [line(ka.id, ka.pack, 1, 1000)]));
        expect(refused.status).toBe(422);
        expect(await messageOf(refused)).toContain("33.333333");

        const passed = await post(superToken, body(supplierS.slug, [line(ka.id, ka.pack, 3, 1000)]));
        expect(passed.status).toBe(201);
    });

    test("AC29: 1 GR of ALC-96 (0.001 KG) is refused with 422; 10 GR (0.01 KG) passes", async () => {
        const refused = await post(superToken, body(supplierS.slug, [line(alc.id, alc.gr, 1, 10)]));
        expect(refused.status).toBe(422);

        const passed = await post(superToken, body(supplierS.slug, [line(alc.id, alc.gr, 10, 10)]));
        expect(passed.status).toBe(201);
    });

    test("Q2, BR15: an FG item line whose item-unit quantity is a fraction is refused with 422 at ordered_qty; 2 BOX (5 PCS) passes", async () => {
        // FG item with the purchase flag; item unit PCS, 1 BOX = 2.5 PCS (5 PCS = 2 BOX).
        const boxConversion = await fixture.createConversion("FGBOX", "PCS", [["PCS", 5, "BOX", 2]]);
        const fgFlagged = await fixture.createFg({ sku: `${PREFIX}KTL-FLAG`, planPurchase: true });
        await prisma.item.update({ where: { id: fgFlagged.id }, data: { unit_conversion_id: boxConversion.conversionId } });
        await fixture.linkSupplier(fgFlagged.id, supplierS.id, 250);
        const box = boxConversion.units.BOX!;

        const refused = await post(superToken, body(supplierS.slug, [line(fgFlagged.id, box, 1, 1000)]));

        expect(refused.status).toBe(422);
        const refusedBody = await refused.json() as { errors?: Array<{ path: Array<string | number>; message: string }>; details?: Array<{ path: Array<string | number> }> };
        expect(JSON.stringify(refusedBody)).toContain("ordered_qty");
        expect(JSON.stringify(refusedBody)).toContain("bilangan bulat");
        expect(await prisma.purchaseOrderItem.count({ where: { po: { supplier_id: supplierS.id } } })).toBe(0);

        const passed = await post(superToken, body(supplierS.slug, [line(fgFlagged.id, box, 2, 1000)]));
        expect(passed.status).toBe(201);
    });
});

describe("PO draft snapshot and permission", () => {
    test("AC24: the PO detail shows the name stored at insert after the item is renamed", async () => {
        const created = await draftOf(supplierS.slug, [line(shr.id, shr.pcs, 5, 250)]);

        await prisma.item.update({ where: { id: shr.id }, data: { name: "Renamed later" } });

        const shown = (await detail(created.slug, system)).items?.[0]!;
        expect(shown.item?.name).toBe(`${PREFIX.toUpperCase()} ${PREFIX}SHR-10`);
        expect(shown.item?.sku).toBe(`${PREFIX}SHR-10`);
        const [stored] = await storedLines(created.slug);
        expect(stored).toMatchObject({ rm_code_snapshot: `${PREFIX}SHR-10`, rm_uom_snapshot: `${PREFIX}PCS` });
    });

    test("AC21: a token without purchase:po:local:write gets 403 on a draft with an item line", async () => {
        const response = await post(readToken, body(supplierS.slug, [line(shr.id, shr.pcs, 5, 250)]));

        expect(response.status).toBe(403);
        expect(await prisma.purchaseOrder.count({ where: { supplier_id: supplierS.id } })).toBe(0);
    });

    test("a token with purchase:po:local:write saves the draft", async () => {
        const response = await post(writeToken, body(supplierS.slug, [line(shr.id, shr.pcs, 5, 250)]));

        expect(response.status).toBe(201);
    });
});
