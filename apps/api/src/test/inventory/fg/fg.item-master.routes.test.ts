import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import { ResponseFGSchema } from "@erp/shared/inventory/fg/fg.schema";
import { ITEM_ERROR_CODE } from "@erp/shared/inventory/item/item.schema";
import type { PermissionKey } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { env } from "../../../config/env.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { deleteItemLeftovers, deleteItems, seedItem } from "./fg-item.fixture.js";

// T3 of docs/plans/2026-11-15-item-master.md: the FG menu on items (IM1a, IM5, IM12, IM18, IM19, IM21,
// AB2, AB7, AB9, AB10, AB11, AB12, AB13, AC14) and 401/403 per endpoint.

const P = "IMT3-";
const ACTOR = "staff@test.local";
const SUPPLIER_SLUG = "imt3-fragrance-supplier";
const GROUP_KEY = "imt3-prodev-group";

const token = (perms: PermissionKey[]) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: ACTOR });
const json = (t: string) => ({ Authorization: `Bearer ${t}`, "content-type": "application/json" });

let fgWrite: string;
let fgBoth: string;
let fgDelete: string;
let fgDeleteBoth: string;
let fgRead: string;
let fragranceBoth: string;

beforeAll(async () => {
    fgWrite = await token(["inventory:fg:read", "inventory:fg:write"]);
    fgBoth = await token(["inventory:fg:read", "inventory:fg:write", "inventory:rm:write", "supplier:fragrance:read"]);
    fgDelete = await token(["inventory:fg:read", "inventory:fg:delete"]);
    fgDeleteBoth = await token(["inventory:fg:read", "inventory:fg:delete", "inventory:rm:delete"]);
    fgRead = await token(["inventory:fg:read"]);
    fragranceBoth = await token(["inventory:fg:read", "inventory:fg:write", "inventory:rm:write"]);
    await cleanup();
});

async function cleanup(): Promise<void> {
    const projections = await prisma.prodevProjection.findMany({ where: { forecast_group: { name_key: { startsWith: GROUP_KEY } } }, select: { id: true } });
    await prisma.prodevProjection.deleteMany({ where: { id: { in: projections.map((row) => row.id) } } });
    await deleteItems({ sku: { startsWith: P } });
    await deleteItemLeftovers(P);
    await prisma.forecastGroup.deleteMany({ where: { name_key: { startsWith: GROUP_KEY } } });
    await prisma.supplier.deleteMany({ where: { slug: SUPPLIER_SLUG } });
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR, description: { contains: "IMT3" } } });
}

afterEach(cleanup);

const errorBody = async (res: Response) => (await res.json()) as { code: string };

async function linkFragranceSupplier(itemId: string): Promise<void> {
    const supplier = await prisma.supplier.create({
        data: { code: "IMT3FRG", name: "IMT3 Fragrance", slug: SUPPLIER_SLUG, is_fragrance: true },
    });
    await prisma.supplierMaterial.create({
        data: { supplier_id: supplier.id, raw_material_id: itemId, unit_price: 1, currency: "IDR" },
    });
}

async function makeOpenProdevMember(itemId: string): Promise<void> {
    const reference = await seedItem({ sku: `${P}REF`, slug: "imt3-ref", roles: ["FG"] });
    const projected = await prisma.forecastGroup.create({ data: { name: `${GROUP_KEY}-a`, name_key: `${GROUP_KEY}-a` } });
    const referenceGroup = await prisma.forecastGroup.create({ data: { name: `${GROUP_KEY}-b`, name_key: `${GROUP_KEY}-b` } });
    const projection = await prisma.prodevProjection.create({
        data: { forecast_group_id: projected.id, reference_group_id: referenceGroup.id, launch_month: 1, launch_year: 2027, horizon: 3, created_by: ACTOR },
    });
    await prisma.prodevProjectionMember.create({ data: { fg_id: itemId, projection_id: projection.id, reference_fg_id: reference.id } });
}

