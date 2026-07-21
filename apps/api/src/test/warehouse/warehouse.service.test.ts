import { describe, test, expect, afterEach } from "bun:test";
import prisma from "../../config/prisma.js";
import { BadRequestError, ConflictError } from "../../lib/errors.js";
import * as warehouseService from "../../modules/application/warehouse/warehouse.service.js";
import * as outletService from "../../modules/application/outlet/outlet.service.js";

const ACTOR = "wh.test@test.local";

async function cleanup() {
    await prisma.outlet.deleteMany({ where: { name: { startsWith: "WH-TEST-" } } });
    await prisma.warehouse.deleteMany({ where: { name: { startsWith: "WH-TEST-" } } });
}
afterEach(cleanup);

describe("warehouseService", () => {
    test("create generates slug from name and persists type array", async () => {
        const w = await warehouseService.create(
            { name: "WH-TEST-Jakarta", type: ["RAW_MATERIAL", "FINISH_GOODS"] },
            ACTOR,
        );
        expect(w.slug).toBe("wh-test-jakarta");
        expect(w.type).toEqual(["RAW_MATERIAL", "FINISH_GOODS"]);
        expect(w.updated_by).toBe(ACTOR);
    });

    test("sequential create with same name gets -2 slug suffix (loop, no error)", async () => {
        await warehouseService.create({ name: "WH-TEST-Dup", type: ["RAW_MATERIAL"] }, ACTOR);
        const second = await warehouseService.create({ name: "WH-TEST-Dup", type: ["RAW_MATERIAL"] }, ACTOR);
        expect(second.slug).toBe("wh-test-dup-2");
    });

    test("parallel create with same name is deduplicated cleanly (both succeed with unique slugs or 1 throws BadRequestError on TOCTOU)", async () => {
        const results = await Promise.allSettled([
            warehouseService.create({ name: "WH-TEST-Race", type: ["RAW_MATERIAL"] }, ACTOR),
            warehouseService.create({ name: "WH-TEST-Race", type: ["RAW_MATERIAL"] }, ACTOR),
        ]);
        const ok = results.filter((r) => r.status === "fulfilled");
        const err = results.filter((r) => r.status === "rejected");
        expect(ok.length).toBeGreaterThanOrEqual(1);
        if (err.length > 0) {
            expect((err[0]! as PromiseRejectedResult).reason).toBeInstanceOf(BadRequestError);
        } else {
            expect(ok.length).toBe(2);
        }
    });

    test("detail unknown slug throws NotFoundError", async () => {
        await expect(warehouseService.detail("nope-nope")).rejects.toThrow("Gudang tidak ditemukan");
    });

    test("update changes name but slug stays (write-once)", async () => {
        const created = await warehouseService.create({ name: "WH-TEST-Orig", type: ["FINISH_GOODS"] }, ACTOR);
        const updated = await warehouseService.update(created.slug, { name: "WH-TEST-Renamed" }, ACTOR);
        expect(updated.name).toBe("WH-TEST-Renamed");
        expect(updated.slug).toBe(created.slug);
    });

    test("list filters by type (has) and excludes trash by default", async () => {
        await warehouseService.create({ name: "WH-TEST-Fg", type: ["FINISH_GOODS"] }, ACTOR);
        const rmW = await warehouseService.create({ name: "WH-TEST-Rm", type: ["RAW_MATERIAL"] }, ACTOR);
        await warehouseService.softDelete(rmW.slug, ACTOR);

        const fg = await warehouseService.list({ type: "FINISH_GOODS", search: "WH-TEST-" });
        expect(fg.items.every((i) => i.type.includes("FINISH_GOODS"))).toBe(true);
        expect(fg.items.some((i) => i.slug === rmW.slug)).toBe(false);

        const trash = await warehouseService.list({ trash: true, search: "WH-TEST-" });
        expect(trash.items.some((i) => i.slug === rmW.slug)).toBe(true);
    });

    test("softDelete twice → BadRequestError; restore then restore again → BadRequestError", async () => {
        const w = await warehouseService.create({ name: "WH-TEST-Del", type: ["RAW_MATERIAL"] }, ACTOR);
        await warehouseService.softDelete(w.slug, ACTOR);
        await expect(warehouseService.softDelete(w.slug, ACTOR)).rejects.toThrow("sudah berada di trash");
        await warehouseService.restore(w.slug, ACTOR);
        await expect(warehouseService.restore(w.slug, ACTOR)).rejects.toThrow("tidak di trash");
    });

    test("clean purges trash; empty trash → BadRequestError", async () => {
        const w = await warehouseService.create({ name: "WH-TEST-Clean", type: ["RAW_MATERIAL"] }, ACTOR);
        await warehouseService.softDelete(w.slug, ACTOR);
        const res = await warehouseService.clean(ACTOR);
        expect(res.deleted).toBeGreaterThanOrEqual(1);
        await expect(warehouseService.clean(ACTOR)).rejects.toThrow("Tidak ada gudang di trash");
    });
});

