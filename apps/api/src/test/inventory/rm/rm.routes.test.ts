import { describe, test, expect, beforeAll, afterEach, afterAll } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { ResponseRMSchema } from "../../../modules/application/inventory/rm/rm.schema.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../setup.js";
import { ITEM_ERROR_CODE } from "@erp/shared/inventory/item/item.schema";
import { deleteItemLeftovers, deleteItems, seedItem } from "../fg/fg-item.fixture.js";

// Plan T4: the RM menu reads and writes items with the RM role (item master); fixtures are items.
const SKU_PREFIX = "RT-RM-";
let skuCounter = 0;
const nextSku = () => `${SKU_PREFIX}SKU-${++skuCounter}`;

/** An RM item seeded directly, optionally linked to one supplier as its preferred price. */
async function seedRM(slug: string, supplier?: { id: number; currency: "IDR" | "USD" | "CNY" | "EUR" | "JPY" }) {
    const item = await seedItem({ sku: nextSku(), slug, name: slug, roles: ["RM"] });
    if (supplier) await prisma.supplierMaterial.create({ data: { supplier_id: supplier.id, raw_material_id: item.id, currency: supplier.currency, unit_price: 123, is_preferred: true } });
    return item;
}

const ALL_PERMS = getAllPermissions().map((p) => p.key);
const RM_PERMS_NO_FORECAST = ALL_PERMS.filter((p) => p !== "inventory:rm-forecast:read");

const DELETE_ACTOR_EMAIL = "rm-delete-routes@test.local";

let superToken: string;
let deleteToken: string;
let noPermToken: string;
let noFcstToken: string;

async function cleanupRoute() {
    await prisma.rmAnchorGroupItem.deleteMany({ where: { group: { name: { startsWith: "RT-RM-" } } } });
    await prisma.rmAnchorGroup.deleteMany({ where: { name: { startsWith: "RT-RM-" } } });
    await prisma.loggingActivity.deleteMany({ where: { email: DELETE_ACTOR_EMAIL } });
    await deleteItems({ sku: { startsWith: SKU_PREFIX } });
    await deleteItemLeftovers(SKU_PREFIX);
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: "RT-RM-Cat-" } } });
    await prisma.supplier.deleteMany({ where: { name: { startsWith: "RT-RM-Supp-" } } });
    await prisma.unit.deleteMany({ where: { name: { startsWith: "RT-RM-Unit-" } } });
}

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin",
        perms: ALL_PERMS, is_system: true, email: "superadmin@test.local",
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff",
        perms: [], is_system: false, email: "staff@test.local",
    });
    deleteToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff",
        perms: ["inventory:rm:delete"], is_system: false, email: DELETE_ACTOR_EMAIL,
    });
    // is_system MUST be false here: system claims bypass requirePerm entirely,
    // and this token exists to prove the forecast perm is enforced.
    noFcstToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin",
        perms: RM_PERMS_NO_FORECAST, is_system: false, email: "superadmin@test.local",
    });
    await cleanupRoute();
    await prisma.exchangeRateHistory.deleteMany({ where: { usd_sell: { gte: 15999 } } });
    await prisma.exchangeRateHistory.create({
        data: {
            usd_sell:   16_000,
            cny_sell:   2_200,
            eur_sell:   17_500,
            jpy_sell:   108,
            fetched_at: new Date(),
        },
    });
});

afterAll(async () => {
    await prisma.exchangeRateHistory.deleteMany({ where: { usd_sell: { gte: 15999 } } });
});

afterEach(cleanupRoute);

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({ ...auth(t), "content-type": "application/json" });