describe("FG slug lookup (IM18, IM21)", () => {
    test("a legacy FG slug resolves to its item", async () => {
        const item = await seedItem({ sku: `${P}LEG`, slug: "imt3-leg", roles: ["FG", "RM"] });
        await prisma.itemLegacyRef.create({ data: { source_id: crypto.randomUUID(), source: "FG", source_slug: "imt3-old-fg", source_code: `${P}LEG`, item_id: item.id } });

        const res = await app.request("/api/app/inventory/fg/imt3-old-fg", { headers: json(fgRead) });

        expect(res.status).toBe(200);
        expect(ResponseFGSchema.parse((await res.json() as { data: unknown }).data).slug).toBe("imt3-leg");
    });

    test("a legacy RM slug does not resolve in the FG menu", async () => {
        const item = await seedItem({ sku: `${P}LEGRM`, slug: "imt3-legrm", roles: ["FG", "RM"] });
        await prisma.itemLegacyRef.create({ data: { source_id: crypto.randomUUID(), source: "RM", source_slug: "imt3-old-rm", source_code: `${P}LEGRM`, item_id: item.id } });

        const res = await app.request("/api/app/inventory/fg/imt3-old-rm", { headers: json(fgRead) });

        expect(res.status).toBe(404);
        expect((await errorBody(res)).code).toBe(ITEM_ERROR_CODE.ITEM_NOT_FOUND);
    });

    test("an RM-only item does not resolve in the FG menu", async () => {
        await seedItem({ sku: `${P}RMONLY`, slug: "imt3-rmonly", roles: ["RM"] });

        const res = await app.request("/api/app/inventory/fg/imt3-rmonly", { headers: json(fgRead) });

        expect(res.status).toBe(404);
    });
});

describe("FG create and the SKU registry (IM1, IM1a, AB2, AC14)", () => {
    const body = (sku: string) => JSON.stringify({ sku, name: `IMT3 ${sku}`, size: 30, unit: "PCS" });
    const create = (sku: string) => app.request("/api/app/inventory/fg", { method: "POST", headers: json(fgWrite), body: body(sku) });

    test("AB2: two parallel creates with one SKU make one item; the other gets 409 ITEM_SKU_TAKEN", async () => {
        const responses = await Promise.all([create(`${P}DUP`), create(`${P}DUP`)]);

        expect(responses.map((res) => res.status).sort()).toEqual([201, 409]);
        const loser = responses.find((res) => res.status === 409)!;
        expect((await errorBody(loser)).code).toBe(ITEM_ERROR_CODE.ITEM_SKU_TAKEN);
        expect(await prisma.item.count({ where: { sku: `${P}DUP` } })).toBe(1);
        expect(await prisma.itemSkuRegistry.count({ where: { sku: `${P}DUP` } })).toBe(1);
    });

    test("201 writes the item, the FG role row, and the registry row", async () => {
        const res = await create(`${P}NEW`);

        expect(res.status).toBe(201);
        const data = ResponseFGSchema.parse((await res.json() as { data: unknown }).data);
        expect(data.sku).toBe(`${P}NEW`);
        expect(data.roles).toEqual(["FG"]);
        const item = await prisma.item.findUniqueOrThrow({ where: { sku: `${P}NEW` }, include: { fg_detail: true } });
        expect(item.fg_detail?.removed_at).toBeNull();
        expect(await prisma.itemSkuRegistry.findUnique({ where: { sku: `${P}NEW` } })).toMatchObject({ item_id: item.id });
    });

    test("AC14: the SKU of an item in Trash answers 409", async () => {
        await seedItem({ sku: `${P}TRASH`, slug: "imt3-trash", deleted_at: new Date() });

        const res = await create(`${P}TRASH`);

        expect(res.status).toBe(409);
        expect((await errorBody(res)).code).toBe(ITEM_ERROR_CODE.ITEM_SKU_TAKEN);
    });

    test("a SKU kept only in the registry (cleaned item) answers 409", async () => {
        await prisma.itemSkuRegistry.create({ data: { sku: `${P}GONE`, item_id: crypto.randomUUID() } });

        const res = await create(`${P}GONE`);

        expect(res.status).toBe(409);
        expect(await prisma.item.count({ where: { sku: `${P}GONE` } })).toBe(0);
    });

    test("IM1a: a SKU change of an FG item answers 422 ITEM_SKU_LOCKED; the same SKU passes", async () => {
        await seedItem({ sku: `${P}LOCK`, slug: "imt3-lock" });

        const changed = await app.request("/api/app/inventory/fg/imt3-lock", { method: "PATCH", headers: json(fgWrite), body: JSON.stringify({ sku: `${P}LOCK2` }) });
        const same = await app.request("/api/app/inventory/fg/imt3-lock", { method: "PATCH", headers: json(fgWrite), body: JSON.stringify({ sku: `${P}LOCK`, name: "IMT3 renamed" }) });

        expect(changed.status).toBe(422);
        expect((await errorBody(changed)).code).toBe(ITEM_ERROR_CODE.ITEM_SKU_LOCKED);
        expect(same.status).toBe(200);
        expect(await prisma.item.findUniqueOrThrow({ where: { slug: "imt3-lock" } })).toMatchObject({ sku: `${P}LOCK`, name: "IMT3 renamed" });
    });
});

