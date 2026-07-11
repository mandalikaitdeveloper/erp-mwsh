import { describe, test, expect, beforeAll, afterAll, afterEach } from "bun:test";
import prisma from "../../config/prisma.js";
import { BadRequestError, NotFoundError } from "../../lib/errors.js";
import * as outletService from "../../modules/application/outlet/outlet.service.js";

const ACTOR = "outlet.test@test.local";

let fgSlug: string;      // FINISH_GOODS warehouse
let fg2Slug: string;     // second FG warehouse
let rmSlug: string;      // RAW_MATERIAL warehouse
let trashedFgSlug: string; // soft-deleted FG warehouse

async function cleanupOutlets() {
    await prisma.outlet.deleteMany({}); // dedicated test DB; junction cascades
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
    test("creates with generated slug, auto code from word initials, supplies priority by array order", async () => {
        const o = await outletService.create(
            { name: "Pakuwon Mall Surabaya", supply_warehouse_slugs: [fg2Slug, fgSlug] },
            ACTOR,
        );
        expect(o.slug).toBe("pakuwon-mall-surabaya");
        expect(o.code).toBe("OUT-PMS");
        expect(o.type).toBe("RETAIL");
        expect(o.updated_by).toBe(ACTOR);
        expect(o.supplies).toEqual([
            { warehouse_slug: fg2Slug, name: "OUTSVC WH FG2", priority: 1 },
            { warehouse_slug: fgSlug,  name: "OUTSVC WH FG",  priority: 2 },
        ]);
    });

    test("single-word name → code from first 3 letters", async () => {
        const o = await outletService.create(
            { name: "Tunjungan", supply_warehouse_slugs: [fgSlug] },
            ACTOR,
        );
        expect(o.code).toBe("OUT-TUN");
    });

    test("auto-code collision gets -2 suffix", async () => {
        await outletService.create({ name: "Pakuwon Mall Surabaya", supply_warehouse_slugs: [fgSlug] }, ACTOR);
        const second = await outletService.create(
            { name: "Pakuwon Mall Sidoarjo", supply_warehouse_slugs: [fgSlug] },
            ACTOR,
        );
        expect(second.code).toBe("OUT-PMS-2");
    });

    test("manual code used verbatim; duplicate manual code → BadRequestError", async () => {
        const o = await outletService.create(
            { name: "Outlet Manual", code: "OUT_MANUAL", supply_warehouse_slugs: [fgSlug] },
            ACTOR,
        );
        expect(o.code).toBe("OUT_MANUAL");
        await expect(
            outletService.create(
                { name: "Outlet Manual Dua", code: "OUT_MANUAL", supply_warehouse_slugs: [fgSlug] },
                ACTOR,
            ),
        ).rejects.toThrow("sudah digunakan");
    });

    test("unknown supply slug → 400 with slug list; trashed warehouse rejected", async () => {
        await expect(
            outletService.create({ name: "Outlet X", supply_warehouse_slugs: ["nope-wh"] }, ACTOR),
        ).rejects.toThrow("tidak ditemukan / sudah dihapus: nope-wh");
        await expect(
            outletService.create({ name: "Outlet X", supply_warehouse_slugs: [trashedFgSlug] }, ACTOR),
        ).rejects.toThrow("tidak ditemukan / sudah dihapus");
    });

    test("non-FG warehouse → 400 with slug list", async () => {
        await expect(
            outletService.create({ name: "Outlet X", supply_warehouse_slugs: [rmSlug] }, ACTOR),
        ).rejects.toThrow(`bukan tipe FINISH_GOODS: ${"outsvc-wh-rm"}`);
    });

    test("race: 2 parallel creates with same manual code → 1 success + 1 BadRequestError", async () => {
        const results = await Promise.allSettled([
            outletService.create({ name: "Race One", code: "OUT_RACE", supply_warehouse_slugs: [fgSlug] }, ACTOR),
            outletService.create({ name: "Race Two", code: "OUT_RACE", supply_warehouse_slugs: [fgSlug] }, ACTOR),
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
        const created = await outletService.create(
            { name: "Outlet Orig", phone: "0811", supply_warehouse_slugs: [fgSlug] },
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

    test("supply present → full replace with new priorities; absent → junction preserved", async () => {
        const created = await outletService.create(
            { name: "Outlet Supply", supply_warehouse_slugs: [fgSlug, fg2Slug] },
            ACTOR,
        );
        const untouched = await outletService.update(created.slug, { name: "Outlet Supply 2" }, ACTOR);
        expect(untouched.supplies.map((s) => s.warehouse_slug)).toEqual([fgSlug, fg2Slug]);

        const replaced = await outletService.update(
            created.slug,
            { supply_warehouse_slugs: [fg2Slug] },
            ACTOR,
        );
        expect(replaced.supplies).toEqual([
            { warehouse_slug: fg2Slug, name: "OUTSVC WH FG2", priority: 1 },
        ]);
    });

    test("update unknown slug → NotFoundError", async () => {
        await expect(outletService.update("nope-nope", { name: "X Y" }, ACTOR)).rejects.toThrow(NotFoundError);
    });

    test("supplies excludes a warehouse that becomes trashed after the junction was created", async () => {
        const created = await outletService.create(
            { name: "Outlet Supply Trash", supply_warehouse_slugs: [fgSlug, fg2Slug] },
            ACTOR,
        );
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
        const retail = await outletService.create(
            { name: "List Retail", supply_warehouse_slugs: [fgSlug] },
            ACTOR,
        );
        const online = await outletService.create(
            { name: "List Online", type: "ONLINE", supply_warehouse_slugs: [fgSlug] },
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
        const o = await outletService.create(
            { name: "Outlet Trash", supply_warehouse_slugs: [fgSlug, fg2Slug] },
            ACTOR,
        );
        await outletService.softDelete(o.slug, ACTOR);
        await expect(outletService.softDelete(o.slug, ACTOR)).rejects.toThrow("sudah berada di trash");

        const restored = await outletService.restore(o.slug, ACTOR);
        expect(restored.restored).toBe(true);
        await expect(outletService.restore(o.slug, ACTOR)).rejects.toThrow("tidak di trash");

        const after = await outletService.detail(o.slug);
        expect(after.supplies.length).toBe(2);
    });

    test("clean purges trash + junctions; empty trash → BadRequestError", async () => {
        const o = await outletService.create(
            { name: "Outlet Cleanme", supply_warehouse_slugs: [fgSlug] },
            ACTOR,
        );
        await outletService.softDelete(o.slug, ACTOR);
        const res = await outletService.clean(ACTOR);
        expect(res.deleted).toBeGreaterThanOrEqual(1);
        const junctions = await prisma.outletWarehouse.count({});
        expect(junctions).toBe(0);
        await expect(outletService.clean(ACTOR)).rejects.toThrow("Tidak ada outlet di trash");
    });
});
