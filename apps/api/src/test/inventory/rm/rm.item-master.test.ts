import { describe, test, expect, beforeAll, afterEach, afterAll } from "bun:test";
import { ITEM_ERROR_CODE } from "@erp/shared/inventory/item/item.schema";
import { ResponseRMSchema } from "@erp/shared/inventory/rm/rm.schema";
import type { PermissionKey } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { lockItems } from "../../../lib/item-lock.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import * as rmService from "../../../modules/application/inventory/rm/rm.service.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { deleteItemLeftovers, deleteItems, itemActor, seedItem } from "../fg/fg-item.fixture.js";

// Plan T4: the RM menu on the item master (IM1, IM1a, IM3, IM5, IM18, IM19, IM21, N7).

const PREFIX = "RT4-";
const ALL_PERMS = getAllPermissions().map((p) => p.key);
const RM_ONLY_KEYS: PermissionKey[] = ["inventory:rm:read", "inventory:rm:write", "inventory:rm:delete", "supplier:read", "supplier:fragrance:read"];
const BOTH_KEYS: PermissionKey[] = [...RM_ONLY_KEYS, "inventory:fg:read", "inventory:fg:write", "inventory:fg:delete"];

let superToken: string;
let rmOnlyToken: string;
let bothToken: string;
let readOnlyToken: string;
let noFragranceToken: string;

const token = (perms: readonly string[], isSystem = false) => encryptAccess({
    sub: isSystem ? TEST_SUPERADMIN_ID : TEST_STAFF_ID,
    role: isSystem ? "superadmin" : "staff",
    perms: [...perms],
    is_system: isSystem,
    email: isSystem ? "superadmin@test.local" : "staff@test.local",
});

async function cleanup() {
    await prisma.itemLegacyRef.deleteMany({ where: { source_slug: { startsWith: "rt4-" } } });
    await deleteItems({ sku: { startsWith: PREFIX } });
    await deleteItemLeftovers(PREFIX);
    await prisma.supplier.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
}

beforeAll(async () => {
    superToken = await token(ALL_PERMS, true);
    rmOnlyToken = await token(RM_ONLY_KEYS);
    bothToken = await token(BOTH_KEYS);
    readOnlyToken = await token(["inventory:rm:read"]);
    noFragranceToken = await token(["inventory:rm:read", "inventory:rm:write", "inventory:fg:write", "supplier:read"]);
    await cleanup();
    // The export reads the latest exchange rate (503 without one).
    await prisma.exchangeRateHistory.deleteMany({ where: { usd_sell: 15_998 } });
    await prisma.exchangeRateHistory.create({ data: { usd_sell: 15_998, cny_sell: 2_200, eur_sell: 17_500, jpy_sell: 108, fetched_at: new Date() } });
});

afterEach(cleanup);
afterAll(async () => {
    await prisma.exchangeRateHistory.deleteMany({ where: { usd_sell: 15_998 } });
});

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({ ...auth(t), "content-type": "application/json" });
type ErrorBody = { code: string; message: string };

const createRM = async (sku: string, name: string, t = superToken) => app.request("/api/app/inventory/rm", {
    method: "POST", headers: json(t), body: JSON.stringify({ sku, name, unit: "PCS", raw_mat_category: `${PREFIX}Cat` }),
});

const linkFragranceSupplier = async (itemId: string) => {
    const supplier = await prisma.supplier.create({ data: { slug: `rt4-ffo-${itemId.slice(0, 8)}`, code: `${PREFIX}${itemId.slice(0, 8)}`, name: `${PREFIX}FFO`, is_fragrance: true } });
    await prisma.supplierMaterial.create({ data: { supplier_id: supplier.id, raw_material_id: itemId, currency: "IDR", unit_price: 1 } });
};

