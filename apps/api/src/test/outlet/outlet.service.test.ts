import { describe, test, expect, beforeAll, afterAll, afterEach } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../config/prisma.js";
import { BadRequestError, NotFoundError } from "../../lib/errors.js";
import * as outletService from "../../modules/application/outlet/outlet.service.js";
import type { UpdateOutletDTO } from "../../modules/application/outlet/outlet.schema.js";
import * as clientService from "../../modules/application/integration-client/integration-client.service.js";

const ACTOR = "outlet.test@test.local";
// The Warehouse scope of a global holder (SEC-7). The create takes the scope as its third argument.
const ALL = { all: true } as const;
const createOutlet = (data: Parameters<typeof outletService.create>[0], actor: string) =>
    outletService.create(data, actor, ALL);

let fgSlug: string;      // FINISH_GOODS warehouse
let fg2Slug: string;     // second FG warehouse
let rmSlug: string;      // RAW_MATERIAL warehouse
let trashedFgSlug: string; // soft-deleted FG warehouse

async function cleanupOutlets() {
    await prisma.itemStockOutletReturn.deleteMany({ where: { document_number: { startsWith: "OCL-" } } }); // Restrict FK to outlets (S7e)
    await prisma.integrationStockLocation.deleteMany({}); // Restrict FK to outlets (plan 2)
    await prisma.outlet.deleteMany({}); // dedicated test DB; junction cascades
}

// Fixture only: the create path gives one Warehouse (BR23). A second supplier is a junction row, as Detail Gudang writes it.
async function addSupplier(outletSlug: string, warehouseSlug: string, priority: number) {
    const outlet = await prisma.outlet.findUniqueOrThrow({ where: { slug: outletSlug }, select: { id: true } });
    const warehouse = await prisma.warehouse.findUniqueOrThrow({ where: { slug: warehouseSlug }, select: { id: true } });
    await prisma.outletWarehouse.create({ data: { outlet_id: outlet.id, warehouse_id: warehouse.id, priority } });
}

beforeAll(async () => {
    await cleanupOutlets();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "outsvc-wh-" } } });
    const fg = await prisma.warehouse.create({
        data: { slug: "outsvc-wh-fg", name: "OUTSVC WH FG", type: ["FINISH_GOODS"], updated_by: ACTOR },
    });
    const fg2 = await prisma.warehouse.create({
        data: { slug: "outsvc-wh-fg2", name: "OUTSVC WH FG2", type: ["FINISH_GOODS"], updated_by: ACTOR },
    });
    const rm = await prisma.warehouse.create({
        data: { slug: "outsvc-wh-rm", name: "OUTSVC WH RM", type: ["RAW_MATERIAL"], updated_by: ACTOR },
    });
    const trashedFg = await prisma.warehouse.create({
        data: { slug: "outsvc-wh-fg-trashed", name: "OUTSVC WH FG TRASHED", type: ["FINISH_GOODS"], updated_by: ACTOR, deleted_at: new Date() },
    });
    fgSlug = fg.slug; fg2Slug = fg2.slug; rmSlug = rm.slug; trashedFgSlug = trashedFg.slug;
});

afterEach(cleanupOutlets);

afterAll(async () => {
    await cleanupOutlets();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "outsvc-wh-" } } });
});