describe("Dual-role item through the FG menu (IM5, IM19, AB7, AB10, AB12)", () => {
    test("AB12: an FG reader gets no supplier, price, or RM-only field of a dual-role item", async () => {
        const item = await seedItem({ sku: `${P}AB12`, slug: "imt3-ab12", roles: ["FG", "RM"] });
        await linkFragranceSupplier(item.id);

        const res = await app.request("/api/app/inventory/fg/imt3-ab12", { headers: json(fgRead) });

        expect(res.status).toBe(200);
        const data = (await res.json() as { data: Record<string, unknown> }).data;
        expect(ResponseFGSchema.strict().parse(data).roles).toEqual(["FG", "RM"]);
        for (const field of ["suppliers", "min_stock", "can_edit", "barcode", "raw_mat_category"]) expect(data).not.toHaveProperty(field);
    });

    test("a shared field edit needs inventory:rm:write too; an FG role field does not", async () => {
        await seedItem({ sku: `${P}SHARED`, slug: "imt3-shared", name: "IMT3 shared", roles: ["FG", "RM"] });
        const patch = (t: string, body: object) => app.request("/api/app/inventory/fg/imt3-shared", { method: "PATCH", headers: json(t), body: JSON.stringify(body) });

        const refused = await patch(fgWrite, { name: "IMT3 renamed" });
        const roleField = await patch(fgWrite, { gender: "MEN" });
        const allowed = await patch(fgBoth, { name: "IMT3 renamed" });

        expect(refused.status).toBe(403);
        expect((await errorBody(refused)).code).toBe(ITEM_ERROR_CODE.ITEM_ROLE_FORBIDDEN);
        expect(roleField.status).toBe(200);
        expect(allowed.status).toBe(200);
        expect((await prisma.item.findUniqueOrThrow({ where: { slug: "imt3-shared" } })).name).toBe("IMT3 renamed");
    });

    test("AB7: a status change of a dual-role item without inventory:rm:write answers 403", async () => {
        await seedItem({ sku: `${P}AB7`, slug: "imt3-ab7", roles: ["FG", "RM"] });

        const single = await app.request("/api/app/inventory/fg/status/imt3-ab7?status=DISCONTINUE", { method: "PATCH", headers: json(fgWrite) });
        const bulk = await app.request("/api/app/inventory/fg/bulk/status", { method: "PATCH", headers: json(fgWrite), body: JSON.stringify({ slugs: ["imt3-ab7"], status: "DISCONTINUE" }) });
        const allowed = await app.request("/api/app/inventory/fg/status/imt3-ab7?status=DISCONTINUE", { method: "PATCH", headers: json(fgBoth) });

        expect(single.status).toBe(403);
        expect((await errorBody(single)).code).toBe(ITEM_ERROR_CODE.ITEM_ROLE_FORBIDDEN);
        expect(bulk.status).toBe(403);
        expect(allowed.status).toBe(200);
        expect((await prisma.item.findUniqueOrThrow({ where: { slug: "imt3-ab7" } })).status).toBe("DISCONTINUE");
    });

    test("Trash of a dual-role item needs inventory:rm:delete too", async () => {
        await seedItem({ sku: `${P}DEL`, slug: "imt3-del", roles: ["FG", "RM"] });

        const refused = await app.request("/api/app/inventory/fg/imt3-del", { method: "DELETE", headers: json(fgDelete) });
        expect(refused.status).toBe(403);
        expect((await errorBody(refused)).code).toBe(ITEM_ERROR_CODE.ITEM_ROLE_FORBIDDEN);
        expect((await prisma.item.findUniqueOrThrow({ where: { slug: "imt3-del" } })).deleted_at).toBeNull();

        const allowed = await app.request("/api/app/inventory/fg/imt3-del", { method: "DELETE", headers: json(fgDeleteBoth) });
        expect(allowed.status).toBe(200);
        expect((await allowed.json() as { data: unknown }).data).toEqual({ slug: "imt3-del" });
        expect((await prisma.item.findUniqueOrThrow({ where: { slug: "imt3-del" } })).deleted_at).not.toBeNull();
    });

    test("FG restore needs inventory:fg:delete; AB10: a dual-role restore needs inventory:rm:delete too", async () => {
        await seedItem({ sku: `${P}RES`, slug: "imt3-res", deleted_at: new Date() });
        await seedItem({ sku: `${P}AB10`, slug: "imt3-ab10", roles: ["FG", "RM"], deleted_at: new Date() });
        const restore = (slug: string, t: string) => app.request(`/api/app/inventory/fg/restore/${slug}`, { method: "PATCH", headers: json(t) });

        expect((await restore("imt3-res", fgWrite)).status).toBe(403);
        expect((await restore("imt3-res", fgDelete)).status).toBe(200);
        const ab10 = await restore("imt3-ab10", fgDelete);
        expect(ab10.status).toBe(403);
        expect((await errorBody(ab10)).code).toBe(ITEM_ERROR_CODE.ITEM_ROLE_FORBIDDEN);
        expect((await prisma.item.findUniqueOrThrow({ where: { slug: "imt3-ab10" } })).deleted_at).not.toBeNull();
        expect((await restore("imt3-ab10", fgDeleteBoth)).status).toBe(200);
    });
});

