import { describe, test, expect, beforeAll, afterEach } from "bun:test";
import { ResponseGeneralItemSuppliersSchema } from "@erp/shared/purchase/general-item/general-item.schema";
import type { PermissionKey } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { GI_PREFIX, cleanupGeneralFixtures, linkSupplier, seedGeneral, seedSupplier } from "./general-item.fixture.js";

/*
 * Plan T26, AC24 and IM26 on a general item: supplier prices through GET and PUT /purchase/general-items/:slug/suppliers.
 * The IM19 supplier and price read filters, the fragrance write guard after the item lock, and the single preferred row.
 */

const BASE = "/api/app/purchase/general-items";

const token = (perms: readonly PermissionKey[]) => encryptAccess({
    sub: TEST_STAFF_ID, role: "staff", perms: [...perms], is_system: false, email: "staff@test.local",
});

let readerNoSupplier: string;
let readerGeneral: string;
let readerBoth: string;
let writerNoFragrance: string;
let writerFull: string;
let writerNoSupplierRead: string;

beforeAll(async () => {
    readerNoSupplier = await token(["inventory:item:read"]);
    readerGeneral = await token(["inventory:item:read", "supplier:read"]);
    readerBoth = await token(["inventory:item:read", "supplier:read", "supplier:fragrance:read"]);
    writerNoFragrance = await token(["inventory:item:read", "inventory:item:write", "supplier:read"]);
    writerFull = await token(["inventory:item:read", "inventory:item:write", "supplier:read", "supplier:fragrance:read"]);
    writerNoSupplierRead = await token(["inventory:item:read", "inventory:item:write"]);
    await cleanupGeneralFixtures();
});

afterEach(async () => {
    await cleanupGeneralFixtures();
});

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
const storedLinks = (itemId: string) => prisma.supplierMaterial.findMany({ where: { raw_material_id: itemId }, include: { supplier: true }, orderBy: { supplier_id: "asc" } });

describe("GET /purchase/general-items/:slug/suppliers (IM19 read filters)", () => {
    test("AC24: a reader without supplier access gets no rows; supplier:read adds general suppliers; fragrance access adds fragrance ones", async () => {
        const item = await seedGeneral("READ");
        const general = await seedSupplier(false);
        const fragrance = await seedSupplier(true);
        await linkSupplier(item.id, general.id, true);
        await linkSupplier(item.id, fragrance.id);

        const none = ResponseGeneralItemSuppliersSchema.parse(await dataOf(await getRows(item.slug, readerNoSupplier)));
        const generalOnly = ResponseGeneralItemSuppliersSchema.parse(await dataOf(await getRows(item.slug, readerGeneral)));
        const both = ResponseGeneralItemSuppliersSchema.parse(await dataOf(await getRows(item.slug, readerBoth)));

        expect(none.slug).toBe(item.slug);
        expect(none.suppliers).toHaveLength(0);
        expect(generalOnly.suppliers.map((s) => s.supplier_slug)).toEqual([general.slug]);
        expect(both.suppliers.map((s) => s.supplier_slug).sort()).toEqual([fragrance.slug, general.slug].sort());
        expect(both.suppliers.find((s) => s.supplier_slug === general.slug)?.is_preferred).toBe(true);
    });

    test("404 for an unknown slug", async () => {
        const res = await getRows("gi26-nope", readerBoth);

        expect(res.status).toBe(404);
        expect((await errorOf(res)).code).toBe("ITEM_NOT_FOUND");
    });
});

