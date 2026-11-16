import { describe, test, expect, beforeAll, afterEach } from "bun:test";
import { ITEM_ERROR_CODE, ResponseItemSuppliersSchema } from "@erp/shared/inventory/item/item.schema";
import type { PermissionKey } from "@erp/shared/rbac/permissions";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { deleteItemLeftovers, deleteItems, seedItem } from "../fg-item.fixture.js";

/*
 * Plan T26, IM26 on an FG-only item: GET and PUT /inventory/fg/:slug/suppliers. AC24: supplier reads are
 * filtered (IM19), a fragrance supplier needs fragrance access (403), two parallel preferred saves leave
 * one preferred row. AB17: the endpoint serves FG-only items; a general, RM-only, dual-role, or trashed item answers 404.
 */

const P = "FS26-";
const SLUG = "fs26-";
const BASE = "/api/app/inventory/fg";

let sequence = 0;
const token = (perms: readonly PermissionKey[]) => encryptAccess({
    sub: TEST_STAFF_ID, role: "staff", perms: [...perms], is_system: false, email: "staff@test.local",
});

let readerNoSupplier: string;
let readerGeneral: string;
let readerBoth: string;
let writerNoFragrance: string;
let writerFull: string;
let itemKeysOnly: string;
let rmKeysOnly: string;

const cleanup = async () => {
    await deleteItems({ sku: { startsWith: P } });
    await deleteItemLeftovers(P);
    await prisma.supplier.deleteMany({ where: { slug: { startsWith: SLUG } } });
    await prisma.loggingActivity.deleteMany({ where: { description: { contains: P } } });
};

beforeAll(async () => {
    readerNoSupplier = await token(["inventory:fg:read"]);
    readerGeneral = await token(["inventory:fg:read", "supplier:read"]);
    readerBoth = await token(["inventory:fg:read", "supplier:read", "supplier:fragrance:read"]);
    writerNoFragrance = await token(["inventory:fg:read", "inventory:fg:write", "supplier:read"]);
    writerFull = await token(["inventory:fg:read", "inventory:fg:write", "supplier:read", "supplier:fragrance:read"]);
    itemKeysOnly = await token(["inventory:item:read", "inventory:item:write", "inventory:item:delete"]);
    rmKeysOnly = await token(["inventory:rm:read", "inventory:rm:write", "supplier:read", "supplier:fragrance:read"]);
    await cleanup();
});

afterEach(cleanup);

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({ ...auth(t), "content-type": "application/json" });
type ErrorBody = { code: string; message: string };
const errorOf = async (res: Response) => (await res.json()) as ErrorBody;
const dataOf = async <T>(res: Response) => ((await res.json()) as { data: T }).data;

const getRows = (slug: string, t: string) => app.request(`${BASE}/${slug}/suppliers`, { headers: auth(t) });
const putRows = (slug: string, suppliers: unknown[], t: string) => app.request(`${BASE}/${slug}/suppliers`, {
    method: "PUT", headers: json(t), body: JSON.stringify({ suppliers }),
});
const row = (supplierSlug: string, extra: Record<string, unknown> = {}) => ({ supplier_slug: supplierSlug, unit_price: 100, currency: "IDR", ...extra });
const seedFg = (key: string, roles: Array<"FG" | "RM"> = ["FG"], deleted_at?: Date) =>
    seedItem({ sku: `${P}${key}`, slug: `${SLUG}${key.toLowerCase()}`, name: `${P}${key}`, roles, ...(deleted_at && { deleted_at }) });
const seedSupplier = async (isFragrance = false) => {
    const code = `FS${Date.now().toString(36)}${(sequence += 1).toString(36)}`.slice(0, 15);
    const supplier = await prisma.supplier.create({ data: { code, slug: `${SLUG}${code.toLowerCase()}`, name: `${P}Supplier ${code}`, is_fragrance: isFragrance } });
    return { id: supplier.id, slug: supplier.slug };
};
const link = (itemId: string, supplierId: number, preferred = false) =>
    prisma.supplierMaterial.create({ data: { supplier_id: supplierId, raw_material_id: itemId, currency: "IDR", unit_price: 10, is_preferred: preferred } });
const storedLinks = (itemId: string) => prisma.supplierMaterial.findMany({ where: { raw_material_id: itemId }, orderBy: { supplier_id: "asc" } });

describe("GET /inventory/fg/:slug/suppliers (IM19 read filters)", () => {
    test("AC24: a reader without supplier access gets no rows; supplier:read adds general suppliers; fragrance access adds fragrance ones", async () => {
        const item = await seedFg("READ");
        const general = await seedSupplier(false);
        const fragrance = await seedSupplier(true);
        await link(item.id, general.id, true);
        await link(item.id, fragrance.id);

        const none = ResponseItemSuppliersSchema.parse(await dataOf(await getRows(item.slug, readerNoSupplier)));
        const generalOnly = ResponseItemSuppliersSchema.parse(await dataOf(await getRows(item.slug, readerGeneral)));
        const both = ResponseItemSuppliersSchema.parse(await dataOf(await getRows(item.slug, readerBoth)));

        expect(none.suppliers).toHaveLength(0);
        expect(generalOnly.suppliers.map((s) => s.supplier_slug)).toEqual([general.slug]);
        expect(both.suppliers.map((s) => s.supplier_slug).sort()).toEqual([fragrance.slug, general.slug].sort());
    });

    test("401 without a token; 403 without inventory:fg:read", async () => {
        const item = await seedFg("AUTHR");

        const anonymous = await app.request(`${BASE}/${item.slug}/suppliers`);
        const forbidden = await getRows(item.slug, itemKeysOnly);

        expect(anonymous.status).toBe(401);
        expect(forbidden.status).toBe(403);
    });
});