test("RM masks FFO suppliers and blocks edit without fragrance read", async () => {
    const token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["inventory:rm:read", "inventory:rm:write", "supplier:read"], is_system: false, email: "staff@test.local" });
    const supplier = await prisma.supplier.create({ data: { slug: "RT-RM-Supp-ffo", code: "RT-RM-Supp-ffo", name: "RT-RM-Supp-FFO secret", is_fragrance: true } });
    const rm = await seedRM("RT-RM-ffo", supplier);
    for (const path of [`/api/app/inventory/rm/${rm.slug}`, "/api/app/inventory/rm?search=RT-RM-ffo"]) {
        const response = await app.request(path, { headers: auth(token) });
        expect(response.status).toBe(200);
        const body = await response.text();
        expect(body).not.toContain(supplier.name);
        expect(body).not.toContain(supplier.slug);
        expect(body).toContain('"can_edit":false');
    }
    const report = await app.request("/api/app/inventory/rm/report/print", { method: "POST", headers: json(token), body: JSON.stringify({ scope: "SELECTED", selected_ids: [rm.slug], columns: ["supplier", "price"] }) });
    expect(report.status).toBe(200);
    expect(await report.text()).not.toContain(supplier.code);
    const csv = await app.request("/api/app/inventory/rm/export?search=RT-RM-ffo", { headers: auth(token) });
    expect(csv.status).toBe(200);
    expect(await csv.text()).not.toContain(supplier.code);
    const inferred = await app.request("/api/app/inventory/rm?search=FFO%20secret", { headers: auth(token) });
    expect(await inferred.text()).toContain('"total":0');
    const response = await app.request(`/api/app/inventory/rm/${rm.slug}`, { method: "PUT", headers: json(token), body: JSON.stringify({ name: "blocked", suppliers: [] }) });
    expect(response.status).toBe(403);
    expect((await prisma.item.findUniqueOrThrow({ where: { slug: rm.slug } })).name).toBe(rm.name);
    const bulk = await app.request("/api/app/inventory/rm/forecast-eligibility", { method: "PATCH", headers: json(token), body: JSON.stringify({ slugs: [rm.slug], is_others: true }) });
    expect(bulk.status).toBe(403);
    const ffoToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["inventory:rm:read", "inventory:rm:write", "supplier:fragrance:read"], is_system: false, email: "staff@test.local" });
    const permitted = await app.request(`/api/app/inventory/rm/${rm.slug}`, { method: "PUT", headers: json(ffoToken), body: JSON.stringify({ name: "RT-RM-ffo-authorized" }) });
    expect(permitted.status).toBe(200);
});

test("F1: an update of a fragrance RM without fragrance read gets 403 before the supplier lookup, not 404", async () => {
    const token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["inventory:rm:read", "inventory:rm:write", "supplier:read"], is_system: false, email: "staff@test.local" });
    const supplier = await prisma.supplier.create({ data: { slug: "RT-RM-ffo-f1", code: "RT-RM-ffo-f1", name: "RT-RM-Supp-FFO F1", is_fragrance: true } });
    const rm = await seedRM("RT-RM-ffo-f1", supplier);
    const suppliers = [
        { supplier: { name: "RT-RM-Supp-Inline F1", country: "Indonesia" }, unit_price: 1, currency: "IDR" },
        { supplier_slug: "RT-RM-Supp-unknown-f1", unit_price: 1, currency: "IDR" },
    ];
    const response = await app.request(`/api/app/inventory/rm/${rm.slug}`, { method: "PUT", headers: json(token), body: JSON.stringify({ suppliers }) });
    expect(response.status).toBe(403);
    expect(await prisma.supplier.count({ where: { name: "RT-RM-Supp-Inline F1" } })).toBe(0);
});

test("RM General edit remains available without fragrance read", async () => {
    const token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["inventory:rm:read", "inventory:rm:write", "supplier:read"], is_system: false, email: "staff@test.local" });
    const rm = await seedRM("RT-RM-general");
    const response = await app.request(`/api/app/inventory/rm/${rm.slug}`, { method: "PUT", headers: json(token), body: JSON.stringify({ name: "RT-RM-general-edited" }) });
    expect(response.status).toBe(200);
});

const BASE_BODY = {
    sku: `${SKU_PREFIX}BASE`,
    name: "RT-RM-Patchouli Oil",
    unit: "RT-RM-Unit-KG",
    raw_mat_category: "RT-RM-Cat-Fragrance",
};

async function createRM(overrides = {}) {
    const res = await app.request("/api/app/inventory/rm", {
        method: "POST", headers: json(superToken),
        body: JSON.stringify({ ...BASE_BODY, sku: nextSku(), ...overrides }),
    });
    const body = (await res.json()) as { data: { slug: string } };
    return body.data;
}

// Auth gates
describe("Auth gates", () => {
    test("401 without token", async () => {
        expect((await app.request("/api/app/inventory/rm")).status).toBe(401);
    });
    test("403 without inventory:rm:read", async () => {
        expect((await app.request("/api/app/inventory/rm", { headers: auth(noPermToken) })).status).toBe(403);
    });
});