describe("warehouse supply guard + detail outlets", () => {
    test("softDelete blocked while supplying an active outlet; allowed after outlet trashed", async () => {
        const wh = await warehouseService.create({ name: "WH-TEST-Guard", type: ["FINISH_GOODS"] }, ACTOR);
        const outlet = await outletService.create(
            { name: "WH-TEST-Outlet Guard", supply_warehouse_slugs: [wh.slug] },
            ACTOR,
        );

        await expect(warehouseService.softDelete(wh.slug, ACTOR)).rejects.toThrow(
            "masih menjadi pemasok outlet aktif",
        );

        await outletService.softDelete(outlet.slug, ACTOR);
        const res = await warehouseService.softDelete(wh.slug, ACTOR);
        expect(res.deleted).toBe(true);
    });

    test("clean → 409 ConflictError while trashed warehouse still referenced by junction", async () => {
        const wh = await warehouseService.create({ name: "WH-TEST-CleanRef", type: ["FINISH_GOODS"] }, ACTOR);
        const outlet = await outletService.create(
            { name: "WH-TEST-Outlet CleanRef", supply_warehouse_slugs: [wh.slug] },
            ACTOR,
        );
        await outletService.softDelete(outlet.slug, ACTOR);
        await warehouseService.softDelete(wh.slug, ACTOR);

        await expect(warehouseService.clean(ACTOR)).rejects.toThrow(ConflictError);

        // hard-delete the outlet → junction cascades → clean succeeds
        await outletService.clean(ACTOR);
        const res = await warehouseService.clean(ACTOR);
        expect(res.deleted).toBeGreaterThanOrEqual(1);
    });

    test("detail exposes only active outlets (sorted by name); trashed outlets excluded; list omits the field", async () => {
        const wh = await warehouseService.create({ name: "WH-TEST-Detail", type: ["FINISH_GOODS"] }, ACTOR);
        const oB = await outletService.create(
            { name: "WH-TEST-Outlet Bravo", supply_warehouse_slugs: [wh.slug] },
            ACTOR,
        );
        const oA = await outletService.create(
            { name: "WH-TEST-Outlet Alpha", supply_warehouse_slugs: [wh.slug] },
            ACTOR,
        );
        await outletService.softDelete(oB.slug, ACTOR);

        const detail = await warehouseService.detail(wh.slug);
        // trashed outlet (oB) must not leak into the response
        expect(detail.outlets!.map((o) => o.slug)).toEqual([oA.slug]);
        expect(detail.outlets![0]!.priority).toBe(1);
        // deleted_at is part of the shared schema; always null since trashed outlets are filtered
        expect(detail.outlets!.every((o) => o.deleted_at === null)).toBe(true);

        const listed = await warehouseService.list({ search: "WH-TEST-Detail" });
        expect("outlets" in listed.items[0]!).toBe(false);
    });
});

