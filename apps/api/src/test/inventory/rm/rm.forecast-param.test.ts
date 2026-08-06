import { describe, test, expect, afterEach } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as rmService from "../../../modules/application/inventory/rm/rm.service.js";

const ACTOR = "rm-forecast-param@test.local";

afterEach(async () => {
    const rms = await prisma.rawMaterial.findMany({ where: { updated_by: ACTOR }, select: { id: true } });
    await prisma.rawMaterialForecastParam.deleteMany({ where: { rm_id: { in: rms.map((r) => r.id) } } });
    await prisma.rawMaterial.deleteMany({ where: { updated_by: ACTOR } });
});

describe("RM z_value forecast param", () => {
    test("create() persists a RawMaterialForecastParam row when z_value is given", async () => {
        const created = await rmService.create({ name: "Kain Uji Z", unit: "Meter", z_value: 1.8 }, ACTOR);
        expect(created.z_value).toBe(1.8);
        const rm = await prisma.rawMaterial.findUniqueOrThrow({ where: { slug: created.slug } });
        const param = await prisma.rawMaterialForecastParam.findUnique({ where: { rm_id: rm.id } });
        expect(Number(param?.z_value)).toBe(1.8);
    });

    test("create() without z_value leaves the response z_value null and creates no param row", async () => {
        const created = await rmService.create({ name: "Kain Uji Tanpa Z", unit: "Meter" }, ACTOR);
        expect(created.z_value).toBeNull();
        const rm = await prisma.rawMaterial.findUniqueOrThrow({ where: { slug: created.slug } });
        const param = await prisma.rawMaterialForecastParam.findUnique({ where: { rm_id: rm.id } });
        expect(param).toBeNull();
    });

    test("update() upserts z_value on an existing RM", async () => {
        const created = await rmService.create({ name: "Kain Uji Update Z", unit: "Meter" }, ACTOR);
        const updated = await rmService.update(created.slug, { z_value: 2.0 }, ACTOR);
        expect(updated.z_value).toBe(2.0);
    });

    test("update() with z_value: null clears an existing override", async () => {
        const created = await rmService.create({ name: "Kain Uji Clear Z", unit: "Meter", z_value: 1.9 }, ACTOR);
        const cleared = await rmService.update(created.slug, { z_value: null }, ACTOR);
        expect(cleared.z_value).toBeNull();
    });
});
