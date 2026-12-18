import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import { lockItemsInOrder } from "../../../lib/recipe-write.js";
import { updateItem } from "../../../modules/application/item/item.service.js";
import { lockOpenProjection } from "../../../modules/application/prodev/internal/prodev.lock.shared.js";
import * as finishService from "../../../modules/application/prodev/projection/finish.service.js";
import * as projectionService from "../../../modules/application/prodev/projection/projection.service.js";
import * as forecastService from "../../../modules/application/prodev/forecast/forecast.service.js";
import * as recommendationService from "../../../modules/application/prodev/recommendation/recommendation.service.js";
import * as workOrderService from "../../../modules/application/prodev/work-order/work-order.service.js";
import { ResponseProdevFinishSchema } from "../../../modules/application/prodev/projection/finish.schema.js";
import { ACTOR, PRDV, cleanupProdev, createRmItem, pinSalesHistoryMonths } from "../prodev.fixtures.js";
import { LAUNCH, UNKNOWN_ID, createProdevWorkOrder, seedProjection, setForecast } from "../prodev.seed.js";
import { createLegacyFg, legacyFgStatus } from "../../production/legacy-rows.fixture.js";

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
const WAIT_MS = 300;

async function seed() {
  const component = await createRmItem("fin1");
  const { projection, members } = await seedProjection("Fin", [
    { key: "FIN1", bom: [{ component, quantity: 1 }] },
    { key: "FIN2", bom: [{ component, quantity: 1 }] },
  ]);
  return { component, projection, members };
}

const statusOf = async (itemIds: string[]) =>
  (await prisma.item.findMany({ where: { id: { in: itemIds } }, select: { status: true } })).map((item) => item.status);

const upsertDraft = (projectionId: string, itemId: string) =>
  workOrderService.upsert(projectionId, {
    idempotency_key: randomUUID(),
    rows: [{ item_id: itemId, month: LAUNCH.month, year: LAUNCH.year, quantity: 5, expected_work_order_id: null, expected_version: null }],
  }, { id: randomUUID(), email: ACTOR });