describe("outletService.create", () => {
    test("creates with generated slug and auto code from word initials; the primary Warehouse at priority 1", async () => {
        const o = await createOutlet(
            { name: "Pakuwon Mall Surabaya", primary_warehouse_slug: fg2Slug },
            ACTOR,
        );
        expect(o.slug).toBe("pakuwon-mall-surabaya");
        expect(o.code).toBe("OUT-PMS");
        expect(o.type).toBe("RETAIL");
        expect(o.updated_by).toBe(ACTOR);
        expect(o.supplies).toEqual([
            { warehouse_slug: fg2Slug, name: "OUTSVC WH FG2", priority: 1 },
        ]);
    });

    test("single-word name → code from first 3 letters", async () => {
        const o = await createOutlet(
            { name: "Tunjungan", primary_warehouse_slug: fgSlug },
            ACTOR,
        );
        expect(o.code).toBe("OUT-TUN");
    });

    test("auto-code collision gets -2 suffix", async () => {
        await createOutlet({ name: "Pakuwon Mall Surabaya", primary_warehouse_slug: fgSlug }, ACTOR);
        const second = await createOutlet(
            { name: "Pakuwon Mall Sidoarjo", primary_warehouse_slug: fgSlug },
            ACTOR,
        );
        expect(second.code).toBe("OUT-PMS-2");
    });

    test("manual code used verbatim; duplicate manual code → BadRequestError", async () => {
        const o = await createOutlet(
            { name: "Outlet Manual", code: "OUT_MANUAL", primary_warehouse_slug: fgSlug },
            ACTOR,
        );
        expect(o.code).toBe("OUT_MANUAL");
        await expect(
            createOutlet(
                { name: "Outlet Manual Dua", code: "OUT_MANUAL", primary_warehouse_slug: fgSlug },
                ACTOR,
            ),
        ).rejects.toThrow("sudah digunakan");
    });

    test("unknown primary slug → 400 with slug list; trashed warehouse rejected", async () => {
        await expect(
            createOutlet({ name: "Outlet X", primary_warehouse_slug: "nope-wh" }, ACTOR),
        ).rejects.toThrow("Gudang pemasok tidak ditemukan atau tidak bisa dipilih: nope-wh");
        await expect(
            createOutlet({ name: "Outlet X", primary_warehouse_slug: trashedFgSlug }, ACTOR),
        ).rejects.toThrow("Gudang pemasok tidak ditemukan atau tidak bisa dipilih");
    });

    test("non-FG warehouse → 400 with slug list", async () => {
        await expect(
            createOutlet({ name: "Outlet X", primary_warehouse_slug: rmSlug }, ACTOR),
        ).rejects.toThrow(`bukan tipe FINISH_GOODS: ${"outsvc-wh-rm"}`);
    });

    test("AC30: primary_warehouse_slug gives the Outlet that Warehouse at priority 1 and no other", async () => {
        const o = await createOutlet(
            { name: "Outlet Primary", primary_warehouse_slug: fgSlug },
            ACTOR,
        );
        expect(o.supplies).toEqual([
            { warehouse_slug: fgSlug, name: "OUTSVC WH FG", priority: 1 },
        ]);
    });

    test("AC30: primary_warehouse_slug naming an RM Warehouse → BadRequestError and no Outlet", async () => {
        await expect(
            createOutlet({ name: "Outlet Primary RM", primary_warehouse_slug: rmSlug }, ACTOR),
        ).rejects.toThrow(BadRequestError);
        expect(await prisma.outlet.count({ where: { name: "Outlet Primary RM" } })).toBe(0);
    });

    test("AC30: primary_warehouse_slug naming a trashed Warehouse → BadRequestError and no Outlet", async () => {
        await expect(
            createOutlet({ name: "Outlet Primary Trash", primary_warehouse_slug: trashedFgSlug }, ACTOR),
        ).rejects.toThrow(BadRequestError);
        expect(await prisma.outlet.count({ where: { name: "Outlet Primary Trash" } })).toBe(0);
    });

    test("AC30: primary_warehouse_slug naming a missing Warehouse → BadRequestError and no Outlet", async () => {
        await expect(
            createOutlet({ name: "Outlet Primary Missing", primary_warehouse_slug: "nope-wh" }, ACTOR),
        ).rejects.toThrow(BadRequestError);
        expect(await prisma.outlet.count({ where: { name: "Outlet Primary Missing" } })).toBe(0);
    });

    test("race: 2 parallel creates with same manual code → 1 success + 1 BadRequestError", async () => {
        const results = await Promise.allSettled([
            createOutlet({ name: "Race One", code: "OUT_RACE", primary_warehouse_slug: fgSlug }, ACTOR),
            createOutlet({ name: "Race Two", code: "OUT_RACE", primary_warehouse_slug: fgSlug }, ACTOR),
        ]);
        const ok  = results.filter((r) => r.status === "fulfilled");
        const err = results.filter((r) => r.status === "rejected");
        expect(ok.length).toBe(1);
        expect(err.length).toBe(1);
        expect((err[0]! as PromiseRejectedResult).reason).toBeInstanceOf(BadRequestError);
    });
});