// GET /
describe("GET /api/app/inventory/rm", () => {
    test("200 returns paginated shape", async () => {
        const res = await app.request("/api/app/inventory/rm", { headers: auth(superToken) });
        const body = (await res.json()) as { data: { items: unknown[]; total: number } };
        expect(res.status).toBe(200);
        expect(Array.isArray(body.data.items)).toBe(true);
        expect(typeof body.data.total).toBe("number");
    });

    test("z_value present with inventory:rm-forecast:read", async () => {
        const rm = await createRM({ z_value: 1.8 });
        const res = await app.request("/api/app/inventory/rm", { headers: auth(superToken) });
        const body = (await res.json()) as { data: { items: Array<{ slug: string; z_value: number | null }> } };
        const item = body.data.items.find((i) => i.slug === rm.slug);
        expect(item?.z_value).toBe(1.8);
    });

    test("z_value null without inventory:rm-forecast:read", async () => {
        const rm = await createRM({ z_value: 1.8 });
        const res = await app.request("/api/app/inventory/rm", { headers: auth(noFcstToken) });
        const body = (await res.json()) as { data: { items: Array<{ slug: string; z_value: number | null }> } };
        const item = body.data.items.find((i) => i.slug === rm.slug);
        expect(item?.z_value).toBeNull();
    });
});

// The pair filter is gone with the pair (item master: one item per good); the exact SKU filter replaces the barcode one (IM1b).
describe("GET /api/app/inventory/rm exact SKU filter", () => {
    test("sku=<value> returns the one RM, also from Trash, parsed by the shared schema", async () => {
        const rm = await createRM({ sku: "RT-RM-BC-EXACT" });
        await prisma.item.update({ where: { slug: rm.slug }, data: { deleted_at: new Date() } });

        const res = await app.request("/api/app/inventory/rm?sku=RT-RM-BC-EXACT", { headers: auth(superToken) });

        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { items: unknown[] } };
        expect(body.data.items).toHaveLength(1);
        const item = ResponseRMSchema.parse(body.data.items[0]);
        expect(item).toMatchObject({ slug: rm.slug, sku: "RT-RM-BC-EXACT", roles: ["RM"] });
    });

    test("422 for a SKU over 100 characters", async () => {
        const res = await app.request(`/api/app/inventory/rm?sku=${"X".repeat(101)}`, { headers: auth(superToken) });
        expect(res.status).toBe(422);
    });
});

// POST /
describe("POST /api/app/inventory/rm", () => {
    test("201 creates RM and response passes contract", async () => {
        const res = await app.request("/api/app/inventory/rm", {
            method: "POST", headers: json(superToken),
            body: JSON.stringify(BASE_BODY),
        });
        const body = (await res.json()) as { data: unknown };
        expect(res.status).toBe(201);
        expect(ResponseRMSchema.safeParse(body.data).success).toBe(true);
    });

    test("422 on missing name", async () => {
        const res = await app.request("/api/app/inventory/rm", {
            method: "POST", headers: json(superToken),
            body: JSON.stringify({ unit: "RT-RM-Unit-KG" }),
        });
        expect(res.status).toBe(422);
    });

    test("AC2: 201 stores the currency of each supplier row on its link", async () => {
        const supplier = await prisma.supplier.create({ data: { slug: "rt-rm-supp-cur", code: "RT-RM-SUPP-CUR", name: "RT-RM-Supp-Cur", currency: "IDR" } });

        const res = await app.request("/api/app/inventory/rm", {
            method: "POST", headers: json(superToken),
            body: JSON.stringify({ ...BASE_BODY, suppliers: [{ supplier_slug: supplier.slug, unit_price: 12.5, currency: "USD" }] }),
        });

        expect(res.status).toBe(201);
        const link = await prisma.supplierMaterial.findFirstOrThrow({ where: { supplier_id: supplier.id } });
        expect([link.currency, Number(link.unit_price)]).toEqual(["USD", 12.5]);
    });

    test("AB1: 422 on a currency outside SupplierCurrency, and nothing is written", async () => {
        const supplier = await prisma.supplier.create({ data: { slug: "rt-rm-supp-gbp", code: "RT-RM-SUPP-GBP", name: "RT-RM-Supp-Gbp", currency: "IDR" } });

        const res = await app.request("/api/app/inventory/rm", {
            method: "POST", headers: json(superToken),
            body: JSON.stringify({ ...BASE_BODY, suppliers: [{ supplier_slug: supplier.slug, unit_price: 10, currency: "GBP" }] }),
        });

        expect(res.status).toBe(422);
        expect(await prisma.item.count({ where: { name: BASE_BODY.name } })).toBe(0);
        expect(await prisma.supplierMaterial.count({ where: { supplier_id: supplier.id } })).toBe(0);
    });

    test("AC3: 422 VALIDATION_ERROR on a supplier row without currency, and nothing is written", async () => {
        const supplier = await prisma.supplier.create({ data: { slug: "rt-rm-supp-nocur", code: "RT-RM-NOCUR",name: "RT-RM-Supp-NoCur", currency: "USD" } });

        const res = await app.request("/api/app/inventory/rm", {
            method: "POST", headers: json(superToken),
            body: JSON.stringify({ ...BASE_BODY, suppliers: [{ supplier_slug: supplier.slug, unit_price: 10 }] }),
        });

        expect(res.status).toBe(422);
        expect(((await res.json()) as { code: string }).code).toBe("VALIDATION_ERROR");
        expect(await prisma.item.count({ where: { name: BASE_BODY.name } })).toBe(0);
        expect(await prisma.supplierMaterial.count({ where: { supplier_id: supplier.id } })).toBe(0);
    });

    test("z_value null in response without inventory:rm-forecast:read, even though it was persisted", async () => {
        const res = await app.request("/api/app/inventory/rm", {
            method: "POST", headers: json(noFcstToken),
            body: JSON.stringify({ ...BASE_BODY, z_value: 1.8 }),
        });
        const body = (await res.json()) as { data: { slug: string; z_value: number | null } };
        expect(res.status).toBe(201);
        expect(body.data.z_value).toBeNull();
        const rm = await prisma.item.findUniqueOrThrow({ where: { slug: body.data.slug } });
        const param = await prisma.rawMaterialForecastParam.findUnique({ where: { rm_id: rm.id } });
        expect(Number(param?.z_value)).toBe(1.8);
    });
});

