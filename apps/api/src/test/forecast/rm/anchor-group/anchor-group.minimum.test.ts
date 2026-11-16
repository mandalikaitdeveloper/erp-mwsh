import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { fx } from "../rm-item.fixture.js";
import * as anchorGroupService from "../../../../modules/application/forecast/rm/anchor-group/anchor-group.service.js";
import type { RequestRmAnchorGroupDTO } from "../../../../modules/application/forecast/rm/anchor-group/anchor-group.schema.js";
import * as rmForecastService from "../../../../modules/application/forecast/rm/rm-forecast.service.js";
import type { QueryForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { givePairUnit } from "../../../fixtures/pair-unit.js";

const ACTOR = "anchor-group-minimum@test.local";
const RM_PREFIX = "AGM-";
const FG_PREFIX = "AGMFG-";
const GROUP_PREFIX = "AGM group";
const SUP_CODE = "AGM-SUP";
const PERIOD = { start_month: 10, start_year: 2026 };
const monthDate = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));

const FORECAST_SETTING_ID = 1;
let previousFgForecastActive: boolean | null = null;

beforeAll(async () => {
    const setting = await prisma.forecastSetting.findUnique({ where: { id: FORECAST_SETTING_ID } });
    previousFgForecastActive = setting?.fg_forecast_active ?? null;
    await prisma.forecastSetting.upsert({
        where: { id: FORECAST_SETTING_ID },
        create: { id: FORECAST_SETTING_ID, fg_forecast_active: true },
        update: { fg_forecast_active: true },
    });
});
afterAll(async () => {
    if (previousFgForecastActive === null) await prisma.forecastSetting.deleteMany({ where: { id: FORECAST_SETTING_ID } });
    else await prisma.forecastSetting.update({ where: { id: FORECAST_SETTING_ID }, data: { fg_forecast_active: previousFgForecastActive } });
});

async function cleanup(): Promise<void> {
    await prisma.supplierMaterial.deleteMany({ where: { raw_material: { sku: { startsWith: RM_PREFIX } } } });
    await prisma.supplier.deleteMany({ where: { code: SUP_CODE } });
    await prisma.rmAnchorGroup.deleteMany({ where: { name: { startsWith: GROUP_PREFIX } } });
    await prisma.forecast.deleteMany({ where: { fg: { item: { sku: { startsWith: FG_PREFIX } } } } });
    await prisma.fGRecipeItem.deleteMany({ where: { rm: { item: { sku: { startsWith: RM_PREFIX } } } } });
    await prisma.fGRecipe.deleteMany({ where: { fg: { item: { sku: { startsWith: FG_PREFIX } } } } });
    await fx.rawMaterial.deleteMany({ where: { barcode: { startsWith: RM_PREFIX } } });
    await fx.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
}
beforeEach(cleanup);
afterEach(cleanup);

let counter = 0;

/** Anchor RM, one member RM paired with an ACTIVE FG that has a forecast and a recipe line of the member only. */
async function createFixture() {
    counter += 1;
    const n = counter;
    const fg = await fx.finishGood.create({
        data: { code: `${FG_PREFIX}${n}`, slug: `${FG_PREFIX}${n}`.toLowerCase(), name: `AGM FG ${n}`, is_others: false, status: "ACTIVE", updated_by: ACTOR },
    });
    const anchor = await fx.rawMaterial.create({
        data: { barcode: `${RM_PREFIX}A${n}`, slug: `${RM_PREFIX}A${n}`.toLowerCase(), name: `AGM anchor ${n}`, is_others: false },
    });
    const member = await fx.rawMaterial.create({
        data: { barcode: `${RM_PREFIX}M${n}`, slug: `${RM_PREFIX}M${n}`.toLowerCase(), name: `AGM member ${n}`, is_others: false, unit_id: await givePairUnit(fg.id), paired_fg_id: fg.id },
    });
    await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ACTOR } });
    await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: member.id, quantity: new Prisma.Decimal(1) } });
    for (const month of [10, 11]) {
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month, year: 2026,
                base_forecast: new Prisma.Decimal(500), final_forecast: new Prisma.Decimal(500),
                model_used: "LINEAR_REGRESSION", status: "DRAFT",
                forecast_for: monthDate(month, 2026), generated_in: monthDate(month, 2026),
            },
        });
    }
    const supplier = await prisma.supplier.create({
        data: { code: SUP_CODE, slug: SUP_CODE.toLowerCase(), name: "AGM supplier", currency: "IDR", updated_by: ACTOR },
    });
    await prisma.supplierMaterial.create({
        data: { supplier_id: supplier.id, currency: supplier.currency, raw_material_id: anchor.id, unit_price: new Prisma.Decimal(1), is_preferred: true, lead_time: 30, min_buy: new Prisma.Decimal(7) },
    });
    return { anchor, member, name: `${GROUP_PREFIX} ${n}` };
}

const body = (fixture: Awaited<ReturnType<typeof createFixture>>, overrides: Partial<RequestRmAnchorGroupDTO> = {}): RequestRmAnchorGroupDTO => ({
    name: fixture.name,
    anchor_rm_slug: fixture.anchor.slug,
    anchor_unit_label: "lembar",
    units_per_pack: 100,
    reference_packs: 140,
    reference_stock_quantity: 5000,
    minimum_order_packs: 20,
    safety_percentage: 25,
    members: [{ rm_slug: fixture.member.slug, yield_per_anchor_unit: 256 }],
    ...overrides,
});

const testerQuery = (): QueryForecastRmDTO => ({ group: "TESTER", visibility: "ALL", ...PERIOD, horizon: 2 } as QueryForecastRmDTO);

