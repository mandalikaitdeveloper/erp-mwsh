import { describe, test, expect, afterEach } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as rmService from "../../../modules/application/inventory/rm/rm.service.js";
import { deleteItemLeftovers, deleteItems, itemActor } from "../fg/fg-item.fixture.js";

// Plan T4: the RM forecast parameter belongs to the RM role row of the item (raw_material_details).
const ACTOR = itemActor("rm-forecast-param@test.local");
const SKU = "RT-RMFP-";
let counter = 0;
const sku = () => `${SKU}${++counter}`;

afterEach(async () => {
    await deleteItems({ sku: { startsWith: SKU } });
    await deleteItemLeftovers(SKU);
});

describe("RM z_value forecast param", () => {
    test("create() persists a RawMaterialForecastParam row when z_value is given", async () => {
        const created = await rmService.create({ sku: sku(), name: "Kain Uji Z", unit: "Meter", z_value: 1.8 }, ACTOR);
        expect(created.z_value).toBe(1.8);
        const rm = await prisma.item.findUniqueOrThrow({ where: { slug: created.slug } });
        const param = await prisma.rawMaterialForecastParam.findUnique({ where: { rm_id: rm.id } });
        expect(Number(param?.z_value)).toBe(1.8);
    });

    test("create() without z_value persists and returns the default z_value", async () => {
        const created = await rmService.create({ sku: sku(), name: "Kain Uji Tanpa Z", unit: "Meter" }, ACTOR);
        expect(created.z_value).toBe(1.65);
        const rm = await prisma.item.findUniqueOrThrow({ where: { slug: created.slug } });
        const param = await prisma.rawMaterialForecastParam.findUnique({ where: { rm_id: rm.id } });
        expect(Number(param?.z_value)).toBe(1.65);
    });

    test("update() upserts z_value on an existing RM", async () => {
        const created = await rmService.create({ sku: sku(), name: "Kain Uji Update Z", unit: "Meter" }, ACTOR);
        const updated = await rmService.update(created.slug, { z_value: 2.0 }, ACTOR);
        expect(updated.z_value).toBe(2.0);
    });

    test("update() with z_value: null restores the default", async () => {
        const created = await rmService.create({ sku: sku(), name: "Kain Uji Clear Z", unit: "Meter", z_value: 1.9 }, ACTOR);
        const updated = await rmService.update(created.slug, { z_value: null }, ACTOR);
        expect(updated.z_value).toBe(1.65);
    });

    test("update() with z_value omitted preserves the existing value", async () => {
        const created = await rmService.create({ sku: sku(), name: "Kain Uji Preserve Z", unit: "Meter", z_value: 1.9 }, ACTOR);
        const updated = await rmService.update(created.slug, { name: "Kain Uji Preserve Z Updated" }, ACTOR);
        expect(updated.z_value).toBe(1.9);
    });

    test("detail() falls back to the default when the forecast-param row is missing", async () => {
        const created = await rmService.create({ sku: sku(), name: "Kain Uji Missing Param", unit: "Meter" }, ACTOR);
        const rm = await prisma.item.findUniqueOrThrow({ where: { slug: created.slug } });
        await prisma.rawMaterialForecastParam.delete({ where: { rm_id: rm.id } });

        const detailed = await rmService.detail(created.slug);
        expect(detailed.z_value).toBe(1.65);
    });
});