describe("PATCH /api/app/inventory/rm/forecast-eligibility", () => {
    test("200 updates bounded selected slugs", async () => {
        const rm = await createRM({ is_others: false });
        const res = await app.request("/api/app/inventory/rm/forecast-eligibility", {
            method: "PATCH",
            headers: json(superToken),
            body: JSON.stringify({ slugs: [rm.slug], is_others: true }),
        });
        const body = (await res.json()) as { data: { affected: number } };
        expect(res.status).toBe(200);
        expect(body.data.affected).toBe(1);
        expect((await prisma.item.findUnique({ where: { slug: rm.slug } }))?.is_others).toBe(true);
    });

    test("403 without inventory:rm:write", async () => {
        const res = await app.request("/api/app/inventory/rm/forecast-eligibility", {
            method: "PATCH",
            headers: json(noPermToken),
            body: JSON.stringify({ slugs: ["rm-a"], is_others: true }),
        });
        expect(res.status).toBe(403);
    });

    test("422 rejects more than 500 selected slugs", async () => {
        const res = await app.request("/api/app/inventory/rm/forecast-eligibility", {
            method: "PATCH",
            headers: json(superToken),
            body: JSON.stringify({ slugs: Array.from({ length: 501 }, (_, index) => `rm-${index}`), is_others: true }),
        });
        expect(res.status).toBe(422);
    });
});

// GET /:slug
describe("GET /api/app/inventory/rm/:slug", () => {
    test("200 returns RM detail", async () => {
        const rm = await createRM();
        const res = await app.request(`/api/app/inventory/rm/${rm.slug}`, { headers: auth(superToken) });
        const body = (await res.json()) as { data: unknown };
        expect(res.status).toBe(200);
        expect(ResponseRMSchema.safeParse(body.data).success).toBe(true);
    });

    test("404 for unknown slug", async () => {
        const res = await app.request("/api/app/inventory/rm/rm-not-exist-999", { headers: auth(superToken) });
        expect(res.status).toBe(404);
    });

    test("z_value null without inventory:rm-forecast:read", async () => {
        const rm = await createRM({ z_value: 1.8 });
        const res = await app.request(`/api/app/inventory/rm/${rm.slug}`, { headers: auth(noFcstToken) });
        const body = (await res.json()) as { data: { z_value: number | null } };
        expect(body.data.z_value).toBeNull();
    });
});

