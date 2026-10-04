import { beforeEach, afterAll, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { resetDatabase } from "../../setup.js";
import * as fgService from "../../../modules/application/inventory/fg/fg.service.js";
import * as builderService from "../../../modules/application/inventory/fg/builder/builder.service.js";

const actor = "grouping@test.local";
const fg = { code: "FG_GROUP", name: "Group FG", size: 100, unit: "PCS", distribution_percentage: 25 };
async function cleanup() {
  await resetDatabase();
  await prisma.forecastConfigHistory.deleteMany({ where: { actor_email: actor } });
  await prisma.forecastGroup.deleteMany({ where: { name_key: "fg-create-group-test" } });
}
beforeEach(cleanup);
afterAll(cleanup);
const group = () => prisma.forecastGroup.create({ data: { name: "Group X", name_key: "fg-create-group-test", created_by: actor, updated_by: actor } });

describe("create-time grouping", () => {
  for (const mode of ["normal", "builder"] as const) {
    test(`${mode}: attaches without changing existing members and records history`, async () => {
      const target = await group();
      const body = { ...fg, forecast_group: { id: target.id, version: 1, role: "MAIN_BOTTLE" as const, mirror_source_fg_slug: null } };
      const response = mode === "normal" ? await fgService.create(body, actor) : (await builderService.create({ fg: body }, actor)).fg;
      expect(response.forecast_group).toEqual({ id: target.id, name: target.name, role: "MAIN_BOTTLE" });
      const param = await prisma.finishGoodForecastParam.findFirstOrThrow({ where: { fg: { slug: response.slug } } });
      expect(Number(param.reference_distribution_percentage)).toBe(25);
      expect((await prisma.forecastGroup.findUniqueOrThrow({ where: { id: target.id } })).version).toBe(2);
      const history = await prisma.forecastConfigHistory.findFirstOrThrow({ where: { group_id: target.id } });
      expect(history.action).toBe("UPDATE");
      expect(history.actor_email).toBe(actor);
      expect(history.before).toHaveProperty("version", 1);
      expect(history.after).toHaveProperty("version", 2);
    });
  }
  test("rejects stale version and rolls back the new FG", async () => {
    const target = await group();
    await expect(fgService.create({ ...fg, forecast_group: { id: target.id, version: 9, role: null, mirror_source_fg_slug: null } }, actor)).rejects.toThrow("version");
    expect(await prisma.finishGood.count()).toBe(0);
    expect(await prisma.forecastConfigHistory.count({ where: { actor_email: actor } })).toBe(0);
  });
  test("rejects a missing group with a form field path", async () => {
    try {
      await fgService.create({ ...fg, forecast_group: { id: "10000000-0000-4000-8000-000000000099", version: 1, role: null, mirror_source_fg_slug: null } }, actor);
      throw new Error("expected rejection");
    } catch (error) {
      expect(error).toHaveProperty("details", [{ path: ["forecast_group", "id"], message: "Grup forecast tidak ditemukan" }]);
    }
    expect(await prisma.finishGood.count()).toBe(0);
  });
  test("rejects inactive additions", async () => {
    const target = await group();
    await expect(fgService.create({ ...fg, status: "PENDING", forecast_group: { id: target.id, version: 1, role: null, mirror_source_fg_slug: null } }, actor)).rejects.toThrow("eligible");
    expect(await prisma.finishGood.count()).toBe(0);
  });
  test("mirror source must belong to the same group", async () => {
    const target = await group();
    const source = await fgService.create({ ...fg, code: "SOURCE", name: "Source" }, actor);
    await expect(fgService.create({ ...fg, forecast_group: { id: target.id, version: 1, role: "VIAL", mirror_source_fg_slug: source.slug } }, actor)).rejects.toThrow("group");
    expect(await prisma.finishGood.count()).toBe(1);
  });
  test("valid mirror references an existing member", async () => {
    const target = await group();
    const source = await fgService.create({ ...fg, code: "SOURCE", name: "Source", forecast_group: { id: target.id, version: 1, role: "MAIN_BOTTLE", mirror_source_fg_slug: null } }, actor);
    const mirror = await fgService.create({ ...fg, forecast_group: { id: target.id, version: 2, role: "VIAL", mirror_source_fg_slug: source.slug } }, actor);
    const param = await prisma.finishGoodForecastParam.findFirstOrThrow({ where: { fg: { slug: mirror.slug } }, include: { mirror_source: { include: { fg: true } } } });
    expect(param.mirror_source?.fg.slug).toBe(source.slug);
    expect(await prisma.finishGoodForecastParam.count({ where: { forecast_group_id: target.id } })).toBe(2);
  });
  test("two concurrent creates at the same version allow only one attachment", async () => {
    const target = await group();
    const assignment = { id: target.id, version: 1, role: null, mirror_source_fg_slug: null };
    await fgService.create({ ...fg, code: "PREWARM", name: "Prewarm" }, actor);
    const results = await Promise.allSettled(["ONE", "TWO"].map((code) => fgService.create({ ...fg, code, name: code, forecast_group: assignment }, actor)));
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(await prisma.finishGoodForecastParam.count({ where: { forecast_group_id: target.id } })).toBe(1);
  });
  test("a later builder error rolls back group assignment and version", async () => {
    const target = await group();
    await expect(builderService.create({ fg: { ...fg, forecast_group: { id: target.id, version: 1, role: null, mirror_source_fg_slug: null } }, recipe: { items: [{ mode: "EXISTING", rm_slug: "missing", quantity: 1 }] } }, actor)).rejects.toThrow();
    expect(await prisma.finishGood.count()).toBe(0);
    expect((await prisma.forecastGroup.findUniqueOrThrow({ where: { id: target.id } })).version).toBe(1);
    expect(await prisma.forecastConfigHistory.count({ where: { actor_email: actor } })).toBe(0);
  });
});