describe("RM create and read on items (IM1, IM2)", () => {
    test("POST creates an item with the RM role, a registry row, and status ACTIVE", async () => {
        const res = await createRM(`${PREFIX}NEW`, `${PREFIX}New Material`);

        expect(res.status).toBe(201);
        const body = ResponseRMSchema.parse(((await res.json()) as { data: unknown }).data);
        expect(body).toMatchObject({ sku: `${PREFIX}NEW`, status: "ACTIVE", roles: ["RM"], raw_mat_category: { name: `${PREFIX}Cat` } });
        const item = await prisma.item.findUniqueOrThrow({ where: { sku: `${PREFIX}NEW` }, include: { rm_detail: true, fg_detail: true } });
        expect(item.rm_detail?.removed_at).toBeNull();
        expect(item.fg_detail).toBeNull();
        expect(await prisma.itemSkuRegistry.count({ where: { sku: `${PREFIX}NEW` } })).toBe(1);
    });

    test("the list shows a dual-role item once with roles FG and RM, and hides an FG-only item", async () => {
        await seedItem({ sku: `${PREFIX}DUAL`, slug: "rt4-dual", roles: ["FG", "RM"] });
        await seedItem({ sku: `${PREFIX}FGONLY`, slug: "rt4-fg-only", roles: ["FG"] });

        const res = await app.request(`/api/app/inventory/rm?search=${PREFIX}`, { headers: auth(superToken) });

        expect(res.status).toBe(200);
        const items = ((await res.json()) as { data: { items: Array<{ slug: string; roles: string[] }> } }).data.items;
        expect(items.map((item) => [item.slug, item.roles])).toEqual([["rt4-dual", ["FG", "RM"]]]);
    });

    test("an item whose RM role was removed is absent from the list and its detail answers 404 ITEM_NOT_FOUND", async () => {
        const item = await seedItem({ sku: `${PREFIX}GONE`, slug: "rt4-gone", roles: ["FG", "RM"] });
        await prisma.rawMaterialDetail.update({ where: { item_id: item.id }, data: { removed_at: new Date() } });

        const detail = await app.request("/api/app/inventory/rm/rt4-gone", { headers: auth(superToken) });

        expect(detail.status).toBe(404);
        expect(((await detail.json()) as ErrorBody).code).toBe(ITEM_ERROR_CODE.ITEM_NOT_FOUND);
    });
});

describe("RM slug resolution (IM18, IM21)", () => {
    test("the legacy RM slug of a merged pair resolves to the FG id", async () => {
        const item = await seedItem({ sku: `${PREFIX}PAIR`, slug: "rt4-pair-fg", roles: ["FG", "RM"] });
        await prisma.itemLegacyRef.create({ data: { source_id: crypto.randomUUID(), source: "RM", source_slug: "rt4-pair-rm-old", source_code: `${PREFIX}PAIR-RM`, item_id: item.id } });

        const res = await app.request("/api/app/inventory/rm/rt4-pair-rm-old", { headers: auth(superToken) });

        expect(res.status).toBe(200);
        expect(((await res.json()) as { data: { slug: string; sku: string } }).data).toMatchObject({ slug: "rt4-pair-fg", sku: `${PREFIX}PAIR` });
    });

    test("an FG legacy slug does not resolve in the RM menu", async () => {
        const item = await seedItem({ sku: `${PREFIX}FGLEG`, slug: "rt4-fg-leg", roles: ["FG", "RM"] });
        await prisma.itemLegacyRef.create({ data: { source_id: crypto.randomUUID(), source: "FG", source_slug: "rt4-fg-old", source_code: `${PREFIX}FGLEG-OLD`, item_id: item.id } });

        const res = await app.request("/api/app/inventory/rm/rt4-fg-old", { headers: auth(superToken) });

        expect(res.status).toBe(404);
    });

    test("the canonical slug wins over a legacy slug of another item", async () => {
        await seedItem({ sku: `${PREFIX}CANON`, slug: "rt4-shared", roles: ["RM"] });
        const other = await seedItem({ sku: `${PREFIX}OTHER`, slug: "rt4-other", roles: ["RM"] });
        await prisma.itemLegacyRef.create({ data: { source_id: crypto.randomUUID(), source: "RM", source_slug: "rt4-shared", source_code: `${PREFIX}OTHER-OLD`, item_id: other.id } });

        const res = await app.request("/api/app/inventory/rm/rt4-shared", { headers: auth(superToken) });

        expect(res.status).toBe(200);
        expect(((await res.json()) as { data: { sku: string } }).data.sku).toBe(`${PREFIX}CANON`);
    });

    test("create never takes a slug equal to a legacy slug of another item, and edit keeps the slug", async () => {
        const other = await seedItem({ sku: `${PREFIX}HOLDER`, slug: "rt4-holder", roles: ["RM"] });
        await prisma.itemLegacyRef.create({ data: { source_id: crypto.randomUUID(), source: "RM", source_slug: "rt4-taken-name", source_code: `${PREFIX}HOLDER-OLD`, item_id: other.id } });

        const res = await createRM(`${PREFIX}TAKEN`, "RT4 Taken Name");

        expect(res.status).toBe(201);
        const created = ((await res.json()) as { data: { slug: string } }).data;
        expect(created.slug).not.toBe("rt4-taken-name");
        const edit = await app.request(`/api/app/inventory/rm/${created.slug}`, { method: "PUT", headers: json(superToken), body: JSON.stringify({ name: "RT4 Taken Name Again" }) });
        expect(edit.status).toBe(200);
        expect(((await edit.json()) as { data: { slug: string } }).data.slug).toBe(created.slug);
        const legacy = await app.request("/api/app/inventory/rm/rt4-taken-name", { headers: auth(superToken) });
        expect(((await legacy.json()) as { data: { sku: string } }).data.sku).toBe(`${PREFIX}HOLDER`);
    });
});