// PUT /:slug
describe("PUT /api/app/inventory/rm/:slug", () => {
    test("200 partial update", async () => {
        const rm = await createRM();
        const res = await app.request(`/api/app/inventory/rm/${rm.slug}`, {
            method: "PUT", headers: json(superToken),
            body: JSON.stringify({ name: "RT-RM-Updated Oil" }),
        });
        const body = (await res.json()) as { data: { name: string } };
        expect(res.status).toBe(200);
        expect(body.data.name).toBe("RT-RM-Updated Oil");
    });

    test("AC3: 422 VALIDATION_ERROR on a supplier row without currency, and the stored link is unchanged", async () => {
        const supplier = await prisma.supplier.create({ data: { slug: "rt-rm-supp-nocur-put", code: "RT-RM-NOCUR-P",name: "RT-RM-Supp-NoCur-Put", currency: "IDR" } });
        const rm = await createRM({ suppliers: [{ supplier_slug: supplier.slug, unit_price: 12.5, currency: "USD" }] });

        const res = await app.request(`/api/app/inventory/rm/${rm.slug}`, {
            method: "PUT", headers: json(superToken),
            body: JSON.stringify({ name: "RT-RM-NoCur Renamed", suppliers: [{ supplier_slug: supplier.slug, unit_price: 185000 }] }),
        });

        expect(res.status).toBe(422);
        expect(((await res.json()) as { code: string }).code).toBe("VALIDATION_ERROR");
        expect((await prisma.item.findUniqueOrThrow({ where: { slug: rm.slug } })).name).toBe(BASE_BODY.name);
        const link = await prisma.supplierMaterial.findFirstOrThrow({ where: { supplier_id: supplier.id } });
        expect([link.currency, Number(link.unit_price)]).toEqual(["USD", 12.5]);
    });

    test("z_value null in response without inventory:rm-forecast:read, even though it was persisted", async () => {
        const rm = await createRM();
        const res = await app.request(`/api/app/inventory/rm/${rm.slug}`, {
            method: "PUT", headers: json(noFcstToken),
            body: JSON.stringify({ z_value: 1.9 }),
        });
        const body = (await res.json()) as { data: { z_value: number | null } };
        expect(res.status).toBe(200);
        expect(body.data.z_value).toBeNull();
        const row = await prisma.item.findUniqueOrThrow({ where: { slug: rm.slug } });
        const param = await prisma.rawMaterialForecastParam.findUnique({ where: { rm_id: row.id } });
        expect(Number(param?.z_value)).toBe(1.9);
    });
});

