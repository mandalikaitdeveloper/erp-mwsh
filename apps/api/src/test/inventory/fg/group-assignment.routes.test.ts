import { beforeEach, afterAll, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { resetDatabase, TEST_STAFF_ID } from "../../setup.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { ResponseFGSchema } from "@erp/shared/inventory/fg/fg.schema";
import { ResponseFGBuilderSchema } from "@erp/shared/inventory/fg/builder/builder.schema";
const actor = "group-route@test.local";
const fg = { code: "FG_GROUP_ROUTE", name: "Group route", size: 100, unit: "PCS" };
async function cleanup() {
  await resetDatabase();
  await prisma.forecastConfigHistory.deleteMany({ where: { actor_email: actor } });
  await prisma.forecastGroup.deleteMany({ where: { name_key: "fg-create-route-test" } });
}
beforeEach(cleanup);afterAll(cleanup);
const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", is_system: false, perms, email: actor });
for (const builder of [false, true]) describe(`group create route builder=${builder}`, () => {
  const endpoint = `/api/app/inventory/fg${builder ? "/builder" : ""}`;
  async function request(perms: string[], version = 1) {
    const target = await prisma.forecastGroup.create({ data: { name: "Route group", name_key: "fg-create-route-test" } });
    const body = { ...fg, forecast_group: { id: target.id, version, role: "INDEPENDENT", mirror_source_fg_slug: null } };
    return app.request(endpoint, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${await token(perms)}` }, body: JSON.stringify(builder ? { fg: body } : body) });
  }
  test.each([{ perms: ["inventory:fg:write"] }, { perms: ["inventory:fg:write", "forecast:read"] }, { perms: ["inventory:fg:write", "forecast:settings"] }])("403 without both conditional permissions %#", async ({ perms }) => {
    const res = await request([...perms]);
    expect(res.status).toBe(403);
    expect(await prisma.finishGood.count()).toBe(0);
    expect(await prisma.loggingActivity.count()).toBe(0);
  });
  test("201 persists membership and returns a canonical serialized response", async () => {
    const res = await request(["inventory:fg:write", "forecast:read", "forecast:settings"]);
    expect(res.status).toBe(201);
    const envelope = await res.json();
    const parsed = (builder ? ResponseFGBuilderSchema : ResponseFGSchema).safeParse(envelope.data);
    expect(parsed.success).toBe(true);
    expect(builder ? envelope.data.fg.forecast_group?.role : envelope.data.forecast_group?.role).toBe("INDEPENDENT");
    expect(await prisma.loggingActivity.count()).toBe(1);
  });
  test("409 stale version leaves FG and audit unchanged", async () => {
    const res = await request(["inventory:fg:write", "forecast:read", "forecast:settings"], 9);
    expect(res.status).toBe(409);
    expect(await prisma.finishGood.count()).toBe(0);
    expect(await prisma.loggingActivity.count()).toBe(0);
  });
});

test("PATCH rejects creation-only grouping without changing membership", async () => {
  const auth = `Bearer ${await token(["inventory:fg:write"])}`;
  const created = await app.request("/api/app/inventory/fg", { method: "POST", headers: { "Content-Type": "application/json", Authorization: auth }, body: JSON.stringify(fg) });
  const envelope = await created.json();
  const group = await prisma.forecastGroup.create({ data: { name: "Route group", name_key: "fg-create-route-test" } });
  const res = await app.request(`/api/app/inventory/fg/${envelope.data.slug}`, { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: auth }, body: JSON.stringify({ forecast_group: { id: group.id, version: 1, role: null, mirror_source_fg_slug: null } }) });
  expect(res.status).toBe(422);
  expect((await prisma.forecastGroup.findUniqueOrThrow({ where: { id: group.id } })).version).toBe(1);
  expect(await prisma.finishGoodForecastParam.count({ where: { forecast_group_id: group.id } })).toBe(0);
  expect(await prisma.loggingActivity.count()).toBe(1);
});