describe("RM SKU rules (IM1, IM1a)", () => {
    test("an RM item that never had the FG role edits its SKU; both SKUs stay in the registry", async () => {
        await seedItem({ sku: `${PREFIX}SKU-A`, slug: "rt4-sku-a", roles: ["RM"] });

        const res = await app.request("/api/app/inventory/rm/rt4-sku-a", { method: "PUT", headers: json(rmOnlyToken), body: JSON.stringify({ sku: `${PREFIX}SKU-B` }) });

        expect(res.status).toBe(200);
        expect(((await res.json()) as { data: { sku: string } }).data.sku).toBe(`${PREFIX}SKU-B`);
        expect(await prisma.itemSkuRegistry.count({ where: { sku: { in: [`${PREFIX}SKU-A`, `${PREFIX}SKU-B`] } } })).toBe(2);
    });

    test("SKU edit after an FG role row (removed) answers 422 ITEM_SKU_LOCKED and nothing changes", async () => {
        const item = await seedItem({ sku: `${PREFIX}LOCK`, slug: "rt4-lock", roles: ["FG", "RM"] });
        await prisma.finishGoodDetail.update({ where: { item_id: item.id }, data: { removed_at: new Date() } });

        const res = await app.request("/api/app/inventory/rm/rt4-lock", { method: "PUT", headers: json(superToken), body: JSON.stringify({ sku: `${PREFIX}LOCK-NEW` }) });

        expect(res.status).toBe(422);
        expect(((await res.json()) as ErrorBody).code).toBe(ITEM_ERROR_CODE.ITEM_SKU_LOCKED);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: item.id } })).sku).toBe(`${PREFIX}LOCK`);
    });

    test("create with the SKU of an item in Trash answers 409 ITEM_SKU_TAKEN", async () => {
        await seedItem({ sku: `${PREFIX}TRASHED`, slug: "rt4-trashed", roles: ["RM"], deleted_at: new Date() });

        const res = await createRM(`${PREFIX}TRASHED`, `${PREFIX}Again`);

        expect(res.status).toBe(409);
        expect(((await res.json()) as ErrorBody).code).toBe(ITEM_ERROR_CODE.ITEM_SKU_TAKEN);
    });

    test("after clean Trash the SKU stays in the registry: create and SKU edit answer 409 ITEM_SKU_TAKEN", async () => {
        const created = ((await (await createRM(`${PREFIX}CLEANED`, `${PREFIX}Cleaned`)).json()) as { data: { slug: string } }).data;
        expect((await app.request(`/api/app/inventory/rm/${created.slug}`, { method: "DELETE", headers: auth(superToken) })).status).toBe(200);
        expect((await app.request("/api/app/inventory/rm/clean", { method: "DELETE", headers: auth(superToken) })).status).toBe(200);
        expect(await prisma.item.count({ where: { sku: `${PREFIX}CLEANED` } })).toBe(0);
        await seedItem({ sku: `${PREFIX}EDITOR`, slug: "rt4-editor", roles: ["RM"] });

        const again = await createRM(`${PREFIX}CLEANED`, `${PREFIX}Cleaned Again`);
        const edit = await app.request("/api/app/inventory/rm/rt4-editor", { method: "PUT", headers: json(superToken), body: JSON.stringify({ sku: `${PREFIX}CLEANED` }) });

        expect(again.status).toBe(409);
        expect(((await again.json()) as ErrorBody).code).toBe(ITEM_ERROR_CODE.ITEM_SKU_TAKEN);
        expect(edit.status).toBe(409);
        expect(((await edit.json()) as ErrorBody).code).toBe(ITEM_ERROR_CODE.ITEM_SKU_TAKEN);
    });
});