describe("AB17: only FG-only items", () => {
    test("a general item, an RM-only item, a dual-role item, a trashed FG, and an unknown slug answer 404 ITEM_NOT_FOUND on GET and PUT", async () => {
        const general = await seedFg("GEN", []);
        const rmOnly = await seedFg("RMO", ["RM"]);
        const dual = await seedFg("DUAL", ["FG", "RM"]);
        const trashed = await seedFg("TRASH", ["FG"], new Date());
        const supplier = await seedSupplier();

        for (const slug of [general.slug, rmOnly.slug, dual.slug, trashed.slug, `${SLUG}unknown`]) {
            const read = await getRows(slug, readerBoth);
            const write = await putRows(slug, [row(supplier.slug)], writerFull);
            for (const res of [read, write]) {
                expect(res.status).toBe(404);
                expect((await errorOf(res)).code).toBe(ITEM_ERROR_CODE.ITEM_NOT_FOUND);
            }
        }
        expect(await prisma.supplierMaterial.count({ where: { supplier_id: supplier.id } })).toBe(0);
    });

    test("an RM token cannot write the supplier rows of an FG-only item through the FG endpoint", async () => {
        const item = await seedFg("RMTOK");

        const res = await putRows(item.slug, [], rmKeysOnly);

        expect(res.status).toBe(403);
    });
});

describe("PUT /inventory/fg/:slug/suppliers", () => {
    test("replaces the rows, keeps one preferred row, and logs", async () => {
        const item = await seedFg("PUT");
        const a = await seedSupplier(false);
        const b = await seedSupplier(false);
        await link(item.id, a.id, true);

        const res = await putRows(item.slug, [row(b.slug, { is_preferred: true, min_buy: 2, lead_time: 4 })], writerFull);

        expect(res.status).toBe(200);
        const body = ResponseItemSuppliersSchema.parse(await dataOf(res));
        expect(body.slug).toBe(item.slug);
        expect(body.suppliers[0]).toMatchObject({ supplier_slug: b.slug, unit_price: 100, currency: "IDR", min_buy: 2, lead_time: 4, is_preferred: true });
        expect((await storedLinks(item.id)).map((l) => l.supplier_id)).toEqual([b.id]);
        const log = await prisma.loggingActivity.findFirst({ where: { description: { contains: `${P}PUT` } } });
        expect(log?.description).toContain("suppliers");
    });

    test("401 without a token; 403 for a read-only token", async () => {
        const item = await seedFg("AUTHW");

        const anonymous = await app.request(`${BASE}/${item.slug}/suppliers`, { method: "PUT", body: JSON.stringify({ suppliers: [] }), headers: { "content-type": "application/json" } });
        const forbidden = await putRows(item.slug, [], readerBoth);

        expect(anonymous.status).toBe(401);
        expect(forbidden.status).toBe(403);
    });

    test("422 for two preferred rows, more than 5 suppliers, an inline supplier object, and an unknown field", async () => {
        const item = await seedFg("LIMIT");
        const slugs = await Promise.all(Array.from({ length: 6 }, async () => (await seedSupplier()).slug));

        const twoPreferred = await putRows(item.slug, [row(slugs[0]!, { is_preferred: true }), row(slugs[1]!, { is_preferred: true })], writerFull);
        const tooMany = await putRows(item.slug, slugs.map((slug) => row(slug)), writerFull);
        const inline = await putRows(item.slug, [{ supplier: { name: `${P}Inline`, country: "ID" }, unit_price: 1, currency: "IDR" }], writerFull);
        const extra = await app.request(`${BASE}/${item.slug}/suppliers`, { method: "PUT", headers: json(writerFull), body: JSON.stringify({ suppliers: [], status: "ACTIVE" }) });

        for (const res of [twoPreferred, tooMany, inline, extra]) expect(res.status).toBe(422);
        expect(await prisma.supplier.count({ where: { name: { startsWith: `${P}Inline` } } })).toBe(0);
    });

    test("AC24: an editor without fragrance access gets 403 for a fragrance supplier in the body and for a stored fragrance link", async () => {
        const item = await seedFg("FRAG");
        const fragrance = await seedSupplier(true);
        const general = await seedSupplier(false);

        const incoming = await putRows(item.slug, [row(fragrance.slug)], writerNoFragrance);
        await link(item.id, fragrance.id);
        const stored = await putRows(item.slug, [row(general.slug)], writerNoFragrance);

        expect(incoming.status).toBe(403);
        expect(stored.status).toBe(403);
        expect((await storedLinks(item.id)).map((l) => l.supplier_id)).toEqual([fragrance.id]);
    });

    test("AC24: two parallel saves that each prefer another supplier leave exactly one preferred row", async () => {
        const item = await seedFg("RACE");
        const a = await seedSupplier(false);
        const b = await seedSupplier(false);

        const results = await Promise.all([
            putRows(item.slug, [row(a.slug, { is_preferred: true }), row(b.slug)], writerFull),
            putRows(item.slug, [row(a.slug), row(b.slug, { is_preferred: true })], writerFull),
        ]);

        expect(results.map((res) => res.status)).toEqual([200, 200]);
        const links = await storedLinks(item.id);
        expect(links).toHaveLength(2);
        expect(links.filter((l) => l.is_preferred)).toHaveLength(1);
    });
});
