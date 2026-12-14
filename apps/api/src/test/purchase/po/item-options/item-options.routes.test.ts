import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Client } from "pg";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../../setup.js";
import { cleanupUnitFixtures } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { PO_ITEM_ACTOR, poItemFixture } from "../po-item.fixture.js";

// S4-1 plan T8: GET /api/app/purchase/po/item-options (docs/modules/purchase/po-qc-items BR1, BR6, BR12; AC1, AC2 lookup part).
const PREFIX = "POIO-";
const URL_BASE = "/api/app/purchase/po/item-options";
const fixture = poItemFixture(PREFIX);

let superToken = "";
let localToken = "";
let noPermToken = "";
let supplierLocal = { id: 0, slug: "" };
let supplierFragrance = { id: 0, slug: "" };
let shr = { id: "", pcs: 0, roll: 0 };
let ka = { id: "", kg: 0, pack: 0 };
let fgFlagged = { id: "" };
let fgPlain = { id: "" };
let rmTrashed = { id: "" };
let rmUnlinked = { id: "" };

type OptionRow = {
    item_id: string; sku: string; name: string; item_type: string; unit: { id: number; name: string };
    units: Array<{ unit_id: number; name: string; ratio: { n: string; d: string } }>;
    master_price: number | null; master_currency: string | null;
};
const get = (token: string | null, query: string) =>
    app.request(`${URL_BASE}?${query}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
const rowsOf = async (response: Response): Promise<OptionRow[]> => ((await response.json()) as { data: { items: OptionRow[] } }).data.items;

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });
    localToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read"], is_system: false, email: PO_ITEM_ACTOR });
    noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:write"], is_system: false, email: PO_ITEM_ACTOR });
});

beforeEach(async () => {
    await cleanupUnitFixtures();
    await fixture.cleanup();
    supplierLocal = await fixture.createSupplier("L");
    supplierFragrance = await fixture.createSupplier("F");
    await prisma.supplier.update({ where: { id: supplierFragrance.id }, data: { is_fragrance: true } });
    // SHR-10: item unit PCS, 1 ROLL = 500 PCS. KA-0.6MM: item unit KG, 5000 KG = 150 PACK, so 1 PACK = 100/3 KG.
    const shrConversion = await fixture.createConversion("SHR", "PCS", [["PCS", 500, "ROLL", 1]]);
    const shrItem = await fixture.createRm({ sku: `${PREFIX}SHR-10`, unit: "PCS", conversionId: shrConversion.conversionId });
    const kaConversion = await fixture.createConversion("KA", "KG", [["KG", 5000, "PACK", 150]]);
    const kaItem = await fixture.createRm({ sku: `${PREFIX}KA-0.6MM`, unit: "KG", conversionId: kaConversion.conversionId });
    shr = { id: shrItem.id, pcs: shrConversion.units.PCS!, roll: shrConversion.units.ROLL! };
    ka = { id: kaItem.id, kg: kaConversion.units.KG!, pack: kaConversion.units.PACK! };
    fgFlagged = await fixture.createFg({ sku: `${PREFIX}KTL-FLAG`, planPurchase: true });
    fgPlain = await fixture.createFg({ sku: `${PREFIX}KTL-HOL`, planPurchase: false });
    rmTrashed = await fixture.createRm({ sku: `${PREFIX}TRASHED`, unit: "PCS" });
    await prisma.item.update({ where: { id: rmTrashed.id }, data: { deleted_at: new Date() } });
    rmUnlinked = await fixture.createRm({ sku: `${PREFIX}UNLINKED`, unit: "PCS" });
    await fixture.linkSupplier(shr.id, supplierLocal.id, 250);
    await fixture.linkSupplier(ka.id, supplierLocal.id, 1.2345, "USD");
    for (const item of [fgFlagged, fgPlain, rmTrashed]) await fixture.linkSupplier(item.id, supplierLocal.id, 10);
    await fixture.linkSupplier(shr.id, supplierFragrance.id, 999);
});
afterEach(async () => {
    await cleanupUnitFixtures();
    await fixture.cleanup();
});
afterAll(async () => {
    await cleanupUnitFixtures();
    await fixture.cleanup();
});

describe("GET /po/item-options: access", () => {
    test("401 without a token", async () => {
        expect((await get(null, `supplier_slug=${supplierLocal.slug}`)).status).toBe(401);
    });

    test("403 without any PO read key", async () => {
        expect((await get(noPermToken, `supplier_slug=${supplierLocal.slug}`)).status).toBe(403);
    });

    test("403 for a fragrance supplier without purchase:po:fragrance:read", async () => {
        expect((await get(localToken, `supplier_slug=${supplierFragrance.slug}`)).status).toBe(403);
    });

    test("200 for a fragrance supplier with the system actor", async () => {
        const response = await get(superToken, `supplier_slug=${supplierFragrance.slug}`);
        expect(response.status).toBe(200);
        expect((await rowsOf(response)).map((row) => row.sku)).toEqual([`${PREFIX}SHR-10`]);
    });

    test("404 for an unknown supplier and 400 without supplier_slug", async () => {
        expect((await get(localToken, "supplier_slug=poio-no-such-supplier")).status).toBe(404);
        expect((await get(localToken, "search=x")).status).toBe(400);
    });
});

describe("GET /po/item-options: eligible items (BR1)", () => {
    test("AC1, AC2: lists linked RM items and flagged FG items; no unflagged FG, no Trash, no unlinked item", async () => {
        const response = await get(localToken, `supplier_slug=${supplierLocal.slug}`);

        expect(response.status).toBe(200);
        const skus = (await rowsOf(response)).map((row) => row.sku);
        expect(skus).toEqual([`${PREFIX}KA-0.6MM`, `${PREFIX}KTL-FLAG`, `${PREFIX}SHR-10`]);
        expect(skus).not.toContain(`${PREFIX}KTL-HOL`);
        expect(skus).not.toContain(`${PREFIX}TRASHED`);
        expect(skus).not.toContain(`${PREFIX}UNLINKED`);
        expect(rmUnlinked.id).not.toBe("");
        expect(fgPlain.id).not.toBe("");
        expect(rmTrashed.id).not.toBe("");
    });

    test("another supplier lists only its own links", async () => {
        const rows = await rowsOf(await get(superToken, `supplier_slug=${supplierFragrance.slug}`));
        expect(rows.map((row) => row.item_id)).toEqual([shr.id]);
    });
});

describe("GET /po/item-options: units and master price (BR6, BR12)", () => {
    test("units[] lists the item unit first with exact ratios", async () => {
        const rows = await rowsOf(await get(localToken, `supplier_slug=${supplierLocal.slug}`));
        const shrRow = rows.find((row) => row.item_id === shr.id)!;
        const kaRow = rows.find((row) => row.item_id === ka.id)!;

        expect(shrRow).toMatchObject({ item_type: "RM", unit: { id: shr.pcs, name: `${PREFIX}PCS` } });
        expect(shrRow.units).toEqual([
            { unit_id: shr.pcs, name: `${PREFIX}PCS`, ratio: { n: "1", d: "1" } },
            { unit_id: shr.roll, name: `${PREFIX}ROLL`, ratio: { n: "500", d: "1" } },
        ]);
        expect(kaRow.units[0]).toEqual({ unit_id: ka.kg, name: `${PREFIX}KG`, ratio: { n: "1", d: "1" } });
        expect(kaRow.units[1]).toEqual({ unit_id: ka.pack, name: `${PREFIX}PACK`, ratio: { n: "100", d: "3" } });
    });

    test("an item without a conversion has its item unit only", async () => {
        const rows = await rowsOf(await get(localToken, `supplier_slug=${supplierLocal.slug}&search=KTL-FLAG`));
        expect(rows).toHaveLength(1);
        expect(rows[0]!.item_type).toBe("FG");
        expect(rows[0]!.units).toHaveLength(1);
    });

    test("master price and currency come from the row of that supplier", async () => {
        const local = await rowsOf(await get(localToken, `supplier_slug=${supplierLocal.slug}`));
        expect(local.find((row) => row.item_id === shr.id)).toMatchObject({ master_price: 250, master_currency: "IDR" });
        expect(local.find((row) => row.item_id === ka.id)).toMatchObject({ master_price: 1.2345, master_currency: "USD" });

        const fragrance = await rowsOf(await get(superToken, `supplier_slug=${supplierFragrance.slug}`));
        expect(fragrance[0]).toMatchObject({ master_price: 999, master_currency: "IDR" });
    });
});

describe("GET /po/item-options: search and take", () => {
    test("search matches the SKU and the name, case-insensitive", async () => {
        const bySku = await rowsOf(await get(localToken, `supplier_slug=${supplierLocal.slug}&search=shr-10`));
        expect(bySku.map((row) => row.item_id)).toEqual([shr.id]);

        const kaName = (await rowsOf(await get(localToken, `supplier_slug=${supplierLocal.slug}&search=KA-0.6`)))[0]!.name;
        const byName = await rowsOf(await get(localToken, `supplier_slug=${supplierLocal.slug}&search=${encodeURIComponent(kaName.toLowerCase())}`));
        expect(byName.map((row) => row.item_id)).toContain(ka.id);
    });

    test("take limits the rows; take above 50 and below 1 are 400", async () => {
        const one = await rowsOf(await get(localToken, `supplier_slug=${supplierLocal.slug}&take=1`));
        expect(one).toHaveLength(1);
        expect((await get(localToken, `supplier_slug=${supplierLocal.slug}&take=51`)).status).toBe(400);
        expect((await get(localToken, `supplier_slug=${supplierLocal.slug}&take=0`)).status).toBe(400);
    });

    test("the SQL statement count is fixed, whatever the row count (no N+1)", async () => {
        const statementsFor = async (query: string): Promise<number> => {
            const spy = spyOn(Client.prototype, "query");
            try {
                const response = await get(localToken, query);
                expect(response.status).toBe(200);
                return spy.mock.calls.length;
            } finally {
                spy.mockRestore();
            }
        };
        const one = await statementsFor(`supplier_slug=${supplierLocal.slug}&take=1`);
        const all = await statementsFor(`supplier_slug=${supplierLocal.slug}`);

        expect(one).toBeGreaterThan(0);
        expect(all).toBe(one);
    });
});
