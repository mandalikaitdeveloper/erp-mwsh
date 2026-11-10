import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import * as finishService from "../../../modules/application/prodev/projection/finish.service.js";
import * as projectionService from "../../../modules/application/prodev/projection/projection.service.js";
import * as forecastService from "../../../modules/application/prodev/forecast/forecast.service.js";
import * as recommendationService from "../../../modules/application/prodev/recommendation/recommendation.service.js";
import * as workOrderService from "../../../modules/application/prodev/work-order/work-order.service.js";
import { ResponseProdevFinishSchema } from "../../../modules/application/prodev/projection/finish.schema.js";
import { ACTOR, cleanupProdev, createRm, pinSalesHistoryMonths } from "../prodev.fixtures.js";
import { LAUNCH, UNKNOWN_ID, createProdevWorkOrder, seedProjection, setForecast } from "../prodev.seed.js";

let restoreSetting: () => Promise<void>;
beforeAll(async () => {
  restoreSetting = await pinSalesHistoryMonths(3);
});
afterAll(async () => {
  await cleanupProdev();
  await restoreSetting();
});
beforeEach(cleanupProdev);
afterEach(cleanupProdev);

const LEAD = "lead@test.local";

async function seed() {
  const rm = await createRm("fin1");
  const { projection, members } = await seedProjection("Fin", [
    { key: "FIN1", bom: [{ rm, quantity: 1 }] },
    { key: "FIN2", bom: [{ rm, quantity: 1 }] },
  ]);
  return { rm, projection, members };
}

const statusOf = async (fgIds: string[]) =>
  (await prisma.finishGood.findMany({ where: { id: { in: fgIds } }, select: { status: true } })).map((fg) => fg.status);

const upsertDraft = (projectionId: string, rmSlug: string) =>
  workOrderService.upsert(projectionId, {
    idempotency_key: randomUUID(),
    rows: [{ rm_slug: rmSlug, month: LAUNCH.month, year: LAUNCH.year, quantity: 5, expected_work_order_id: null, expected_version: null }],
  }, { id: randomUUID(), email: ACTOR });

describe("finish", () => {
  test("AC8: members become ACTIVE, the Projection FINISHED with the audit, and the version rises", async () => {
    const { projection, members } = await seed();

    const result = ResponseProdevFinishSchema.parse(await finishService.finish(projection.id, LEAD));

    expect(result).toMatchObject({ id: projection.id, status: "FINISHED", version: projection.version + 1, member_count: 2, finished_by: LEAD });
    expect(await statusOf(members.map((fg) => fg.id))).toEqual(["ACTIVE", "ACTIVE"]);
    const row = await prisma.prodevProjection.findUniqueOrThrow({ where: { id: projection.id } });
    expect(row).toMatchObject({ status: "FINISHED", finished_by: LEAD });
    expect(row.finished_at).not.toBeNull();
  });

  test("BR13: a second call returns 409 and changes nothing", async () => {
    const { projection } = await seed();
    await finishService.finish(projection.id, LEAD);
    const before = await prisma.prodevProjection.findUniqueOrThrow({ where: { id: projection.id } });

    await expect(finishService.finish(projection.id, "other@test.local")).rejects.toMatchObject({ statusCode: 409 });

    const after = await prisma.prodevProjection.findUniqueOrThrow({ where: { id: projection.id } });
    expect(after.version).toBe(before.version);
    expect(after.finished_by).toBe(LEAD);
  });

  test("BR13: a DRAFT Prodev Work Order returns 409 and every member stays NEW_LAUNCHING", async () => {
    const { rm, projection, members } = await seed();
    await createProdevWorkOrder({ rmId: rm.id, projectionId: projection.id, quantity: 5 });

    await expect(finishService.finish(projection.id, LEAD)).rejects.toMatchObject({ statusCode: 409 });

    expect(await statusOf(members.map((fg) => fg.id))).toEqual(["NEW_LAUNCHING", "NEW_LAUNCHING"]);
    expect((await prisma.prodevProjection.findUniqueOrThrow({ where: { id: projection.id } })).status).toBe("OPEN");
  });

  test("AC16: finish is allowed after the draft is discarded, and with an APPROVED Work Order", async () => {
    const { rm, projection } = await seed();
    const draft = await createProdevWorkOrder({ rmId: rm.id, projectionId: projection.id, quantity: 5 });
    await workOrderService.discard(projection.id, { rows: [{ work_order_id: draft.id, expected_version: 1 }] }, ACTOR);
    await createProdevWorkOrder({ rmId: rm.id, projectionId: projection.id, quantity: 5, status: "APPROVED", month: 8 });

    expect((await finishService.finish(projection.id, LEAD)).status).toBe("FINISHED");
  });

  test("returns 404 for an unknown Projection", async () => {
    await expect(finishService.finish(UNKNOWN_ID, LEAD)).rejects.toMatchObject({ statusCode: 404 });
  });

  test("AB2: two parallel finishes give one success and one 409, and the members change once", async () => {
    const { projection, members } = await seed();

    const results = await Promise.allSettled([finishService.finish(projection.id, LEAD), finishService.finish(projection.id, LEAD)]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
    expect(rejected?.reason).toMatchObject({ statusCode: 409 });
    expect(await statusOf(members.map((fg) => fg.id))).toEqual(["ACTIVE", "ACTIVE"]);
    expect((await prisma.prodevProjection.findUniqueOrThrow({ where: { id: projection.id } })).version).toBe(projection.version + 1);
  });

  test("AB10: finish and a new draft in parallel: one wins, the other gets 409, never a FINISHED Projection with a DRAFT", async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const rm = await createRm(`fin-race${attempt}`);
      const { projection } = await seedProjection(`FinRace${attempt}`, [{ key: `FINR${attempt}`, bom: [{ rm, quantity: 1 }] }]);

      const [finished, drafted] = await Promise.allSettled([finishService.finish(projection.id, LEAD), upsertDraft(projection.id, rm.slug)]);

      const row = await prisma.prodevProjection.findUniqueOrThrow({ where: { id: projection.id } });
      const drafts = await prisma.rMWorkOrder.count({ where: { prodev_projection_id: projection.id, status: "DRAFT" } });
      expect([finished.status, drafted.status].filter((status) => status === "fulfilled")).toHaveLength(1);
      const loser = finished.status === "rejected" ? finished : drafted;
      expect((loser as PromiseRejectedResult).reason).toMatchObject({ statusCode: 409 });
      expect(drafts).toBe(row.status === "FINISHED" ? 0 : 1);
    }
  });
});