describe("outletService.detail / update", () => {
    test("detail unknown slug → NotFoundError", async () => {
        await expect(outletService.detail("nope-nope")).rejects.toThrow("Outlet tidak ditemukan");
    });

    test("update name keeps slug (write-once); code updatable; phone null round-trip", async () => {
        const created = await createOutlet(
            { name: "Outlet Orig", phone: "0811", primary_warehouse_slug: fgSlug },
            ACTOR,
        );
        const updated = await outletService.update(
            created.slug,
            { name: "Outlet Renamed", code: "OUT_NEW", phone: null },
            ACTOR,
        );
        expect(updated.slug).toBe(created.slug);
        expect(updated.name).toBe("Outlet Renamed");
        expect(updated.code).toBe("OUT_NEW");
        expect(updated.phone).toBeNull();
    });

    test("AC31: update keeps the outlet_warehouses rows; a supplier list in the update changes no row", async () => {
        const created = await createOutlet(
            { name: "Outlet Supply", primary_warehouse_slug: fgSlug },
            ACTOR,
        );
        await addSupplier(created.slug, fg2Slug, 2);
        const untouched = await outletService.update(created.slug, { name: "Outlet Supply 2" }, ACTOR);
        expect(untouched.supplies.map((s) => s.warehouse_slug)).toEqual([fgSlug, fg2Slug]);

        // AC31 (BR23): an Outlet update never changes outlet_warehouses. A supplier list sent to the service changes no row.
        const withList = await outletService.update(
            created.slug,
            { name: "Outlet Supply 3", supply_warehouse_slugs: [fg2Slug] } as UpdateOutletDTO,
            ACTOR,
        );
        expect(withList.supplies).toEqual([
            { warehouse_slug: fgSlug, name: "OUTSVC WH FG", priority: 1 },
            { warehouse_slug: fg2Slug, name: "OUTSVC WH FG2", priority: 2 },
        ]);
    });

    test("update unknown slug → NotFoundError", async () => {
        await expect(outletService.update("nope-nope", { name: "X Y" }, ACTOR)).rejects.toThrow(NotFoundError);
    });

    test("supplies excludes a warehouse that becomes trashed after the junction was created", async () => {
        const created = await createOutlet(
            { name: "Outlet Supply Trash", primary_warehouse_slug: fgSlug },
            ACTOR,
        );
        await addSupplier(created.slug, fg2Slug, 2);
        // Simulate a warehouse trashed after the junction exists (defense-in-depth —
        // normal softDelete() flow guards against this, but supplies[] must not leak
        // a trashed warehouse regardless of how that DB state arose).
        await prisma.warehouse.update({ where: { slug: fgSlug }, data: { deleted_at: new Date() } });

        const detail = await outletService.detail(created.slug);
        expect(detail.supplies.map((s) => s.warehouse_slug)).toEqual([fg2Slug]);

        await prisma.warehouse.update({ where: { slug: fgSlug }, data: { deleted_at: null } });
    });
});

describe("outletService.list", () => {
    test("filters type + search on name/code, excludes trash by default, trash toggle works", async () => {
        const retail = await createOutlet(
            { name: "List Retail", primary_warehouse_slug: fgSlug },
            ACTOR,
        );
        const online = await createOutlet(
            { name: "List Online", type: "ONLINE", primary_warehouse_slug: fgSlug },
            ACTOR,
        );
        await outletService.softDelete(online.slug, ACTOR);

        const onlyRetail = await outletService.list({ type: "RETAIL", search: "List" });
        expect(onlyRetail.items.every((i) => i.type === "RETAIL")).toBe(true);
        expect(onlyRetail.items.some((i) => i.slug === retail.slug)).toBe(true);

        const byCode = await outletService.list({ search: retail.code });
        expect(byCode.items.some((i) => i.slug === retail.slug)).toBe(true);

        const active = await outletService.list({});
        expect(active.items.some((i) => i.slug === online.slug)).toBe(false);

        const trash = await outletService.list({ trash: true });
        expect(trash.items.some((i) => i.slug === online.slug)).toBe(true);
        expect(trash.query.trash).toBe(true); // echo-back
    });
});