// DELETE /:slug (soft-delete)
describe("DELETE /api/app/inventory/rm/:slug", () => {
    test("200 soft-deletes RM", async () => {
        const rm = await createRM();
        const res = await app.request(`/api/app/inventory/rm/${rm.slug}`, {
            method: "DELETE", headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const row = await prisma.item.findFirst({ where: { slug: rm.slug } });
        expect(row?.deleted_at).not.toBeNull();
    });

    test("404 ITEM_NOT_FOUND if already soft-deleted (N7: an item in Trash for a write)", async () => {
        const rm = await createRM();
        await app.request(`/api/app/inventory/rm/${rm.slug}`, { method: "DELETE", headers: auth(superToken) });
        const res = await app.request(`/api/app/inventory/rm/${rm.slug}`, { method: "DELETE", headers: auth(superToken) });
        expect(res.status).toBe(404);
        expect(((await res.json()) as { code: string }).code).toBe(ITEM_ERROR_CODE.ITEM_NOT_FOUND);
    });

    /** Puts the RM in a new anchor group as its only member; the rows are written directly. */
    async function addToAnchorGroup(slug: string) {
        const member = await prisma.item.findUniqueOrThrow({ where: { slug } });
        const anchor = await prisma.item.findUniqueOrThrow({ where: { slug: (await createRM({ name: "RT-RM-Anchor" })).slug } });
        const group = await prisma.rmAnchorGroup.create({
            data: {
                name: "RT-RM-group",
                anchor_unit_label: "lembar",
                units_per_pack: 100,
                stock_per_anchor_unit: 1,
                items: { create: [{ rm_id: anchor.id, role: "ANCHOR" }, { rm_id: member.id, role: "MEMBER", yield_per_anchor_unit: 256 }] },
            },
        });
        return { member, group };
    }

    test("401 without a token and 403 without inventory:rm:delete; the RM and its anchor group item stay", async () => {
        const rm = await createRM();
        const { member } = await addToAnchorGroup(rm.slug);

        expect((await app.request(`/api/app/inventory/rm/${rm.slug}`, { method: "DELETE" })).status).toBe(401);
        expect((await app.request(`/api/app/inventory/rm/${rm.slug}`, { method: "DELETE", headers: auth(noPermToken) })).status).toBe(403);

        expect((await prisma.item.findUniqueOrThrow({ where: { id: member.id } })).deleted_at).toBeNull();
        expect(await prisma.rmAnchorGroupItem.count({ where: { rm_id: member.id } })).toBe(1);
    });

    test("BR18: 200 removes the anchor group item and the activity log names the group, the role, and the yield", async () => {
        const rm = await createRM();
        const { member } = await addToAnchorGroup(rm.slug);

        const res = await app.request(`/api/app/inventory/rm/${rm.slug}`, { method: "DELETE", headers: auth(deleteToken) });

        expect(res.status).toBe(200);
        expect((await res.json()).data).toEqual({ deleted: true });
        expect(await prisma.rmAnchorGroupItem.count({ where: { rm_id: member.id } })).toBe(0);
        const logs = await prisma.loggingActivity.findMany({ where: { email: DELETE_ACTOR_EMAIL } });
        expect(logs.map((log) => [log.activity, log.description])).toEqual([
            ["DELETE", `Soft-delete RM #${rm.slug}; removed from anchor group "RT-RM-group" (MEMBER, yield 256)`],
        ]);
    });

    test("an RM outside every anchor group keeps the plain activity description", async () => {
        const rm = await createRM();

        await app.request(`/api/app/inventory/rm/${rm.slug}`, { method: "DELETE", headers: auth(deleteToken) });

        const logs = await prisma.loggingActivity.findMany({ where: { email: DELETE_ACTOR_EMAIL } });
        expect(logs.map((log) => log.description)).toEqual([`Soft-delete RM #${rm.slug}`]);
    });
});

// PATCH /restore/:slug
describe("PATCH /api/app/inventory/rm/restore/:slug", () => {
    test("200 restores from trash", async () => {
        const rm = await createRM();
        await app.request(`/api/app/inventory/rm/${rm.slug}`, { method: "DELETE", headers: auth(superToken) });
        const res = await app.request(`/api/app/inventory/rm/restore/${rm.slug}`, {
            method: "PATCH", headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const row = await prisma.item.findFirst({ where: { slug: rm.slug } });
        expect(row?.deleted_at).toBeNull();
    });
});

// DELETE /force/:slug
describe("DELETE /api/app/inventory/rm/force/:slug", () => {
    test("200 permanently deletes from trash", async () => {
        const rm = await createRM();
        await app.request(`/api/app/inventory/rm/${rm.slug}`, { method: "DELETE", headers: auth(superToken) });
        const res = await app.request(`/api/app/inventory/rm/force/${rm.slug}`, {
            method: "DELETE", headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        expect(await prisma.item.findFirst({ where: { slug: rm.slug } })).toBeNull();
    });

    test("400 if not in trash", async () => {
        const rm = await createRM();
        const res = await app.request(`/api/app/inventory/rm/force/${rm.slug}`, {
            method: "DELETE", headers: auth(superToken),
        });
        expect(res.status).toBe(400);
    });
});

// DELETE /clean
describe("DELETE /api/app/inventory/rm/clean", () => {
    test("200 cleans all trash and returns deleted count", async () => {
        const rm = await createRM();
        await app.request(`/api/app/inventory/rm/${rm.slug}`, { method: "DELETE", headers: auth(superToken) });
        const res = await app.request("/api/app/inventory/rm/clean", {
            method: "DELETE", headers: auth(superToken),
        });
        const body = (await res.json()) as { data: { deleted: number } };
        expect(res.status).toBe(200);
        expect(body.data.deleted).toBeGreaterThanOrEqual(1);
    });

    test("400 if trash is empty", async () => {
        const res = await app.request("/api/app/inventory/rm/clean", {
            method: "DELETE", headers: auth(superToken),
        });
        expect(res.status).toBe(400);
    });
});

// GET /export
describe("GET /api/app/inventory/rm/export", () => {
    test("returns 200 text/csv with valid query", async () => {
        const res = await app.request(
            "/api/app/inventory/rm/export",
            { headers: auth(superToken) },
        );
        expect(res.status).toBe(200);
        expect(res.headers.get("content-type")).toMatch(/text\/csv/);
    });

    test("returns 401 when unauthenticated", async () => {
        const res = await app.request("/api/app/inventory/rm/export");
        expect(res.status).toBe(401);
    });

    test("returns 403 without inventory:rm:read permission", async () => {
        const res = await app.request(
            "/api/app/inventory/rm/export",
            { headers: auth(noPermToken) },
        );
        expect(res.status).toBe(403);
    });

    test("returns CSV with only requested visibleColumns in header", async () => {
        const res = await app.request(
            "/api/app/inventory/rm/export?visibleColumns=slug,name",
            { headers: auth(superToken) },
        );
        expect(res.status).toBe(200);
        const text   = await res.text();
        const header = text.replace(/^﻿/, "").split("\n")[0];
        expect(header).toContain("SLUG");
        expect(header).toContain("MATERIAL NAME");
        expect(header).not.toContain("CATEGORY");
    });

    test("Z_VALUE column absent without inventory:rm-forecast:read", async () => {
        const res = await app.request(
            "/api/app/inventory/rm/export",
            { headers: auth(noFcstToken) },
        );
        expect(res.status).toBe(200);
        const text   = await res.text();
        const header = text.replace(/^﻿/, "").split("\n")[0];
        expect(header).not.toContain("Z_VALUE");
    });

    test("Z_VALUE column present with inventory:rm-forecast:read", async () => {
        const res = await app.request(
            "/api/app/inventory/rm/export",
            { headers: auth(superToken) },
        );
        expect(res.status).toBe(200);
        const text   = await res.text();
        const header = text.replace(/^﻿/, "").split("\n")[0];
        expect(header).toContain("Z_VALUE");
    });
});

// Master endpoints
describe("Master endpoints", () => {
    test("GET /api/app/master/unit returns paginated shape", async () => {
        const res  = await app.request("/api/app/master/unit", { headers: auth(superToken) });
        const body = (await res.json()) as { data: { items: Array<{ name: string }> } };
        expect(res.status).toBe(200);
        expect(Array.isArray(body.data.items)).toBe(true);
    });

    test("GET /api/app/master/rm-category returns paginated shape", async () => {
        const res  = await app.request("/api/app/master/rm-category", { headers: auth(superToken) });
        const body = (await res.json()) as { data: { items: Array<{ name: string }> } };
        expect(res.status).toBe(200);
        expect(Array.isArray(body.data.items)).toBe(true);
    });

    test("GET /api/app/master/rm-category?search= filters by name", async () => {
        await createRM({ name: "RT-RM-Search Cat Oil", raw_mat_category: "RT-RM-Cat-Aroma" });
        const res  = await app.request("/api/app/master/rm-category?search=RT-RM-Cat", { headers: auth(superToken) });
        const body = (await res.json()) as { data: { items: Array<{ name: string }> } };
        expect(res.status).toBe(200);
        expect(body.data.items.some((c) => c.name.includes("RT-RM-Cat"))).toBe(true);
    });
});

describe("RM supplier limits (rm-supplier-limit README BR1, BR4, BR5, BR7)", () => {
    const fakeRows = (count: number) => Array.from({ length: count }, (_, index) => ({
        supplier_slug: `rt-rm-supp-limit-${index}`, unit_price: 1000, currency: "IDR",
    }));
    const createSuppliers = async (count: number) => {
        await prisma.supplier.createMany({
            data: Array.from({ length: count }, (_, index) => ({
                slug: `rt-rm-supp-limit-${index}`, code: `RT-RM-L${index}`, name: `RT-RM-Supp-Limit-${index}`, currency: "IDR" as const,
            })),
        });
        return prisma.supplier.findMany({ where: { slug: { startsWith: "rt-rm-supp-limit-" } }, orderBy: { id: "asc" } });
    };
    const storeLinks = (rmSlug: string, suppliers: ReadonlyArray<{ id: number }>) => prisma.item.findUniqueOrThrow({ where: { slug: rmSlug } })
        .then((rm) => prisma.supplierMaterial.createMany({
            data: suppliers.map((supplier) => ({ supplier_id: supplier.id, raw_material_id: rm.id, unit_price: 1000, currency: "IDR" as const })),
        }));
    const linkCount = (rmSlug: string) => prisma.supplierMaterial.count({ where: { raw_material: { slug: rmSlug } } });
    const put = (slug: string, body: unknown) => app.request(`/api/app/inventory/rm/${slug}`, {
        method: "PUT", headers: json(superToken), body: JSON.stringify(body),
    });
    // A body above 512 KB whose fields would pass the schema if it were parsed.
    const oversized = (body: object) => JSON.stringify({ ...body, padding: "x".repeat(600 * 1024) });
    type ErrorBody = { code: string; message: string; details?: Array<{ path: Array<string | number>; message: string }> };

    test("AC1: POST with 6 supplier rows answers 422 VALIDATION_ERROR, and nothing is written", async () => {
        const res = await app.request("/api/app/inventory/rm", {
            method: "POST", headers: json(superToken), body: JSON.stringify({ ...BASE_BODY, suppliers: fakeRows(6) }),
        });
        const body = (await res.json()) as ErrorBody;

        expect(res.status).toBe(422);
        expect(body.code).toBe("VALIDATION_ERROR");
        expect(JSON.stringify(body)).toContain("Maksimal 5 supplier per bahan baku");
        expect(await prisma.item.count({ where: { name: BASE_BODY.name } })).toBe(0);
    });

    test("AC10: POST with a body above 512 KB answers 413 PAYLOAD_TOO_LARGE, and nothing is written", async () => {
        const res = await app.request("/api/app/inventory/rm", {
            method: "POST", headers: json(superToken), body: oversized(BASE_BODY),
        });

        expect(res.status).toBe(413);
        expect(((await res.json()) as ErrorBody).code).toBe("PAYLOAD_TOO_LARGE");
        expect(await prisma.item.count({ where: { name: BASE_BODY.name } })).toBe(0);
    });

    test("AC6: PUT of an RM with 6 stored links and the same 6 suppliers answers 200", async () => {
        const suppliers = await createSuppliers(6);
        const rm = await createRM();
        await storeLinks(rm.slug, suppliers);

        const res = await put(rm.slug, { suppliers: suppliers.map((supplier) => ({ supplier_slug: supplier.slug, unit_price: 2000, currency: "IDR" })) });

        expect(res.status).toBe(200);
        expect(ResponseRMSchema.safeParse(((await res.json()) as { data: unknown }).data).success).toBe(true);
        expect(await linkCount(rm.slug)).toBe(6);
    });

    test("AC4: PUT with 51 supplier rows answers 422 VALIDATION_ERROR, and the RM is unchanged", async () => {
        const rm = await createRM();

        const res = await put(rm.slug, { name: "RT-RM-Limit Renamed", suppliers: fakeRows(51) });
        const body = (await res.json()) as ErrorBody;

        expect(res.status).toBe(422);
        expect(body.code).toBe("VALIDATION_ERROR");
        expect(JSON.stringify(body)).toContain("Maksimal 50 supplier per permintaan");
        expect((await prisma.item.findUniqueOrThrow({ where: { slug: rm.slug } })).name).toBe(BASE_BODY.name);
    });

    test("AC5: PUT of an RM with 3 links and 6 suppliers answers 422 on the suppliers field, and nothing is written", async () => {
        const suppliers = await createSuppliers(6);
        const rm = await createRM();
        await storeLinks(rm.slug, suppliers.slice(0, 3));

        const res = await put(rm.slug, { name: "RT-RM-Limit Renamed", suppliers: suppliers.map((supplier) => ({ supplier_slug: supplier.slug, unit_price: 2000, currency: "IDR" })) });
        const body = (await res.json()) as ErrorBody;

        expect(res.status).toBe(422);
        expect(body.code).toBe("VALIDATION_ERROR");
        expect(body.details).toEqual([{ path: ["suppliers"], message: "Maksimal 5 supplier untuk bahan baku ini" }]);
        expect((await prisma.item.findUniqueOrThrow({ where: { slug: rm.slug } })).name).toBe(BASE_BODY.name);
        expect(await linkCount(rm.slug)).toBe(3);
    });

    test("AC10: PUT with a body above 512 KB answers 413 PAYLOAD_TOO_LARGE, and the RM is unchanged", async () => {
        const rm = await createRM();

        const res = await app.request(`/api/app/inventory/rm/${rm.slug}`, {
            method: "PUT", headers: json(superToken), body: oversized({ name: "RT-RM-Limit Renamed" }),
        });

        expect(res.status).toBe(413);
        expect(((await res.json()) as ErrorBody).code).toBe("PAYLOAD_TOO_LARGE");
        expect((await prisma.item.findUniqueOrThrow({ where: { slug: rm.slug } })).name).toBe(BASE_BODY.name);
    });
});