describe("finish (BR15)", () => {
  test("AC21: member items become ACTIVE, the Projection FINISHED with the audit, and the version rises", async () => {
    const { projection, members } = await seed();

    const result = ResponseProdevFinishSchema.parse(await finishService.finish(projection.id, LEAD));

    expect(result).toMatchObject({ id: projection.id, status: "FINISHED", version: projection.version + 1, member_count: 2, finished_by: LEAD });
    expect(await statusOf(members.map((item) => item.id))).toEqual(["ACTIVE", "ACTIVE"]);
    const row = await prisma.prodevProjection.findUniqueOrThrow({ where: { id: projection.id } });
    expect(row).toMatchObject({ status: "FINISHED", finished_by: LEAD });
    expect(row.finished_at).not.toBeNull();
  });

  test("AC21: a second call returns 409 and changes nothing", async () => {
    const { projection } = await seed();
    await finishService.finish(projection.id, LEAD);
    const before = await prisma.prodevProjection.findUniqueOrThrow({ where: { id: projection.id } });

    await expect(finishService.finish(projection.id, "other@test.local")).rejects.toMatchObject({ statusCode: 409 });

    const after = await prisma.prodevProjection.findUniqueOrThrow({ where: { id: projection.id } });
    expect(after.version).toBe(before.version);
    expect(after.finished_by).toBe(LEAD);
  });

  test("AC21: a DRAFT Prodev Work Order returns 409 and every member stays NEW_LAUNCHING", async () => {
    const { component, projection, members } = await seed();
    await createProdevWorkOrder({ itemId: component.id, projectionId: projection.id, quantity: 5 });

    await expect(finishService.finish(projection.id, LEAD)).rejects.toMatchObject({ statusCode: 409 });

    expect(await statusOf(members.map((item) => item.id))).toEqual(["NEW_LAUNCHING", "NEW_LAUNCHING"]);
    expect((await prisma.prodevProjection.findUniqueOrThrow({ where: { id: projection.id } })).status).toBe("OPEN");
  });

  test("finish is allowed after the draft is discarded, and with an APPROVED Work Order", async () => {
    const { component, projection } = await seed();
    const draft = await createProdevWorkOrder({ itemId: component.id, projectionId: projection.id, quantity: 5 });
    await workOrderService.discard(projection.id, { rows: [{ work_order_id: draft.id, expected_version: 1 }] }, ACTOR);
    await createProdevWorkOrder({ itemId: component.id, projectionId: projection.id, quantity: 5, status: "APPROVED", month: 8 });

    expect((await finishService.finish(projection.id, LEAD)).status).toBe("FINISHED");
  });

  test("returns 404 for an unknown Projection", async () => {
    await expect(finishService.finish(UNKNOWN_ID, LEAD)).rejects.toMatchObject({ statusCode: 404 });
  });

  test("AC28: an old Projection (members with fg_id only) returns 404 and keeps its status", async () => {
    const group = await prisma.forecastGroup.create({ data: { name: `${PRDV} Old Fin`, name_key: `${PRDV} OLD FIN`, created_by: ACTOR } });
    const reference = await prisma.forecastGroup.create({ data: { name: `${PRDV} Old Fin Ref`, name_key: `${PRDV} OLD FIN REF`, created_by: ACTOR } });
    // Guards the old-row filter (`item_id IS NOT NULL`, kept until S12d).
    const fg = await createLegacyFg("OLDFIN", { status: "NEW_LAUNCHING" });
    const projection = await prisma.prodevProjection.create({
      data: {
        forecast_group_id: group.id, reference_group_id: reference.id, launch_month: LAUNCH.month, launch_year: LAUNCH.year, horizon: 3, created_by: ACTOR,
        members: { create: { fg_id: fg.id, reference_fg_id: fg.id, fg_created: false } },
      },
    });

    await expect(finishService.finish(projection.id, LEAD)).rejects.toMatchObject({ statusCode: 404 });

    expect((await prisma.prodevProjection.findUniqueOrThrow({ where: { id: projection.id } })).status).toBe("OPEN");
    expect(await legacyFgStatus(fg.id)).toBe("NEW_LAUNCHING");
  });

  test("AB2: two parallel finishes give one success and one 409, and the members change once", async () => {
    const { projection, members } = await seed();

    const results = await Promise.allSettled([finishService.finish(projection.id, LEAD), finishService.finish(projection.id, LEAD)]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
    expect(rejected?.reason).toMatchObject({ statusCode: 409 });
    expect(await statusOf(members.map((item) => item.id))).toEqual(["ACTIVE", "ACTIVE"]);
    expect((await prisma.prodevProjection.findUniqueOrThrow({ where: { id: projection.id } })).version).toBe(projection.version + 1);
  });

  test("AB10: finish and a new draft in parallel: one wins, the other gets 409, never a FINISHED Projection with a DRAFT", async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const component = await createRmItem(`fin-race${attempt}`);
      const { projection } = await seedProjection(`FinRace${attempt}`, [{ key: `FINR${attempt}`, bom: [{ component, quantity: 1 }] }]);

      const [finished, drafted] = await Promise.allSettled([finishService.finish(projection.id, LEAD), upsertDraft(projection.id, component.id)]);

      const row = await prisma.prodevProjection.findUniqueOrThrow({ where: { id: projection.id } });
      const drafts = await prisma.rMWorkOrder.count({ where: { prodev_projection_id: projection.id, status: "DRAFT" } });
      expect([finished.status, drafted.status].filter((status) => status === "fulfilled")).toHaveLength(1);
      const loser = finished.status === "rejected" ? finished : drafted;
      expect((loser as PromiseRejectedResult).reason).toMatchObject({ statusCode: 409 });
      expect(drafts).toBe(row.status === "FINISHED" ? 0 : 1);
    }
  });
});