async function anchorRow(slug: string) {
    const result = await rmForecastService.get(testerQuery());
    return result.items.find((row) => row.rm_slug === slug)!;
}

const minBuy = async (rmId: string) =>
    (await prisma.supplierMaterial.findFirstOrThrow({ where: { raw_material_id: rmId } })).min_buy?.toNumber();

describe("anchor-group minimum order (BR17)", () => {
    test("AC13: minimum 20 packs shows 714.29 in the stock unit on the planning anchor row only", async () => {
        const fixture = await createFixture();
        await anchorGroupService.create(body(fixture), ACTOR);

        const result = await rmForecastService.get(testerQuery());
        const anchor = result.items.find((row) => row.rm_slug === fixture.anchor.slug)!;
        const member = result.items.find((row) => row.rm_slug === fixture.member.slug)!;

        expect(anchor.planning!.anchor).toMatchObject({ role: "ANCHOR", minimum_order_packs: 20, minimum_order_stock_quantity: 714.29 });
        expect(member.planning!.anchor).toMatchObject({ role: "MEMBER" });
    });

    test("saving minimum_order_packs null clears a stored value", async () => {
        const fixture = await createFixture();
        const created = await anchorGroupService.create(body(fixture), ACTOR);
        expect(created.minimum_order_packs).toBe(20);

        const updated = await anchorGroupService.update(created.id, body(fixture, { minimum_order_packs: null }), ACTOR);

        expect(updated.minimum_order_packs).toBeNull();
        expect((await prisma.rmAnchorGroup.findUniqueOrThrow({ where: { id: created.id } })).minimum_order_packs).toBeNull();
        expect((await anchorRow(fixture.anchor.slug)).planning!.anchor).toMatchObject({
            minimum_order_packs: null, minimum_order_stock_quantity: null,
        });
    });

    test("BR17: changing the minimum changes neither the recommendation nor the supplier min_buy", async () => {
        const fixture = await createFixture();
        const created = await anchorGroupService.create(body(fixture, { minimum_order_packs: null }), ACTOR);
        const before = await rmForecastService.get(testerQuery());
        const recommendationBefore = before.items.map((row) => [row.rm_slug, row.planning!.recommendation_quantity]);
        expect(await minBuy(fixture.anchor.id)).toBe(7);

        await anchorGroupService.update(created.id, body(fixture, { minimum_order_packs: 20 }), ACTOR);
        const after = await rmForecastService.get(testerQuery());

        expect(after.items.map((row) => [row.rm_slug, row.planning!.recommendation_quantity])).toEqual(recommendationBefore);
        expect(after.items.find((row) => row.rm_slug === fixture.anchor.slug)!.planning!.anchor!.minimum_order_stock_quantity).toBe(714.29);
        expect(await minBuy(fixture.anchor.id)).toBe(7);
    });
});

describe("anchor-group derivation (BR16)", () => {
    test("edit-save of a backfilled group (1 pack = 0.357142857 × 100) keeps stock_per_anchor_unit 0.357142857", async () => {
        const fixture = await createFixture();
        const backfilled = await prisma.rmAnchorGroup.create({
            data: {
                name: fixture.name,
                anchor_unit_label: "lembar",
                units_per_pack: 100,
                stock_per_anchor_unit: new Prisma.Decimal("0.357142857"),
                reference_packs: 1,
                reference_stock_quantity: new Prisma.Decimal("0.357142857").mul(100),
                safety_percentage: new Prisma.Decimal(25),
                items: { create: [
                    { rm_id: fixture.anchor.id, role: "ANCHOR" },
                    { rm_id: fixture.member.id, role: "MEMBER", yield_per_anchor_unit: new Prisma.Decimal(256) },
                ] },
            },
        });

        const updated = await anchorGroupService.update(
            backfilled.id,
            body(fixture, { reference_packs: 1, reference_stock_quantity: 35.7142857, minimum_order_packs: null }),
            ACTOR,
        );

        expect(updated.stock_per_anchor_unit).toBe(0.357142857);
        expect((await prisma.rmAnchorGroup.findUniqueOrThrow({ where: { id: backfilled.id } })).stock_per_anchor_unit.toString()).toBe("0.357142857");
    });

    test("a derived value above 1,000,000 answers 422 on create and stores nothing", async () => {
        const fixture = await createFixture();

        await expect(anchorGroupService.create(
            body(fixture, { reference_packs: 1, units_per_pack: 1, reference_stock_quantity: 1_000_001 }),
            ACTOR,
        )).rejects.toMatchObject({ statusCode: 422, details: [{ path: ["reference_stock_quantity"] }] });
        expect(await prisma.rmAnchorGroup.count({ where: { name: { startsWith: GROUP_PREFIX } } })).toBe(0);
    });

    test("a failed update answers 422 and leaves the stored group and its items unchanged", async () => {
        const fixture = await createFixture();
        const created = await anchorGroupService.create(body(fixture), ACTOR);
        const snapshot = async () => {
            const group = await prisma.rmAnchorGroup.findUniqueOrThrow({
                where: { id: created.id },
                include: { items: { orderBy: { rm_id: "asc" } } },
            });
            return JSON.parse(JSON.stringify(group));
        };
        const before = await snapshot();

        await expect(anchorGroupService.update(
            created.id,
            body(fixture, { reference_packs: 1, units_per_pack: 1, reference_stock_quantity: 1_000_001, minimum_order_packs: null, members: [] }),
            ACTOR,
        )).rejects.toMatchObject({ statusCode: 422 });

        expect(await snapshot()).toEqual(before);
    });
});