describe("PUT /purchase/general-items/:slug/suppliers", () => {
    test("replaces the rows, keeps one preferred row, and logs", async () => {
        const item = await seedGeneral("PUT");
        const a = await seedSupplier(false);
        const b = await seedSupplier(false);
        await linkSupplier(item.id, a.id, true);

        const res = await putRows(item.slug, [row(b.slug, { is_preferred: true, min_buy: 5, lead_time: 3 })], writerFull);

        expect(res.status).toBe(200);
        const body = ResponseGeneralItemSuppliersSchema.parse(await dataOf(res));
        expect(body.suppliers).toHaveLength(1);
        expect(body.suppliers[0]).toMatchObject({ supplier_slug: b.slug, unit_price: 100, currency: "IDR", min_buy: 5, lead_time: 3, is_preferred: true });
        const links = await storedLinks(item.id);
        expect(links.map((link) => link.supplier_id)).toEqual([b.id]);
        const log = await prisma.loggingActivity.findFirst({ where: { description: { contains: `${GI_PREFIX}PUT` } } });
        expect(log?.description).toContain("suppliers");
    });

    test("an empty list removes every link", async () => {
        const item = await seedGeneral("EMPTY");
        await linkSupplier(item.id, (await seedSupplier()).id);

        const res = await putRows(item.slug, [], writerFull);

        expect(res.status).toBe(200);
        expect(await storedLinks(item.id)).toHaveLength(0);
    });

    test("422 for two preferred rows, more than 5 suppliers, and an inline supplier object; nothing changes", async () => {
        const item = await seedGeneral("LIMIT");
        const slugs = await Promise.all(Array.from({ length: 6 }, async () => (await seedSupplier()).slug));
        await linkSupplier(item.id, (await seedSupplier()).id);

        const twoPreferred = await putRows(item.slug, [row(slugs[0]!, { is_preferred: true }), row(slugs[1]!, { is_preferred: true })], writerFull);
        const tooMany = await putRows(item.slug, slugs.map((slug) => row(slug)), writerFull);
        const inline = await putRows(item.slug, [{ supplier: { name: `${GI_PREFIX}Inline`, country: "ID" }, unit_price: 1, currency: "IDR" }], writerFull);

        for (const res of [twoPreferred, tooMany, inline]) {
            expect(res.status).toBe(422);
            expect((await errorOf(res)).code).toBe("VALIDATION_ERROR");
        }
        expect(await storedLinks(item.id)).toHaveLength(1);
        expect(await prisma.supplier.count({ where: { name: { startsWith: `${GI_PREFIX}Inline` } } })).toBe(0);
    });

    test("404 for an unknown supplier slug; 400 for a deleted supplier", async () => {
        const item = await seedGeneral("SUP");
        const gone = await seedSupplier();
        await prisma.supplier.update({ where: { id: gone.id }, data: { deleted_at: new Date() } });

        const unknown = await putRows(item.slug, [row("gi26-no-such-supplier")], writerFull);
        const deleted = await putRows(item.slug, [row(gone.slug)], writerFull);

        expect(unknown.status).toBe(404);
        expect(deleted.status).toBe(400);
        expect(await storedLinks(item.id)).toHaveLength(0);
    });

    test("AC24: an editor without fragrance access gets 403 when the body links a fragrance supplier", async () => {
        const item = await seedGeneral("FRAG");
        const fragrance = await seedSupplier(true);

        const res = await putRows(item.slug, [row(fragrance.slug)], writerNoFragrance);

        expect(res.status).toBe(403);
        expect(await storedLinks(item.id)).toHaveLength(0);
    });

    test("AC24: an editor without fragrance access gets 403 when a fragrance link is stored; the link stays", async () => {
        const item = await seedGeneral("FRAG2");
        const fragrance = await seedSupplier(true);
        const general = await seedSupplier(false);
        await linkSupplier(item.id, fragrance.id);

        const res = await putRows(item.slug, [row(general.slug)], writerNoFragrance);

        expect(res.status).toBe(403);
        expect((await storedLinks(item.id)).map((link) => link.supplier_id)).toEqual([fragrance.id]);
    });

    test("a writer without supplier:read cannot link a general supplier, and cannot replace links it cannot see", async () => {
        const item = await seedGeneral("NOREAD");
        const general = await seedSupplier(false);

        const link = await putRows(item.slug, [row(general.slug)], writerNoSupplierRead);
        await linkSupplier(item.id, general.id);
        const wipe = await putRows(item.slug, [], writerNoSupplierRead);

        expect(link.status).toBe(403);
        expect(wipe.status).toBe(403);
        expect(await storedLinks(item.id)).toHaveLength(1);
    });

    test("AC24: two parallel saves that each prefer another supplier leave exactly one preferred row", async () => {
        const item = await seedGeneral("RACE");
        const a = await seedSupplier(false);
        const b = await seedSupplier(false);

        const results = await Promise.all([
            putRows(item.slug, [row(a.slug, { is_preferred: true }), row(b.slug)], writerFull),
            putRows(item.slug, [row(a.slug), row(b.slug, { is_preferred: true })], writerFull),
        ]);

        expect(results.map((res) => res.status)).toEqual([200, 200]);
        const links = await storedLinks(item.id);
        expect(links).toHaveLength(2);
        expect(links.filter((link) => link.is_preferred)).toHaveLength(1);
    });

    test("a trashed general item answers 404", async () => {
        const item = await seedGeneral("TRASHED", { deleted_at: new Date() });

        const res = await putRows(item.slug, [], writerFull);

        expect(res.status).toBe(404);
    });
});