describe("BR16: every Prodev write on a FINISHED Projection returns 409", () => {
  test("edit, delete, run, adjust, corrections, upsert, discard, finish", async () => {
    const { rm, projection, members } = await seed();
    await setForecast(projection.id, members[0]!.id, [10, 10, 10], 1);
    const draft = await createProdevWorkOrder({ rmId: rm.id, projectionId: projection.id, quantity: 5 });
    await workOrderService.discard(projection.id, { rows: [{ work_order_id: draft.id, expected_version: 1 }] }, ACTOR);
    await finishService.finish(projection.id, LEAD);
    const detail = await projectionService.detail(projection.id);
    const conflict = { statusCode: 409 };

    await expect(projectionService.update(projection.id, {
      version: detail.version,
      group: { mode: "ADOPT", group_id: detail.group_id, gender: "UNISEX" },
      reference_group_id: detail.reference_group_id,
      launch_month: detail.launch_month,
      launch_year: detail.launch_year,
      horizon: detail.horizon,
      members: detail.members!.map((member) => ({ fg_slug: member.fg_slug, reference_fg_slug: member.reference_fg_slug, bom: [] })),
    }, ACTOR)).rejects.toMatchObject(conflict);
    await expect(projectionService.destroy(projection.id, ACTOR)).rejects.toMatchObject(conflict);
    await expect(forecastService.run(projection.id, {})).rejects.toMatchObject(conflict);
    await expect(forecastService.adjust(projection.id, {
      fg_slug: members[0]!.slug, month: LAUNCH.month, year: LAUNCH.year, final_forecast: 1, version: 1,
    }, ACTOR)).rejects.toMatchObject(conflict);
    await expect(recommendationService.setCorrections(projection.id, { rows: [{ rm_slug: rm.slug, quantity: 1, version: 0 }] }, ACTOR))
      .rejects.toMatchObject(conflict);
    await expect(upsertDraft(projection.id, rm.slug)).rejects.toMatchObject(conflict);
    await expect(workOrderService.discard(projection.id, { rows: [{ work_order_id: draft.id, expected_version: 1 }] }, ACTOR))
      .rejects.toMatchObject(conflict);
    await expect(finishService.finish(projection.id, LEAD)).rejects.toMatchObject(conflict);
  });
});