describe("PATCH /api/app/inventory/rm/status/:slug (IM3, IM5)", () => {
    const patchStatus = (slug: string, t: string, status = "DISCONTINUE") => app.request(`/api/app/inventory/rm/status/${slug}`, {
        method: "PATCH", headers: json(t), body: JSON.stringify({ status }),
    });

    test("401 without a token and 403 without inventory:rm:write", async () => {
        await seedItem({ sku: `${PREFIX}ST-AUTH`, slug: "rt4-st-auth", roles: ["RM"] });

        expect((await app.request("/api/app/inventory/rm/status/rt4-st-auth", { method: "PATCH", body: JSON.stringify({ status: "ACTIVE" }) })).status).toBe(401);
        expect((await patchStatus("rt4-st-auth", readOnlyToken)).status).toBe(403);
    });

    test("an RM-only item changes status with inventory:rm:write; the response passes the contract", async () => {
        await seedItem({ sku: `${PREFIX}ST-RM`, slug: "rt4-st-rm", roles: ["RM"] });

        const res = await patchStatus("rt4-st-rm", rmOnlyToken);

        expect(res.status).toBe(200);
        expect(ResponseRMSchema.parse(((await res.json()) as { data: unknown }).data).status).toBe("DISCONTINUE");
        expect((await prisma.item.findUniqueOrThrow({ where: { slug: "rt4-st-rm" } })).status).toBe("DISCONTINUE");
    });

    test("AB7: an RM editor without inventory:fg:write sets DISCONTINUE on a dual-role item: 403 ITEM_ROLE_FORBIDDEN", async () => {
        await seedItem({ sku: `${PREFIX}ST-DUAL`, slug: "rt4-st-dual", roles: ["FG", "RM"] });

        const denied = await patchStatus("rt4-st-dual", rmOnlyToken);
        const allowed = await patchStatus("rt4-st-dual", bothToken);

        expect(denied.status).toBe(403);
        expect(((await denied.json()) as ErrorBody).code).toBe(ITEM_ERROR_CODE.ITEM_ROLE_FORBIDDEN);
        expect(allowed.status).toBe(200);
    });

    test("422 for a removed status value, 404 ITEM_NOT_FOUND for an item in Trash", async () => {
        await seedItem({ sku: `${PREFIX}ST-BAD`, slug: "rt4-st-bad", roles: ["RM"] });
        await seedItem({ sku: `${PREFIX}ST-TRASH`, slug: "rt4-st-trash", roles: ["RM"], deleted_at: new Date() });

        const removedValue = await patchStatus("rt4-st-bad", superToken, "FAVOURITE");
        const trashed = await patchStatus("rt4-st-trash", superToken);

        expect(removedValue.status).toBe(422);
        expect(trashed.status).toBe(404);
        expect(((await trashed.json()) as ErrorBody).code).toBe(ITEM_ERROR_CODE.ITEM_NOT_FOUND);
    });

    test("IM19: a status change of a fragrance-linked item without fragrance access answers 403", async () => {
        const item = await seedItem({ sku: `${PREFIX}ST-FFO`, slug: "rt4-st-ffo", roles: ["RM"] });
        await linkFragranceSupplier(item.id);

        const res = await patchStatus("rt4-st-ffo", noFragranceToken);

        expect(res.status).toBe(403);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: item.id } })).status).toBe("ACTIVE");
    });

    test("IM4 race: the status write waits on the item lock and sees the FG role added meanwhile (403)", async () => {
        const item = await seedItem({ sku: `${PREFIX}ST-RACE`, slug: "rt4-st-race", roles: ["RM"] });
        const actor = itemActor("staff@test.local", ["inventory:rm:write"]);
        let pending: Promise<unknown> | undefined;

        await prisma.$transaction(async (tx) => {
            await lockItems(tx, [item.id]);
            await tx.finishGoodDetail.create({ data: { item_id: item.id } });
            pending = rmService.changeStatus("rt4-st-race", "DISCONTINUE", actor).catch((err: unknown) => err);
            for (let attempt = 0; attempt < 150; attempt += 1) {
                const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
                    SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
                    WHERE wait_event_type = 'Lock' AND query ILIKE '%FROM items WHERE id IN%FOR UPDATE%'`;
                if ((row?.waiting ?? 0) > 0) break;
                await Bun.sleep(20);
            }
        }, { timeout: 10_000 });

        expect(await pending).toMatchObject({ statusCode: 403, code: ITEM_ERROR_CODE.ITEM_ROLE_FORBIDDEN });
        expect((await prisma.item.findUniqueOrThrow({ where: { id: item.id } })).status).toBe("ACTIVE");
    });
});

describe("RM writers on a dual-role item (IM5, IM19)", () => {
    test("a shared field edit of a dual-role item needs inventory:fg:write too; an RM field edit does not", async () => {
        await seedItem({ sku: `${PREFIX}ED-DUAL`, slug: "rt4-ed-dual", roles: ["FG", "RM"] });

        const shared = await app.request("/api/app/inventory/rm/rt4-ed-dual", { method: "PUT", headers: json(rmOnlyToken), body: JSON.stringify({ name: `${PREFIX}Renamed` }) });
        const roleField = await app.request("/api/app/inventory/rm/rt4-ed-dual", { method: "PUT", headers: json(rmOnlyToken), body: JSON.stringify({ min_stock: 5 }) });

        expect(shared.status).toBe(403);
        expect(((await shared.json()) as ErrorBody).code).toBe(ITEM_ERROR_CODE.ITEM_ROLE_FORBIDDEN);
        expect(roleField.status).toBe(200);
        expect(((await roleField.json()) as { data: { min_stock: number } }).data.min_stock).toBe(5);
    });

    test("AB10: an RM deleter cannot Trash or restore a dual-role item without inventory:fg:delete", async () => {
        await seedItem({ sku: `${PREFIX}DEL-DUAL`, slug: "rt4-del-dual", roles: ["FG", "RM"] });
        await seedItem({ sku: `${PREFIX}RES-DUAL`, slug: "rt4-res-dual", roles: ["FG", "RM"], deleted_at: new Date() });

        const trash = await app.request("/api/app/inventory/rm/rt4-del-dual", { method: "DELETE", headers: auth(rmOnlyToken) });
        const restore = await app.request("/api/app/inventory/rm/restore/rt4-res-dual", { method: "PATCH", headers: auth(rmOnlyToken) });
        const restoreBoth = await app.request("/api/app/inventory/rm/restore/rt4-res-dual", { method: "PATCH", headers: auth(bothToken) });

        expect(trash.status).toBe(403);
        expect(restore.status).toBe(403);
        expect(restoreBoth.status).toBe(200);
        expect((await prisma.item.findUniqueOrThrow({ where: { slug: "rt4-del-dual" } })).deleted_at).toBeNull();
    });

    test("a second Trash of the same item answers 404 ITEM_NOT_FOUND", async () => {
        await seedItem({ sku: `${PREFIX}DEL-TWICE`, slug: "rt4-del-twice", roles: ["RM"] });

        expect((await app.request("/api/app/inventory/rm/rt4-del-twice", { method: "DELETE", headers: auth(rmOnlyToken) })).status).toBe(200);
        const again = await app.request("/api/app/inventory/rm/rt4-del-twice", { method: "DELETE", headers: auth(rmOnlyToken) });

        expect(again.status).toBe(404);
        expect(((await again.json()) as ErrorBody).code).toBe(ITEM_ERROR_CODE.ITEM_NOT_FOUND);
    });

    test("clean Trash skips a dual-role item without inventory:fg:delete and writes a tombstone for an ex-FG item it removes", async () => {
        await seedItem({ sku: `${PREFIX}CL-DUAL`, slug: "rt4-cl-dual", roles: ["FG", "RM"], deleted_at: new Date() });
        const exFg = await seedItem({ sku: `${PREFIX}CL-EXFG`, slug: "rt4-cl-exfg", roles: ["FG", "RM"], deleted_at: new Date() });
        await prisma.finishGoodDetail.update({ where: { item_id: exFg.id }, data: { removed_at: new Date() } });

        const res = await app.request("/api/app/inventory/rm/clean", { method: "DELETE", headers: auth(rmOnlyToken) });

        expect(res.status).toBe(200);
        expect(((await res.json()) as { data: { deleted: number; skipped_count: number } }).data).toMatchObject({ deleted: 1, skipped_count: 1 });
        expect(await prisma.item.count({ where: { slug: "rt4-cl-dual" } })).toBe(1);
        expect(await prisma.item.count({ where: { id: exFg.id } })).toBe(0);
        expect(await prisma.itemCatalogTombstone.count({ where: { fg_id: exFg.id } })).toBe(1);
        expect(await prisma.itemSkuRegistry.count({ where: { sku: `${PREFIX}CL-EXFG` } })).toBe(1);
    });

    test("IM19: bulk is_others on a fragrance-linked item without fragrance access answers 403", async () => {
        const item = await seedItem({ sku: `${PREFIX}BULK-FFO`, slug: "rt4-bulk-ffo", roles: ["RM"] });
        await linkFragranceSupplier(item.id);

        const res = await app.request("/api/app/inventory/rm/forecast-eligibility", { method: "PATCH", headers: json(noFragranceToken), body: JSON.stringify({ slugs: ["rt4-bulk-ffo"], is_others: true }) });

        expect(res.status).toBe(403);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: item.id } })).is_others).toBe(false);
    });
});

describe("RM export and report on items (IM1b, IM19)", () => {
    test("CSV export and print report use the header SKU and the item status", async () => {
        await seedItem({ sku: `${PREFIX}EXP`, slug: "rt4-exp", roles: ["RM"], status: "DISCONTINUE" });

        const csv = await app.request(`/api/app/inventory/rm/export?search=${PREFIX}EXP`, { headers: auth(superToken) });
        const report = await app.request("/api/app/inventory/rm/report/print", { method: "POST", headers: json(superToken), body: JSON.stringify({ scope: "SELECTED", selected_ids: ["rt4-exp"], columns: ["sku", "name", "status"] }) });

        expect(csv.status).toBe(200);
        const text = (await csv.text()).replace(/^﻿/u, "");
        expect(text.split(/\r?\n/u)[0]).toContain("SKU");
        expect(text).toContain(`${PREFIX}EXP`);
        expect(report.status).toBe(200);
        const data = ((await report.json()) as { data: { columns: Array<{ label: string }>; rows: Array<Record<string, unknown>> } }).data;
        expect(data.columns.map((column) => column.label)).toEqual(["SKU", "MATERIAL NAME", "STATUS"]);
        expect(data.rows).toEqual([{ sku: `${PREFIX}EXP`, name: "rt4-exp", status: "DISCONTINUE" }]);
    });
});
