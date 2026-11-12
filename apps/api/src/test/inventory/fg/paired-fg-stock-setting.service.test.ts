import { describe, test, expect, beforeEach, afterAll } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as fgService from "../../../modules/application/inventory/fg/fg.service.js";
import * as builderService from "../../../modules/application/inventory/fg/builder/builder.service.js";
import { resetDatabase } from "../../setup.js";

// FG README F1–F3, forecast paired-fg-stock PS8 (plan T2).
const ACTOR = "editor@test.local";
const BASE = { name: "PFS Setting FG", size: 77701, unit: "PCS" };

const storedSetting = async (code: string): Promise<boolean> =>
    (await prisma.finishGood.findUniqueOrThrow({ where: { code }, select: { count_fg_stock_in_rm_planning: true } }))
        .count_fg_stock_in_rm_planning;

beforeEach(async () => {
    await resetDatabase();
});

afterAll(async () => {
    await resetDatabase();
});

describe("paired FG stock setting — Create FG", () => {
    test("writes false when the field is omitted (F1)", async () => {
        const fg = await fgService.create({ ...BASE, code: "PFS-C-OFF" }, ACTOR);

        expect(fg.count_fg_stock_in_rm_planning).toBe(false);
        expect(await storedSetting("PFS-C-OFF")).toBe(false);
    });

    test("writes true for an FG without a paired RM, with no pair check (F2)", async () => {
        const fg = await fgService.create({ ...BASE, code: "PFS-C-ON", count_fg_stock_in_rm_planning: true }, ACTOR);

        expect(fg.paired_rm).toBeNull();
        expect(fg.count_fg_stock_in_rm_planning).toBe(true);
        expect(await storedSetting("PFS-C-ON")).toBe(true);
    });
});

describe("paired FG stock setting — FG Builder", () => {
    test("writes the value from the fg part, with a paired RM", async () => {
        const result = await builderService.create({
            fg: { ...BASE, code: "PFS-B-ON", count_fg_stock_in_rm_planning: true },
            create_paired_rm: true,
        }, ACTOR);

        expect(result.paired_rm_slug).not.toBeNull();
        expect(result.fg.count_fg_stock_in_rm_planning).toBe(true);
        expect(await storedSetting("PFS-B-ON")).toBe(true);
    });

    test("writes false when the fg part omits the field (F1)", async () => {
        const result = await builderService.create({ fg: { ...BASE, code: "PFS-B-OFF" }, create_paired_rm: false }, ACTOR);

        expect(result.fg.count_fg_stock_in_rm_planning).toBe(false);
        expect(await storedSetting("PFS-B-OFF")).toBe(false);
    });
});

describe("paired FG stock setting — Edit FG", () => {
    test("writes the new value and keeps it when a later edit omits the field", async () => {
        const created = await fgService.create({ ...BASE, code: "PFS-E-1" }, ACTOR);

        const turnedOn = await fgService.update(created.slug, { count_fg_stock_in_rm_planning: true }, ACTOR);
        const renamed = await fgService.update(created.slug, { name: "PFS renamed" }, ACTOR);

        expect(turnedOn.count_fg_stock_in_rm_planning).toBe(true);
        expect(renamed.count_fg_stock_in_rm_planning).toBe(true);
        expect(await storedSetting("PFS-E-1")).toBe(true);
    });

    test("reports the old and new value only when the value changes (F3)", async () => {
        const created = await fgService.create({ ...BASE, code: "PFS-E-2" }, ACTOR);

        const changed = await fgService.updateWithSettingChange(created.slug, { count_fg_stock_in_rm_planning: true }, ACTOR);
        const same = await fgService.updateWithSettingChange(created.slug, { count_fg_stock_in_rm_planning: true }, ACTOR);
        const omitted = await fgService.updateWithSettingChange(created.slug, { name: "PFS other" }, ACTOR);

        expect(changed.countFgStockInRmPlanningChange).toEqual({ from: false, to: true });
        expect(same.countFgStockInRmPlanningChange).toBeNull();
        expect(omitted.countFgStockInRmPlanningChange).toBeNull();
    });

    test("a setting change writes no RM forecast, override, Work Order, or PO row (PS8)", async () => {
        const created = await fgService.create({ ...BASE, code: "PFS-E-3" }, ACTOR);
        const counts = () => Promise.all([
            prisma.rMForecast.count(),
            prisma.rMNeedOverride.count(),
            prisma.rMWorkOrder.count(),
            prisma.purchaseOrder.count(),
        ]);
        const before = await counts();

        await fgService.update(created.slug, { count_fg_stock_in_rm_planning: true }, ACTOR);
        await fgService.update(created.slug, { count_fg_stock_in_rm_planning: false }, ACTOR);

        expect(await counts()).toEqual(before);
    });
});

describe("paired FG stock setting — reads", () => {
    test("detail and list return the saved value", async () => {
        const created = await fgService.create({ ...BASE, code: "PFS-R-1", count_fg_stock_in_rm_planning: true }, ACTOR);

        const detail = await fgService.detail(created.slug);
        const list = await fgService.list({ search: "PFS-R-1" });

        expect(detail.count_fg_stock_in_rm_planning).toBe(true);
        expect(list.items.map((item) => item.count_fg_stock_in_rm_planning)).toEqual([true]);
    });
});
