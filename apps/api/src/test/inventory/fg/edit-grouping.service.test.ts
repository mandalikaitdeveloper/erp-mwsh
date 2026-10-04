import { beforeEach, afterAll, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as service from "../../../modules/application/inventory/fg/fg.service.js";
import { actor, prefix, cleanup, group, assignment, createFG, param, version } from "./edit-grouping.fixture.js";
import type { RequestFGGroupingChangeDTO } from "@erp/shared/inventory/fg/grouping/grouping.schema";
import type { RequestFGDTO } from "@erp/shared/inventory/fg/fg.schema";
beforeEach(cleanup); afterAll(cleanup);
const edit = (slug: string, change: RequestFGGroupingChangeDTO, fields: Partial<RequestFGDTO> = {}) => service.update(slug, { ...fields, forecast_group_change: change }, actor);
describe("Edit FG grouping atomic mutation", () => {
 test("missing-param concurrent attachments to different targets keep only winning membership", async () => {
  const a = await group(); const b = await group("b"); const fg = await createFG(); const p = await param(fg.slug);
  await prisma.finishGoodForecastParam.delete({ where: { fg_id: p.fg_id } });
  const results = await Promise.allSettled([a,b].map(g => edit(fg.slug, { current: null, next: assignment(g.id, 1) }, { name: g.name, distribution_percentage: 38 })));
  expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
  const loser = results.find(r => r.status === "rejected"); expect(loser?.status === "rejected" ? loser.reason.statusCode : null).toBe(409);
  const saved = await param(fg.slug); expect([a.id,b.id]).toContain(saved.forecast_group_id ?? ""); expect(Number(saved.reference_distribution_percentage)).toBe(38);
  expect((await version(a.id)) + (await version(b.id))).toBe(3); expect(await prisma.forecastConfigHistory.count({ where: { actor_email: actor } })).toBe(1);
 });
 test("history retains old FG label/version in before and new label in after", async () => {
  const g = await group(); const fg = await createFG("a", assignment(g.id, 1));
  await edit(fg.slug, { current: { id: g.id, version: 2 }, next: assignment(g.id, 2, "INDEPENDENT") }, { name: "Renamed FG" });
  const history = await prisma.forecastConfigHistory.findFirstOrThrow({ where: { actor_email: actor, reason: { contains: "Edit FG" } } });
  expect(history.before).toHaveProperty("version", 2); expect(history.before).toHaveProperty("members.0.fg_name", fg.name);
  expect(history.after).toHaveProperty("version", 3); expect(history.after).toHaveProperty("members.0.fg_name", "Renamed FG");
 });
 test("missing target has grouping field path and deleted additions are ineligible", async () => {
  const fg = await createFG(); const g = await group();
  await expect(edit(fg.slug, { current: null, next: assignment("10000000-0000-4000-8000-000000000099", 1) })).rejects.toHaveProperty("details", expect.arrayContaining([expect.objectContaining({ path: ["forecast_group_change", "next", "id"] })]));
  await prisma.finishGood.update({ where: { slug: fg.slug }, data: { deleted_at: new Date() } });
  await expect(edit(fg.slug, { current: null, next: assignment(g.id, 1) })).rejects.toHaveProperty("statusCode", 400);
  expect(await version(g.id)).toBe(1);
 });
 test("explicit same-group no-op increments once and records UPDATE history", async () => {
  const g = await group(); const fg = await createFG("a", assignment(g.id, 1));
  await edit(fg.slug, { current: { id: g.id, version: 2 }, next: assignment(g.id, 2) });
  expect(await version(g.id)).toBe(3); expect(await prisma.forecastConfigHistory.count({ where: { actor_email: actor, reason: { contains: "Edit FG" } } })).toBe(1);
 });

 test("attach initializes reference from effective EDAR and writes canonical history", async () => {
  const g = await group(); const fg = await createFG();
  const response = await edit(fg.slug, { current: null, next: assignment(g.id, 1) }, { distribution_percentage: 37 });
  expect(response.forecast_group?.id).toBe(g.id);
  expect(Number((await param(fg.slug)).reference_distribution_percentage)).toBe(37);
  expect(await version(g.id)).toBe(2);
  const h = await prisma.forecastConfigHistory.findFirstOrThrow({ where: { actor_email: actor, group_id: g.id } });
  expect(h.before).toHaveProperty("version", 1); expect(h.after).toHaveProperty("version", 2);
  expect(h.reason ?? "").toContain("Edit FG"); expect(h.action).toBe("UPDATE");
 });
 test("same-group role and source edit preserves every other member and numeric ACUAN", async () => {
  const g = await group(); const source = await createFG("source", assignment(g.id, 1)); const fg = await createFG("member", assignment(g.id, 2));
  const before = await param(source.slug);
  await edit(fg.slug, { current: { id: g.id, version: 3 }, next: assignment(g.id, 3, "MIRROR", source.slug) }, { distribution_percentage: 41, safety_percentage: 11 });
  expect(await param(source.slug)).toEqual(before);
  const changed = await param(fg.slug); expect(changed.mirror_source_fg_id).toBe(before.fg_id); expect(changed.forecast_role).toBe("MIRROR");
  expect(Number(changed.reference_distribution_percentage)).toBe(25); expect(Number(changed.distribution_percentage)).toBe(41); expect(Number(changed.safety_percentage)).toBe(11);
  expect(await version(g.id)).toBe(4);
 });
 test("move locks both groups once and detach clears only grouping metadata", async () => {
  const a = await group(); const b = await group("b"); const fg = await createFG("a", assignment(a.id, 1));
  await edit(fg.slug, { current: { id: a.id, version: 2 }, next: assignment(b.id, 1, "FULL_ATOM") });
  expect(await version(a.id)).toBe(3); expect(await version(b.id)).toBe(2);
  expect(await prisma.forecastConfigHistory.count({ where: { actor_email: actor } })).toBe(3);
  const before = await param(fg.slug);
  await edit(fg.slug, { current: { id: b.id, version: 2 }, next: null });
  const after = await param(fg.slug);
  expect(after.forecast_group_id).toBeNull(); expect(after.forecast_role).toBeNull(); expect(after.mirror_source_fg_id).toBeNull();
  expect(after.reference_distribution_percentage).toEqual(before.reference_distribution_percentage); expect(after.distribution_percentage).toEqual(before.distribution_percentage); expect(after.safety_percentage).toEqual(before.safety_percentage);
 });
 test("omitted grouping and legacy service field preserve membership and version", async () => {
  const g = await group(); const fg = await createFG("a", assignment(g.id, 1)); const before = await param(fg.slug);
  await service.update(fg.slug, { name: "Ordinary Edit", forecast_group: assignment(g.id, 999) }, actor);
  expect(await param(fg.slug)).toEqual(before); expect(await version(g.id)).toBe(2);
 });
 test("stale version rolls back product/master/param/version/history", async () => {
  const g = await group(); const fg = await createFG(); const before = await param(fg.slug);
  await expect(edit(fg.slug, { current: null, next: assignment(g.id, 9) }, { name: "Rejected", category: `${prefix}rollback`, distribution_percentage: 90 })).rejects.toHaveProperty("statusCode", 409);
  expect((await service.detail(fg.slug)).name).toBe(fg.name); expect(await param(fg.slug)).toEqual(before); expect(await version(g.id)).toBe(1);
  expect(await prisma.finishGoodCategory.count({ where: { name: `${prefix}rollback` } })).toBe(0); expect(await prisma.forecastConfigHistory.count({ where: { actor_email: actor } })).toBe(0);
 });
 test("membership mismatch returns 409, missing FG returns 404", async () => {
  const g = await group(); const fg = await createFG("a", assignment(g.id, 1));
  await expect(edit(fg.slug, { current: null, next: null })).rejects.toHaveProperty("statusCode", 409);
  await expect(edit("missing-fg", { current: null, next: assignment(g.id, 2) })).rejects.toHaveProperty("statusCode", 404);
  expect(await version(g.id)).toBe(2);
 });
 test("concurrent same-FG/same-group version allows exactly one change", async () => {
  const g = await group(); const fg = await createFG();
  const results = await Promise.allSettled([1, 2].map(() => edit(fg.slug, { current: null, next: assignment(g.id, 1) })));
  expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1); expect(results.filter(r => r.status === "rejected")).toHaveLength(1);
  const loser = results.find(r => r.status === "rejected"); expect(loser?.status === "rejected" ? loser.reason.statusCode : null).toBe(409);
  expect(await version(g.id)).toBe(2); expect(await prisma.forecastConfigHistory.count({ where: { actor_email: actor } })).toBe(1);
 });
 test("concurrent null membership to different targets fences membership and rolls back loser", async () => {
  const a = await group(); const b = await group("b"); const fg = await createFG();
  const results = await Promise.allSettled([a,b].map(g => edit(fg.slug, { current: null, next: assignment(g.id, 1) }, { name: g.name })));
  expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
  const loser = results.find(r => r.status === "rejected"); expect(loser?.status === "rejected" ? loser.reason.statusCode : null).toBe(409);
  expect((await version(a.id)) + (await version(b.id))).toBe(3); expect(await prisma.forecastConfigHistory.count({ where: { actor_email: actor } })).toBe(1);
  const saved = await param(fg.slug); expect((await service.detail(fg.slug)).name).toBe(saved.forecast_group_id === a.id ? a.name : b.name);
 });
 test("rejects self/cross-group mirror, cycle, and source move/detach", async () => {
  const g = await group(); const b = await group("b"); const source = await createFG("source", assignment(g.id, 1)); const mirror = await createFG("mirror", assignment(g.id, 2, "MIRROR", source.slug));
  for (const next of [assignment(g.id, 3, "MIRROR", source.slug), assignment(g.id, 3, "MIRROR", mirror.slug), assignment(b.id, 1), null]) {
   await expect(edit(source.slug, { current: { id: g.id, version: 3 }, next })).rejects.toHaveProperty("statusCode", 400);
  }
  await expect(edit(mirror.slug, { current: { id: g.id, version: 3 }, next: assignment(b.id, 1, "MIRROR", source.slug) })).rejects.toHaveProperty("statusCode", 400);
  expect(await version(g.id)).toBe(3); expect(await version(b.id)).toBe(1);
 });
 test("eligibility uses effective updated status; existing member may remain inactive", async () => {
  const g = await group(); const b = await group("b"); const fg = await createFG();
  await expect(edit(fg.slug, { current: null, next: assignment(g.id, 1) }, { status: "PENDING" })).rejects.toHaveProperty("statusCode", 400);
  await edit(fg.slug, { current: null, next: assignment(g.id, 1) });
  await edit(fg.slug, { current: { id: g.id, version: 2 }, next: assignment(g.id, 2) }, { status: "PENDING" });
  await expect(edit(fg.slug, { current: { id: g.id, version: 3 }, next: assignment(b.id, 1) })).rejects.toHaveProperty("statusCode", 400);
  await edit(fg.slug, { current: { id: g.id, version: 3 }, next: assignment(b.id, 1) }, { status: "FAVOURITE" });
  expect((await param(fg.slug)).forecast_group_id).toBe(b.id);
 });
 test("missing forecast param supports attach and null no-op without unsafe overwrite", async () => {
  const g = await group(); const fg = await createFG(); const p = await param(fg.slug); await prisma.finishGoodForecastParam.delete({ where: { fg_id: p.fg_id } });
  await edit(fg.slug, { current: null, next: assignment(g.id, 1) }); expect((await param(fg.slug)).forecast_group_id).toBe(g.id);
  const other = await createFG("other"); const q = await param(other.slug); await prisma.finishGoodForecastParam.delete({ where: { fg_id: q.fg_id } });
  await edit(other.slug, { current: null, next: null }); expect((await param(other.slug)).forecast_group_id).toBeNull();
 });
 test("business validation after group locks rolls back product and all aggregates", async () => {
  const g = await group(); const fg = await createFG();
  await expect(edit(fg.slug, { current: null, next: assignment(g.id, 1, "MIRROR", fg.slug) }, { name: "Must Roll Back", category: `${prefix}rollback`, distribution_percentage: 71 })).rejects.toHaveProperty("details", expect.arrayContaining([expect.objectContaining({ path: ["forecast_group_change", "next", "mirror_source_fg_slug"] })]));
  expect((await service.detail(fg.slug)).name).toBe(fg.name); expect(Number((await param(fg.slug)).distribution_percentage)).toBe(25); expect(await version(g.id)).toBe(1);
  expect(await prisma.forecastConfigHistory.count({ where: { actor_email: actor } })).toBe(0);
 });
});