describe("outletService soft-delete / restore / clean", () => {
    test("soft→restore round-trip preserves supplies; double ops → BadRequestError", async () => {
        const o = await createOutlet(
            { name: "Outlet Trash", primary_warehouse_slug: fgSlug },
            ACTOR,
        );
        await addSupplier(o.slug, fg2Slug, 2);
        await outletService.softDelete(o.slug, ACTOR);
        await expect(outletService.softDelete(o.slug, ACTOR)).rejects.toThrow("sudah berada di trash");

        const restored = await outletService.restore(o.slug, ACTOR);
        expect(restored.restored).toBe(true);
        await expect(outletService.restore(o.slug, ACTOR)).rejects.toThrow("tidak di trash");

        const after = await outletService.detail(o.slug);
        expect(after.supplies.length).toBe(2);
    });

    test("clean purges trash + junctions; empty trash → BadRequestError", async () => {
        const o = await createOutlet(
            { name: "Outlet Cleanme", primary_warehouse_slug: fgSlug },
            ACTOR,
        );
        await outletService.softDelete(o.slug, ACTOR);
        const res = await outletService.clean(ACTOR);
        expect(res.deleted).toBeGreaterThanOrEqual(1);
        const junctions = await prisma.outletWarehouse.count({});
        expect(junctions).toBe(0);
        await expect(outletService.clean(ACTOR)).rejects.toThrow("Tidak ada outlet di trash");
    });

    test("S7e (N4, ADR 0027): clean keeps an outlet with an outlet return receipt and deletes an outlet without one", async () => {
        const withReceipt = await createOutlet({ name: "Outlet Ada Retur", primary_warehouse_slug: fgSlug }, ACTOR);
        const withoutReceipt = await createOutlet({ name: "Outlet Tanpa Retur", primary_warehouse_slug: fgSlug }, ACTOR);
        const outlet = await prisma.outlet.findUniqueOrThrow({ where: { slug: withReceipt.slug }, select: { id: true } });
        const warehouse = await prisma.warehouse.findUniqueOrThrow({ where: { slug: fgSlug }, select: { id: true } });
        // A receipt row alone holds the outlet (Restrict FK). The test writes it directly; the receipt service has its own tests.
        await prisma.itemStockOutletReturn.create({
            data: {
                slug: "ocl-receipt-1",
                document_number: "OCL-0001",
                warehouse_id: warehouse.id,
                outlet_id: outlet.id,
                occurred_on: new Date("2026-12-01T00:00:00.000Z"),
                reason: "Uji clean trash",
                posting_group_id: randomUUID(),
                idempotency_scope: "outlet-clean-test",
                idempotency_key: randomUUID(),
                request_hash: "0".repeat(64),
                created_by: ACTOR,
            },
        });
        await outletService.softDelete(withReceipt.slug, ACTOR);
        await outletService.softDelete(withoutReceipt.slug, ACTOR);

        const res = await outletService.clean(ACTOR);

        expect(res.deleted).toBe(1);
        expect(await prisma.outlet.count({ where: { slug: withReceipt.slug } })).toBe(1);
        expect(await prisma.outlet.count({ where: { slug: withoutReceipt.slug } })).toBe(0);
    });
});

