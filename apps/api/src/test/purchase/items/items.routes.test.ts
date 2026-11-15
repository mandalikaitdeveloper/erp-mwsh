import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { z } from "zod";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { ResponseItemOptionsSchema } from "@erp/shared/purchase/item/item-options.schema";
import { TEST_STAFF_ID } from "../../setup.js";
import { createRmItem, rmItems } from "../purchase-item.fixture.js";

// Plan T16: GET /api/app/purchase/items/options, the PO line picker (IM15, IM19, IM25, IM26).

const PATH = "/api/app/purchase/items/options";
const RUN = Date.now().toString(36).slice(-6);
const PREFIX = `pio-${RUN}-`;
const EMAIL = "po-items-options@test.local";
const Envelope = z.object({ status: z.literal("success"), data: ResponseItemOptionsSchema });
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const tokenWith = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: EMAIL });

let noPermToken: string;
let writeToken: string;
let writeSupplierToken: string;
let writeFragranceToken: string;
const supplierIds: number[] = [];

async function cleanup(): Promise<void> {
    await prisma.supplierMaterial.deleteMany({ where: { supplier_id: { in: supplierIds.splice(0) } } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: `PIO${RUN}` } } });
    await rmItems.deleteMany({ where: { slug: { startsWith: PREFIX } } });
}

beforeAll(async () => {
    noPermToken = await tokenWith([]);
    writeToken = await tokenWith(["purchase:po:local:write"]);
    writeSupplierToken = await tokenWith(["purchase:po:local:write", "supplier:read"]);
    writeFragranceToken = await tokenWith(["purchase:po:fragrance:write", "supplier:read", "supplier:fragrance:read"]);
});
afterAll(cleanup);
afterEach(cleanup);

beforeEach(async () => {
    await cleanup();
    const local = await prisma.supplier.create({ data: { code: `PIO${RUN}L`, slug: `${PREFIX}local`, name: "Options Local", source: "LOCAL", currency: "IDR", updated_by: EMAIL } });
    const fragrance = await prisma.supplier.create({ data: { code: `PIO${RUN}F`, slug: `${PREFIX}frg`, name: "Options Fragrance", source: "IMPORT", currency: "USD", is_fragrance: true, updated_by: EMAIL } });
    supplierIds.push(local.id, fragrance.id);
    const rm = await createRmItem({ slug: `${PREFIX}rm`, sku: `${PREFIX}RM`.toUpperCase(), name: `${PREFIX}Alpha RM`, roles: ["RM"] });
    const fg = await createRmItem({ slug: `${PREFIX}fg`, sku: `${PREFIX}FG`.toUpperCase(), name: `${PREFIX}Beta FG`, roles: ["FG"] });
    const dual = await createRmItem({ slug: `${PREFIX}dual`, sku: `${PREFIX}DUAL`.toUpperCase(), name: `${PREFIX}Gamma Dual`, roles: ["FG", "RM"] });
    await createRmItem({ slug: `${PREFIX}gen`, sku: `${PREFIX}GEN`.toUpperCase(), name: `${PREFIX}Delta General`, roles: [] });
    await createRmItem({ slug: `${PREFIX}disc`, sku: `${PREFIX}DISC`.toUpperCase(), name: `${PREFIX}Echo Discontinued`, roles: ["RM"], status: "DISCONTINUE" });
    await createRmItem({ slug: `${PREFIX}trash`, sku: `${PREFIX}TRASH`.toUpperCase(), name: `${PREFIX}Foxtrot Trash`, roles: ["RM"], deleted_at: new Date() });
    await prisma.supplierMaterial.createMany({ data: [
        { supplier_id: local.id, currency: "IDR", raw_material_id: rm.id, unit_price: 1500, is_preferred: true, lead_time: 5 },
        { supplier_id: local.id, currency: "IDR", raw_material_id: fg.id, unit_price: 9000, is_preferred: true },
        { supplier_id: fragrance.id, currency: "USD", raw_material_id: dual.id, unit_price: 2, is_preferred: true },
    ] });
});