describe("AB9: stale role check (IM4, IM5)", () => {
    test("a status change waits on the item lock and sees the RM role added meanwhile", async () => {
        const item = await seedItem({ sku: `${P}AB9`, slug: "imt3-ab9", roles: ["FG"] });
        const pool = new Pool({ connectionString: env.DATABASE_URL, max: 2 });
        const holder = await pool.connect();
        let pending: Promise<Response> | undefined;
        try {
            await holder.query("BEGIN");
            const { rows: [blocker] } = await holder.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
            await holder.query("SELECT id FROM items WHERE id = $1 FOR UPDATE", [item.id]);
            await holder.query("INSERT INTO raw_material_details (item_id, updated_at) VALUES ($1, now())", [item.id]);
            pending = Promise.resolve(app.request("/api/app/inventory/fg/status/imt3-ab9?status=DISCONTINUE", { method: "PATCH", headers: json(fgWrite) }));
            let blocked = false;
            for (let attempt = 0; attempt < 200 && !blocked; attempt += 1) {
                const { rows: [state] } = await pool.query<{ blocked: boolean }>(
                    "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))) AS blocked",
                    [blocker!.pid],
                );
                blocked = state!.blocked;
                if (!blocked) await Bun.sleep(10);
            }
            expect(blocked).toBe(true);
            await holder.query("COMMIT");

            const res = await pending!;

            expect(res.status).toBe(403);
            expect((await errorBody(res)).code).toBe(ITEM_ERROR_CODE.ITEM_ROLE_FORBIDDEN);
            expect((await prisma.item.findUniqueOrThrow({ where: { id: item.id } })).status).toBe("ACTIVE");
        } finally {
            await holder.query("ROLLBACK").catch(() => undefined);
            await pending?.catch(() => undefined);
            holder.release();
            await pool.end();
        }
    }, 30_000);
});