describe("outletService — outlets of an integration client (BR6, BR17, AC11, AC13, AC18)", () => {
    let clientId = "";

    async function lockWaiters(): Promise<number> {
        const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
            SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'`;
        return row?.waiting ?? 0;
    }
    async function waitUntil(done: () => Promise<boolean>): Promise<void> {
        for (let attempt = 0; attempt < 250; attempt += 1) {
            if (await done()) return;
            await Bun.sleep(20);
        }
        throw new Error("race setup timed out");
    }
    const outlet = (name: string) => createOutlet({ name, primary_warehouse_slug: fgSlug }, ACTOR);

    beforeAll(async () => {
        await prisma.integrationStockLocation.deleteMany({ where: { client: { code: "it_osd" } } });
        await prisma.integrationClient.deleteMany({ where: { code: "it_osd" } });
        clientId = (await prisma.integrationClient.create({
            data: { code: "it_osd", name: "OSD", scopes: ["integration:stock:write"], created_by: ACTOR },
        })).id;
    });
    afterAll(async () => {
        await prisma.integrationStockLocation.deleteMany({ where: { client_id: clientId } });
        await prisma.integrationClient.deleteMany({ where: { code: "it_osd" } });
    });

    test("moving an outlet of a client to trash answers 409 OUTLET_INTEGRATION_ASSIGNED", async () => {
        const o = await outlet("Outlet Held");
        await prisma.integrationStockLocation.create({ data: { client_id: clientId, outlet_id: (await prisma.outlet.findUniqueOrThrow({ where: { slug: o.slug } })).id, created_by: ACTOR } });

        await expect(outletService.softDelete(o.slug, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "OUTLET_INTEGRATION_ASSIGNED" });

        expect((await prisma.outlet.findUniqueOrThrow({ where: { slug: o.slug } })).deleted_at).toBeNull();
    });

    test("an outlet whose assignment ended can go to trash, and clean keeps it; other trashed outlets go", async () => {
        const kept = await outlet("Outlet Ended");
        const gone = await outlet("Outlet Gone");
        const keptId = (await prisma.outlet.findUniqueOrThrow({ where: { slug: kept.slug } })).id;
        await prisma.integrationStockLocation.create({
            data: { client_id: clientId, outlet_id: keptId, created_by: ACTOR, removed_at: new Date(), removed_by: ACTOR },
        });

        await outletService.softDelete(kept.slug, ACTOR);
        await outletService.softDelete(gone.slug, ACTOR);
        const res = await outletService.clean(ACTOR);

        expect(res.deleted).toBeGreaterThanOrEqual(1);
        expect(await prisma.outlet.count({ where: { slug: gone.slug } })).toBe(0);
        expect(await prisma.outlet.count({ where: { slug: kept.slug } })).toBe(1);
    });

    test("a save that holds the outlet first wins: the trash waits, then answers 409", async () => {
        const o = await outlet("Outlet Race Save");
        const id = (await prisma.outlet.findUniqueOrThrow({ where: { slug: o.slug } })).id;
        let release!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        let held!: () => void;
        const lockTaken = new Promise<void>((resolve) => { held = resolve; });
        const save = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM outlets WHERE id = ${id} FOR UPDATE`;
            await tx.integrationStockLocation.create({ data: { client_id: clientId, outlet_id: id, created_by: ACTOR } });
            held();
            await released;
        }, { timeout: 20_000 });
        await lockTaken;

        const trash = outletService.softDelete(o.slug, ACTOR);
        await waitUntil(async () => (await lockWaiters()) >= 1);
        release();
        await save;

        await expect(trash).rejects.toMatchObject({ statusCode: 409, code: "OUTLET_INTEGRATION_ASSIGNED" });
    }, 30_000);

    test("a trash that holds the outlet first wins: the client save waits, then answers 404", async () => {
        const o = await outlet("Outlet Race Trash");
        const id = (await prisma.outlet.findUniqueOrThrow({ where: { slug: o.slug } })).id;
        await clientService.update("it_osd", { stock_outlet_codes: [] }, ACTOR);
        let release!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        let held!: () => void;
        const lockTaken = new Promise<void>((resolve) => { held = resolve; });
        const trash = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM outlets WHERE id = ${id} FOR UPDATE`;
            await tx.outlet.update({ where: { id }, data: { deleted_at: new Date(), updated_by: ACTOR } });
            held();
            await released;
        }, { timeout: 20_000 });
        await lockTaken;

        const save = clientService.update("it_osd", { stock_outlet_codes: [o.code] }, ACTOR);
        await waitUntil(async () => (await lockWaiters()) >= 1);
        release();
        await trash;

        await expect(save).rejects.toMatchObject({ statusCode: 404 });
        expect(await prisma.integrationStockLocation.count({ where: { outlet_id: id, removed_at: null } })).toBe(0);
    }, 30_000);

    const outletId = async (slug: string) => (await prisma.outlet.findUniqueOrThrow({ where: { slug } })).id;

    test("the code of an outlet that a client holds is locked: a change answers 409, other fields save (BR20)", async () => {
        const o = await outlet("Outlet Code Held");
        await prisma.integrationStockLocation.create({ data: { client_id: clientId, outlet_id: await outletId(o.slug), created_by: ACTOR } });

        await expect(outletService.update(o.slug, { code: `${o.code}X` }, ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "OUTLET_CODE_LOCKED_BY_INTEGRATION" });
        const renamed = await outletService.update(o.slug, { code: o.code, name: "Outlet Code Held 2" }, ACTOR);

        expect(renamed).toMatchObject({ code: o.code, name: "Outlet Code Held 2" });
    });

    test("a free outlet, or one whose assignment ended, can change its code (BR20)", async () => {
        const free = await outlet("Outlet Code Free");
        const ended = await outlet("Outlet Code Ended");
        await prisma.integrationStockLocation.create({
            data: { client_id: clientId, outlet_id: await outletId(ended.slug), created_by: ACTOR, removed_at: new Date(), removed_by: ACTOR },
        });

        expect((await outletService.update(free.slug, { code: `${free.code}-N` }, ACTOR)).code).toBe(`${free.code}-N`);
        expect((await outletService.update(ended.slug, { code: `${ended.code}-N` }, ACTOR)).code).toBe(`${ended.code}-N`);
    });

    test("a client save that holds the outlet first wins: the code change waits, then answers 409 (BR20)", async () => {
        const o = await outlet("Outlet Code Race Save");
        const id = await outletId(o.slug);
        let release!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        let held!: () => void;
        const lockTaken = new Promise<void>((resolve) => { held = resolve; });
        const save = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM outlets WHERE id = ${id} FOR UPDATE`;
            await tx.integrationStockLocation.create({ data: { client_id: clientId, outlet_id: id, created_by: ACTOR } });
            held();
            await released;
        }, { timeout: 20_000 });
        await lockTaken;

        const change = outletService.update(o.slug, { code: `${o.code}-R` }, ACTOR);
        await waitUntil(async () => (await lockWaiters()) >= 1);
        release();
        await save;

        await expect(change).rejects.toMatchObject({ statusCode: 409, code: "OUTLET_CODE_LOCKED_BY_INTEGRATION" });
        expect((await prisma.outlet.findUniqueOrThrow({ where: { id } })).code).toBe(o.code);
    }, 30_000);

    test("a code change that holds the outlet first wins: a client save by the old code answers 404 (BR20)", async () => {
        const o = await outlet("Outlet Code Race Change");
        const id = await outletId(o.slug);
        await clientService.update("it_osd", { stock_outlet_codes: [] }, ACTOR);
        let release!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        let held!: () => void;
        const lockTaken = new Promise<void>((resolve) => { held = resolve; });
        const change = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM outlets WHERE id = ${id} FOR UPDATE`;
            await tx.outlet.update({ where: { id }, data: { code: `${o.code}-C`, updated_by: ACTOR } });
            held();
            await released;
        }, { timeout: 20_000 });
        await lockTaken;

        const save = clientService.update("it_osd", { stock_outlet_codes: [o.code] }, ACTOR);
        await waitUntil(async () => (await lockWaiters()) >= 1);
        release();
        await change;

        await expect(save).rejects.toMatchObject({ statusCode: 404 });
        expect(await prisma.integrationStockLocation.count({ where: { outlet_id: id, removed_at: null } })).toBe(0);
    }, 30_000);
});
