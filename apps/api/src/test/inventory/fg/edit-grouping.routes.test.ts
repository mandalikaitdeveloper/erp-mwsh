import { beforeEach, afterAll, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { ResponseFGSchema } from "@erp/shared/inventory/fg/fg.schema";
import { actor, cleanup, group, assignment, createFG, param, version } from "./edit-grouping.fixture.js";
beforeEach(cleanup); afterAll(cleanup);
const permissions = ["inventory:fg:write", "forecast:read", "forecast:settings"];
async function patch(slug: string, body: object, perms: string[] | null = permissions, system = false) {
 const headers = new Headers({ "Content-Type": "application/json" });
 if (perms !== null) headers.set("Authorization", `Bearer ${await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", is_system: system, perms, email: actor })}`);
 return app.request(`/api/app/inventory/fg/${slug}`, { method: "PATCH", headers, body: JSON.stringify(body) });
}
describe("PATCH Edit FG grouping route", () => {
 test.each([[], ["forecast:read", "forecast:settings"], ["inventory:fg:write"], ["inventory:fg:write", "forecast:read"], ["inventory:fg:write", "forecast:settings"]])("403 requires inventory write and both conditional grouping permissions %#", async (...perms) => {
  const fg = await createFG(); const g = await group();
  const res = await patch(fg.slug, { forecast_group_change: { current: null, next: assignment(g.id, 1) } }, perms);
  expect(res.status).toBe(403); expect((await param(fg.slug)).forecast_group_id).toBeNull(); expect(await version(g.id)).toBe(1);
 });
 test("every present null/no-op change requires grouping permissions; ordinary edit remains authorized", async () => {
  const fg = await createFG();
  expect((await patch(fg.slug, { forecast_group_change: { current: null, next: null } }, ["inventory:fg:write"])).status).toBe(403);
  expect((await patch(fg.slug, { name: "Ordinary edit" }, ["inventory:fg:write"])).status).toBe(200);
 });
 test("401 without authentication", async () => {
  const fg = await createFG(); expect((await patch(fg.slug, { forecast_group_change: { current: null, next: null } }, null)).status).toBe(401);
 });
 test("200 system bypass, canonical serialized response, masking and UPDATE activity", async () => {
  const fg = await createFG(); const g = await group();
  const res = await patch(fg.slug, { forecast_group_change: { current: null, next: assignment(g.id, 1) } }, [], true);
  expect(res.status).toBe(200); const envelope = await res.json(); expect(ResponseFGSchema.safeParse(envelope.data).success).toBe(true); expect(envelope.data.forecast_group.id).toBe(g.id);
  const masked = await patch(fg.slug, { name: "Masked" }); const maskedBody = await masked.json(); expect(maskedBody.data.forecast_param).toBeNull();
  expect(await prisma.loggingActivity.count({ where: { email: actor, activity: "UPDATE" } })).toBe(2);
 });
 test("422 rejects legacy grouping and malformed changes; 404 absent FG", async () => {
  const fg = await createFG(); const g = await group();
  for (const body of [{ forecast_group: assignment(g.id, 1) }, { forecast_group_change: null }, { forecast_group_change: { next: null } }, { forecast_group_change: { current: null, next: assignment(g.id, 0) } }]) expect((await patch(fg.slug, body)).status).toBe(422);
  expect((await patch("missing-fg", { forecast_group_change: { current: null, next: null } })).status).toBe(404);
 });
 test("409 stale aggregate or membership and 400 business path leave product and logs unchanged", async () => {
  const fg = await createFG(); const g = await group();
  expect((await patch(fg.slug, { name: "Rejected", forecast_group_change: { current: null, next: assignment(g.id, 9) } })).status).toBe(409);
  expect((await patch(fg.slug, { forecast_group_change: { current: { id: g.id, version: 1 }, next: null } })).status).toBe(409);
  const res = await patch(fg.slug, { status: "DISCONTINUE", forecast_group_change: { current: null, next: assignment(g.id, 1) } }); expect(res.status).toBe(400);
  const body = await res.json(); expect(JSON.stringify(body)).toContain("forecast_group_change");
  expect(await version(g.id)).toBe(1); expect(await prisma.loggingActivity.count({ where: { email: actor, activity: "UPDATE" } })).toBe(0);
 });
});