describe("AB11: Prodev guard (IM12)", () => {
    test("an open Prodev member refuses a status change and Trash with 409", async () => {
        const item = await seedItem({ sku: `${P}AB11`, slug: "imt3-ab11" });
        await makeOpenProdevMember(item.id);

        const status = await app.request("/api/app/inventory/fg/status/imt3-ab11?status=DISCONTINUE", { method: "PATCH", headers: json(fgWrite) });
        const trash = await app.request("/api/app/inventory/fg/imt3-ab11", { method: "DELETE", headers: json(fgDelete) });

        expect(status.status).toBe(409);
        expect((await errorBody(status)).code).toBe("PRODEV_OPEN_MEMBER");
        expect(trash.status).toBe(409);
        expect(await prisma.item.findUniqueOrThrow({ where: { id: item.id } })).toMatchObject({ status: "ACTIVE", deleted_at: null });
    });
});

describe("AB13: fragrance guard through the FG menu (IM19)", () => {
    test("an actor with both write keys but no fragrance access cannot rename, bulk-edit, or change status", async () => {
        const item = await seedItem({ sku: `${P}AB13`, slug: "imt3-ab13", name: "IMT3 fragrance", roles: ["FG", "RM"] });
        await linkFragranceSupplier(item.id);

        const rename = await app.request("/api/app/inventory/fg/imt3-ab13", { method: "PATCH", headers: json(fragranceBoth), body: JSON.stringify({ name: "IMT3 stolen" }) });
        const others = await app.request("/api/app/inventory/fg/forecast-eligibility", { method: "PATCH", headers: json(fragranceBoth), body: JSON.stringify({ slugs: ["imt3-ab13"], is_others: true }) });
        const bulk = await app.request("/api/app/inventory/fg/bulk/status", { method: "PATCH", headers: json(fragranceBoth), body: JSON.stringify({ slugs: ["imt3-ab13"], status: "DISCONTINUE" }) });
        const allowed = await app.request("/api/app/inventory/fg/imt3-ab13", { method: "PATCH", headers: json(fgBoth), body: JSON.stringify({ name: "IMT3 allowed" }) });

        expect([rename.status, others.status, bulk.status]).toEqual([403, 403, 403]);
        expect((await errorBody(rename)).code).toBe("FORBIDDEN");
        expect(allowed.status).toBe(200);
        expect(await prisma.item.findUniqueOrThrow({ where: { id: item.id } })).toMatchObject({ name: "IMT3 allowed", is_others: false, status: "ACTIVE" });
    });
});