// AB6 (N7, rule 11): the finish locks the Projection, then the member items (BR20). A member status edit locks the item row
// first. Each test holds the first lock in one transaction, starts the other writer, asserts that it waits, then releases.
describe("AB6: finish against a member status edit (held-lock)", () => {
  function hold(take: (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => Promise<void>) {
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let held!: () => void;
    const heldSignal = new Promise<void>((resolve) => { held = resolve; });
    const done = prisma.$transaction(async (tx) => {
      await take(tx);
      held();
      await released;
    }, { maxWait: 10_000, timeout: 30_000 });
    return { release, done, held: heldSignal };
  }

  const outcomeOf = <T>(promise: Promise<T>) => promise.then(() => "done", (error: { statusCode?: number }) => `failed:${error.statusCode ?? "?"}`);

  async function expectWaitsThenRelease(outcome: Promise<string>, holder: ReturnType<typeof hold>): Promise<void> {
    try {
      expect(await Promise.race([outcome, Bun.sleep(WAIT_MS).then(() => "blocked")])).toBe("blocked");
    } finally {
      holder.release();
      await holder.done;
    }
  }

  test("a member status edit that holds the item row blocks the finish until commit; the finish then sees the final state", async () => {
    const { projection, members } = await seed();
    const holder = hold(async (tx) => {
      await lockItemsInOrder(tx, [members[0]!.id]);
    });
    await holder.held;

    const outcome = outcomeOf(finishService.finish(projection.id, LEAD));
    await expectWaitsThenRelease(outcome, holder);

    expect(await outcome).toBe("done");
    expect(await statusOf(members.map((item) => item.id))).toEqual(["ACTIVE", "ACTIVE"]);
  });

  test("a finish that holds the Projection and member locks blocks a member status edit until commit", async () => {
    const { projection, members } = await seed();
    const holder = hold(async (tx) => {
      await lockOpenProjection(tx, projection.id);
      await lockItemsInOrder(tx, members.map((item) => item.id));
    });
    await holder.held;
    const member = members[0]!;

    const outcome = outcomeOf(updateItem({
      type: "FG", id: member.id,
      data: { name: member.name, category: `${PRDV}-CAT`, unit: `${PRDV}-UNIT`, size: 100, gender: "UNISEX", status: "ACTIVE", version: member.version },
    }, ACTOR));
    await expectWaitsThenRelease(outcome, holder);

    // After the lock the edit sees the final state. T12 adds the member guard (409); before it the edit is allowed.
    expect(["done", "failed:409"]).toContain(await outcome);
  });

  test("a finish and a member status edit that run together both settle, with no deadlock and one final status", async () => {
    const { projection, members } = await seed();
    const member = members[0]!;

    const results = await Promise.allSettled([
      finishService.finish(projection.id, LEAD),
      updateItem({
        type: "FG", id: member.id,
        data: { name: member.name, category: `${PRDV}-CAT`, unit: `${PRDV}-UNIT`, size: 100, gender: "UNISEX", status: "ACTIVE", version: member.version },
      }, ACTOR),
    ]);

    for (const result of results) {
      if (result.status === "rejected") {
        const reason = result.reason as { code?: string; message?: string };
        expect(`${reason.code ?? ""} ${reason.message ?? ""}`).not.toMatch(/40P01|deadlock/i);
      }
    }
    expect((await prisma.prodevProjection.findUniqueOrThrow({ where: { id: projection.id } })).status).toBe("FINISHED");
    expect(await statusOf(members.map((item) => item.id))).toEqual(["ACTIVE", "ACTIVE"]);
  });
});

describe("every Prodev write on a FINISHED Projection returns 409", () => {
  test("edit, delete, run, adjust, corrections, upsert, discard, finish", async () => {
    const { component, projection, members } = await seed();
    await setForecast(projection.id, members[0]!.id, [10, 10, 10], 1);
    const draft = await createProdevWorkOrder({ itemId: component.id, projectionId: projection.id, quantity: 5 });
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
      members: detail.members!.map((member) => ({ item_id: member.item_id, reference_item_id: member.reference_item_id, bom: [] })),
    }, ACTOR)).rejects.toMatchObject(conflict);
    await expect(projectionService.destroy(projection.id, ACTOR)).rejects.toMatchObject(conflict);
    await expect(forecastService.run(projection.id, {})).rejects.toMatchObject(conflict);
    await expect(forecastService.adjust(projection.id, {
      item_id: members[0]!.id, month: LAUNCH.month, year: LAUNCH.year, final_forecast: 1, version: 1,
    }, ACTOR)).rejects.toMatchObject(conflict);
    await expect(recommendationService.setCorrections(projection.id, { rows: [{ item_id: component.id, quantity: 1, version: 0 }] }, ACTOR))
      .rejects.toMatchObject(conflict);
    await expect(upsertDraft(projection.id, component.id)).rejects.toMatchObject(conflict);
    await expect(workOrderService.discard(projection.id, { rows: [{ work_order_id: draft.id, expected_version: 1 }] }, ACTOR))
      .rejects.toMatchObject(conflict);
    await expect(finishService.finish(projection.id, LEAD)).rejects.toMatchObject(conflict);
  });
});