const read = async (query: string, token: string) => {
    const res = await app.request(`${PATH}?search=${PREFIX}${query}`, { headers: auth(token) });
    return { res, body: res.status === 200 ? Envelope.parse(await res.json()) : null };
};

describe("GET /purchase/items/options", () => {
    test("401 without a token", async () => {
        expect((await app.request(PATH)).status).toBe(401);
    });

    test("403 for a token without a PO write key", async () => {
        const res = await app.request(PATH, { headers: auth(noPermToken) });
        expect(res.status).toBe(403);
    });

    test("200 lists RM, FG, dual-role, and general items; DISCONTINUE and Trash stay out", async () => {
        const { res, body } = await read("", writeToken);
        expect(res.status).toBe(200);
        const bySlug = new Map(body!.data.map((row) => [row.slug, row]));
        expect([...bySlug.keys()].sort()).toEqual([`${PREFIX}dual`, `${PREFIX}fg`, `${PREFIX}gen`, `${PREFIX}rm`].sort());
        expect(bySlug.get(`${PREFIX}rm`)).toMatchObject({ item_kind: "ROLE", roles: ["RM"] });
        expect(bySlug.get(`${PREFIX}fg`)).toMatchObject({ item_kind: "ROLE", roles: ["FG"] });
        expect(bySlug.get(`${PREFIX}dual`)).toMatchObject({ item_kind: "ROLE", roles: ["FG", "RM"] });
        expect(bySlug.get(`${PREFIX}gen`)).toMatchObject({ item_kind: "GENERAL", roles: [] });
        expect(body!.data.map((row) => row.name)).toEqual([...body!.data.map((row) => row.name)].sort());
    });

    test("IM19: supplier rows follow the supplier read access; none without supplier:read", async () => {
        const noSupplier = (await read("", writeToken)).body!.data;
        expect(noSupplier.every((row) => row.suppliers.length === 0)).toBe(true);

        const general = (await read("", writeSupplierToken)).body!.data;
        const generalBySlug = new Map(general.map((row) => [row.slug, row]));
        expect(generalBySlug.get(`${PREFIX}rm`)?.suppliers).toEqual([
            { supplier_slug: `${PREFIX}local`, supplier_name: "Options Local", currency: "IDR", unit_price: 1500, is_preferred: true, lead_time: 5 },
        ]);
        expect(generalBySlug.get(`${PREFIX}dual`)?.suppliers).toEqual([]);

        const fragrance = (await read("", writeFragranceToken)).body!.data;
        expect(new Map(fragrance.map((row) => [row.slug, row])).get(`${PREFIX}dual`)?.suppliers).toMatchObject([{ supplier_slug: `${PREFIX}frg`, currency: "USD", unit_price: 2 }]);
    });

    test("supplier_slug keeps only the items with a price row for that supplier", async () => {
        const res = await app.request(`${PATH}?supplier_slug=${PREFIX}local&search=${PREFIX}`, { headers: auth(writeSupplierToken) });
        const slugs = Envelope.parse(await res.json()).data.map((row) => row.slug).sort();
        expect(slugs).toEqual([`${PREFIX}fg`, `${PREFIX}rm`].sort());
    });

    test("search matches the SKU, and take caps the list", async () => {
        expect((await read("dual".toUpperCase(), writeToken)).body!.data.map((row) => row.slug)).toEqual([`${PREFIX}dual`]);
        const capped = await app.request(`${PATH}?search=${PREFIX}&take=2`, { headers: auth(writeToken) });
        expect(Envelope.parse(await capped.json()).data).toHaveLength(2);
    });

    test("422 on take over the cap, an unknown query key, and a long search", async () => {
        for (const query of ["take=51", "take=0", "page=2", `search=${"x".repeat(101)}`]) {
            const res = await app.request(`${PATH}?${query}`, { headers: auth(writeToken) });
            expect(res.status).toBe(422);
        }
    });
});