describe("FG export, report, and clean on items", () => {
    test("CSV and print use the header SKU and the item SKU", async () => {
        await seedItem({ sku: `${P}CSV`, slug: "imt3-csv", name: "IMT3 csv" });
        const report = (path: string) => app.request(`/api/app/inventory/fg/report/${path}`, {
            method: "POST", headers: json(fgRead), body: JSON.stringify({ scope: "ALL", query: { search: "IMT3 csv" }, columns: ["sku", "name"] }),
        });

        const csv = await report("csv");
        const printed = await report("print");
        const legacy = await app.request("/api/app/inventory/fg/export?search=IMT3%20csv&visibleColumns=sku,name", { headers: json(fgRead) });

        expect(csv.status).toBe(200);
        const csvLines = (await csv.text()).replace(/^﻿/u, "").split("\r\n");
        expect(csvLines[0]).toBe("SKU,NAME");
        expect(csvLines[1]).toBe(`${P}CSV,IMT3 csv`);
        expect(printed.status).toBe(200);
        const printBody = (await printed.json() as { data: { columns: Array<{ key: string; label: string }>; rows: Array<Record<string, unknown>> } }).data;
        expect(printBody.columns[0]).toEqual({ key: "sku", label: "SKU" });
        expect(printBody.rows).toEqual([{ sku: `${P}CSV`, name: "IMT3 csv" }]);
        expect(legacy.status).toBe(200);
        expect((await legacy.text()).replace(/^﻿/u, "").split(/\r?\n/u)[0]).toBe("SKU,NAME");
    });

    test("clean Trash deletes an unreferenced FG item, keeps its SKU in the registry, and writes a tombstone (IM1, IM22)", async () => {
        const item = await seedItem({ sku: `${P}CLEAN`, slug: "imt3-clean", deleted_at: new Date() });
        await prisma.itemLegacyRef.create({ data: { source_id: crypto.randomUUID(), source: "FG", source_slug: "imt3-clean-old", source_code: `${P}CLEAN`, item_id: item.id } });

        const res = await app.request("/api/app/inventory/fg/clean", { method: "DELETE", headers: json(fgDelete) });

        expect(res.status).toBe(200);
        expect(await prisma.item.count({ where: { id: item.id } })).toBe(0);
        expect(await prisma.itemLegacyRef.count({ where: { item_id: item.id } })).toBe(0);
        expect(await prisma.itemSkuRegistry.findUnique({ where: { sku: `${P}CLEAN` } })).toMatchObject({ item_id: item.id });
        const tombstone = await prisma.itemCatalogTombstone.findUniqueOrThrow({ where: { fg_id: item.id } });
        expect(tombstone).toMatchObject({ sku: `${P}CLEAN`, slug: "imt3-clean" });
        expect(tombstone.snapshot).toMatchObject({ code: `${P}CLEAN`, slug: "imt3-clean", status: "ACTIVE" });
    });

    test("clean Trash keeps a dual-role item when the actor lacks inventory:rm:delete", async () => {
        const item = await seedItem({ sku: `${P}CLEAN2`, slug: "imt3-clean2", roles: ["FG", "RM"], deleted_at: new Date() });

        const res = await app.request("/api/app/inventory/fg/clean", { method: "DELETE", headers: json(fgDelete) });

        expect(res.status).toBe(200);
        expect((await res.json() as { data: { skipped_count: number } }).data.skipped_count).toBeGreaterThanOrEqual(1);
        expect(await prisma.item.count({ where: { id: item.id } })).toBe(1);
    });
});

describe("401 and 403 per FG endpoint", () => {
    const endpoints: Array<{ method: string; path: string; body?: object }> = [
        { method: "GET", path: "/api/app/inventory/fg" },
        { method: "GET", path: "/api/app/inventory/fg/imt3-auth" },
        { method: "POST", path: "/api/app/inventory/fg", body: { sku: `${P}AUTH2`, name: "IMT3 auth", size: 1 } },
        { method: "PATCH", path: "/api/app/inventory/fg/imt3-auth", body: { name: "IMT3 x" } },
        { method: "PATCH", path: "/api/app/inventory/fg/status/imt3-auth?status=DISCONTINUE" },
        { method: "PATCH", path: "/api/app/inventory/fg/bulk/status", body: { slugs: ["imt3-auth"], status: "DISCONTINUE" } },
        { method: "PATCH", path: "/api/app/inventory/fg/forecast-eligibility", body: { slugs: ["imt3-auth"], is_others: true } },
        { method: "PATCH", path: "/api/app/inventory/fg/restore/imt3-auth" },
        { method: "DELETE", path: "/api/app/inventory/fg/imt3-auth" },
        { method: "DELETE", path: "/api/app/inventory/fg/clean" },
        { method: "GET", path: "/api/app/inventory/fg/export" },
        { method: "GET", path: "/api/app/inventory/fg/export/print" },
        { method: "POST", path: "/api/app/inventory/fg/report/csv", body: { scope: "ALL", query: {} } },
        { method: "POST", path: "/api/app/inventory/fg/report/print", body: { scope: "ALL", query: {} } },
    ];

    test.each(endpoints)("$method $path answers 401 without a token and 403 without a key", async ({ method, path, body }) => {
        const item = await seedItem({ sku: `${P}AUTH`, slug: "imt3-auth" });
        const noKey = await token([]);
        const send = (headers: Record<string, string>) => app.request(path, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });

        expect((await send({ "content-type": "application/json" })).status).toBe(401);
        expect((await send(json(noKey))).status).toBe(403);
        expect(await prisma.item.findUniqueOrThrow({ where: { id: item.id } })).toMatchObject({ name: item.name, status: "ACTIVE", deleted_at: null, is_others: false });
        expect(await prisma.item.count({ where: { sku: `${P}AUTH2` } })).toBe(0);
    });
});
