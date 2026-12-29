import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { ResponseRecommendationHistoryListSchema } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { runLegacyMove, reportOf, LegacyMoveActorError } from "../../../../scripts/recommendation-legacy-move.js";
import { computeRecommendationStates } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { unitKeyOf, type SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { markLegacyUnits } from "../../fixtures/recommendation-units.js";
import { statementsOf } from "../../fixtures/statements.js";
import { createCandidateItem, createOpenProjection, createPoLine, createProdevWo, createSupplier } from "../../purchase/po/candidates/prodev-source.fixture.js";
import { createItemRm, createSigner, createWorkOrder, deleteRm, releaseUnitsOf, type SignerFixture } from "../sign-off/sign-off.fixtures.js";
import { createFlowWorkOrder } from "../sign-off/recommendation-flow.fixtures.js";
import { BASE, KEY, cleanupT27, dataOf, get, tokenWith } from "./recommendation.fixtures.js";

// T15 (be-legacy): the release step `recommendation:legacy-move` (purchase-estimate flow.md → Move algorithm; README BR11-BR13,
// BR16, BR17; AC14, AC17, AC18, AC22; R2, R5, R6, R7; E3, E5, E6; D09). Periods are in 2048 and 2050-2100, far from other files.
const YEAR = 2048;
const FP_LOCAL = (month: number): SignOffUnit => ({ scope: "RM_GROUP", group: "FP_LOCAL", month, year: YEAR });
const FFO = (month: number): SignOffUnit => ({ scope: "RM_GROUP", group: "FFO", month, year: YEAR });
const DISCONTINUE = (month: number): SignOffUnit => ({ scope: "DISCONTINUE", month, year: YEAR });

let mover: SignerFixture;
const cleanup = async () => {
  await prisma.recommendationUnitEvent.deleteMany({ where: { event_type: "LEGACY_MOVED", actor_email: { endsWith: "@wosg.test" } } });
  await cleanupT27();
};
beforeEach(async () => {
  await cleanup();
  mover = await createSigner("Mover");
});
afterAll(cleanup);

const apply = (hooks = {}) => runLegacyMove(prisma, { actor: mover.email, apply: true }, hooks);

/** The five tables of flow.md → Checks, whole rows: a second run must leave every column equal (AC18, R6). */
const snapshotOfCheckedTables = async () => ({
  workOrders: await prisma.rMWorkOrder.findMany({ orderBy: { id: "asc" } }),
  allocations: await prisma.pOWorkOrderAllocation.findMany({ orderBy: { id: "asc" } }),
  purchaseOrders: await prisma.purchaseOrder.findMany({ orderBy: { id: "asc" } }),
  purchaseOrderItems: await prisma.purchaseOrderItem.findMany({ orderBy: { id: "asc" } }),
  signOffs: await prisma.recommendationSignOff.findMany({ orderBy: { id: "asc" } }),
});

/** FP Local November 2048: WO A 1,000 APPROVED, 400 on an ORDERED PO and 200 on a Draft PO (AC14, AC22). */
async function seedLegacyUnitWithPos() {
  const supplier = await createSupplier("mv1", "LOCAL");
  const item = await createCandidateItem("MV1", supplier.id);
  const workOrder = await createWorkOrder(item.id, 1000, { period: { month: 11, year: YEAR }, status: "APPROVED" });
  const ordered = await createPoLine({ key: "mv1-ordered", supplierId: supplier.id, currency: "IDR", itemId: item.id, allocations: [{ workOrderId: workOrder.id, qty: 400 }] });
  await prisma.purchaseOrder.update({ where: { id: ordered.po.id }, data: { status: "ORDERED" } });
  const draft = await createPoLine({ key: "mv1-draft", supplierId: supplier.id, currency: "IDR", itemId: item.id, allocations: [{ workOrderId: workOrder.id, qty: 200 }] });
  await releaseUnitsOf([workOrder.id]);
  return { item, workOrder, ordered, draft };
}

describe("released", () => {
  useApprovalRelease();

  test("AC14, AC17, AC22: an unfinished legacy unit becomes a DRAFT unit; sign-offs end, allocations and POs stay, the history shows one move", async () => {
    const { workOrder, ordered, draft } = await seedLegacyUnitWithPos();
    const unit = FP_LOCAL(11);
    const allocationsBefore = await prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: workOrder.id }, orderBy: { id: "asc" } });
    const draftPoBefore = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: draft.po.id }, include: { items: { orderBy: { id: "asc" } } } });
    const signOffsBefore = await prisma.recommendationSignOff.findMany({ where: { scope: "RM_GROUP", planning_group: "FP_LOCAL", month: 11, year: YEAR, ended_at: null } });
    expect(signOffsBefore.map((row) => row.role).sort()).toEqual(["APPROVER", "MAKER"]);
    const stepsSeen: number[] = [];

    const run = await apply({ onStep: (step: number) => { stepsSeen.push(step); } });

    expect(run.outcome).toBe("MOVED");
    expect(stepsSeen).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(run.moved_units).toEqual({ RM_GROUP: 1, PRODEV: 0, DISCONTINUE: 0 });
    expect(run.signoffs_ended).toBe(2);
    expect(run.work_orders_reset).toBe(1);

    // AC14: the unit is flow RECOMMENDATION at stage DRAFT; WO A is DRAFT with its approval columns cleared.
    const state = (await computeRecommendationStates(prisma, [unit])).get(unitKeyOf(unit));
    expect(state?.flow).toBe("RECOMMENDATION");
    expect(state?.approvalStage).toBe("DRAFT");
    expect(state?.maker).toBeNull();
    expect(state?.approver).toBeNull();
    const after = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: workOrder.id } });
    expect(after.status).toBe("DRAFT");
    expect([after.approved_by, after.approved_at, after.approved_by_name, after.approved_signature_id, after.exchange_rate_history_id]).toEqual([null, null, null, null, null]);
    expect(after.version).toBe(workOrder.version + 1);
    const resets = await prisma.rMWorkOrderChange.findMany({ where: { work_order_id: workOrder.id, type: "RESET" } });
    expect(resets).toHaveLength(1);
    expect(resets[0]).toMatchObject({ unit_scope: "RM_GROUP", unit_planning_group: "FP_LOCAL", created_by: mover.email });
    expect(await prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: workOrder.id }, orderBy: { id: "asc" } })).toEqual(allocationsBefore);
    expect(Number(allocationsBefore.find((row) => row.po_item_id === ordered.item.id)?.allocated_qty)).toBe(400);

    // AC17 and R5: the rows end with LEGACY_MOVED, stay in the table, and carry the actor; the legacy row holds moved_at.
    const ended = await prisma.recommendationSignOff.findMany({ where: { id: { in: signOffsBefore.map((row) => row.id) } } });
    expect(ended).toHaveLength(2);
    for (const row of ended) expect(row).toMatchObject({ end_reason: "LEGACY_MOVED", ended_by: mover.email, end_note: null });
    expect(ended.every((row) => row.ended_at !== null)).toBe(true);
    const legacy = await prisma.recommendationLegacyUnit.findFirstOrThrow({ where: { scope: "RM_GROUP", planning_group: "FP_LOCAL", month: 11, year: YEAR } });
    expect(legacy.moved_at).not.toBeNull();
    const events = await prisma.recommendationUnitEvent.findMany({ where: { event_type: "LEGACY_MOVED", year: YEAR } });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ scope: "RM_GROUP", planning_group: "FP_LOCAL", month: 11, actor_email: mover.email, sign_off_id: null, work_order_id: null, po_slug: null, note: null });

    const token = await tokenWith([KEY.read]);
    const res = await get(`${BASE}/unit/history?kind=RM_GROUP&key=FP_LOCAL&month=11&year=${YEAR}`, token);
    expect(res.status).toBe(200);
    const history = ResponseRecommendationHistoryListSchema.parse(await dataOf(res));
    const moved = history.items.filter((row) => row.event === "LEGACY_MOVED");
    expect(moved).toHaveLength(1);
    expect(moved[0]?.actor_name).toBe(mover.name);
    // No sign-off end row for the move: only the two signed rows show.
    expect(history.items.filter((row) => row.sign_off_id !== null).map((row) => row.event).sort()).toEqual(["APPROVED", "SUBMITTED"]);

    // AC22: the legacy Draft PO, its line, and its allocation stay equal field by field.
    const draftPoAfter = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: draft.po.id }, include: { items: { orderBy: { id: "asc" } } } });
    expect(draftPoAfter).toEqual(draftPoBefore);
    expect(draftPoAfter.status).toBe("DRAFT");
  });

  test("AC18: a second run answers NOTHING_TO_MOVE and changes no row of the five tables", async () => {
    await seedLegacyUnitWithPos();
    expect((await apply()).outcome).toBe("MOVED");
    const before = await snapshotOfCheckedTables();
    const eventsBefore = await prisma.recommendationUnitEvent.count({ where: { event_type: "LEGACY_MOVED" } });

    const second = await apply();

    expect(second.outcome).toBe("NOTHING_TO_MOVE");
    expect(second.moved_units).toEqual({ RM_GROUP: 0, PRODEV: 0, DISCONTINUE: 0 });
    expect(await snapshotOfCheckedTables()).toEqual(before);
    expect(await prisma.recommendationUnitEvent.count({ where: { event_type: "LEGACY_MOVED" } })).toBe(eventsBefore);
    expect(reportOf(second)).toContain("NOTHING_TO_MOVE");
  });

  test("R7, BR12: a finished legacy unit keeps moved_at null, its APPROVED WOs, and its active sign-offs", async () => {
    await seedLegacyUnitWithPos();
    const item = await createItemRm("FIN", "FFO");
    const finished = await createWorkOrder(item.id, 10, { period: { month: 11, year: YEAR }, status: "APPROVED" });
    const supplier = await createSupplier("mv-fin", "LOCAL");
    await createPoLine({ key: "mv-fin", supplierId: supplier.id, currency: "IDR", itemId: item.id, allocations: [{ workOrderId: finished.id, qty: 10 }] });
    await releaseUnitsOf([finished.id]);

    const run = await apply();

    expect(run.moved_units.RM_GROUP).toBe(1);
    expect(run.finished_kept).toBeGreaterThanOrEqual(1);
    const legacy = await prisma.recommendationLegacyUnit.findFirstOrThrow({ where: { scope: "RM_GROUP", planning_group: "FFO", month: 11, year: YEAR } });
    expect(legacy.moved_at).toBeNull();
    expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: finished.id } })).status).toBe("APPROVED");
    expect(await prisma.recommendationSignOff.count({ where: { scope: "RM_GROUP", planning_group: "FFO", month: 11, year: YEAR, ended_at: null } })).toBe(2);
    expect(await prisma.recommendationUnitEvent.count({ where: { event_type: "LEGACY_MOVED", planning_group: "FFO", year: YEAR } })).toBe(0);
  });

  test("dry run: answers DRY_RUN with the counts of --apply and stores nothing", async () => {
    await seedLegacyUnitWithPos();
    const before = await snapshotOfCheckedTables();

    const dry = await runLegacyMove(prisma, { actor: mover.email, apply: false });

    expect(dry.outcome).toBe("DRY_RUN");
    expect(dry.moved_units.RM_GROUP).toBe(1);
    expect(dry.signoffs_ended).toBe(2);
    expect(dry.work_orders_reset).toBe(1);
    expect(await snapshotOfCheckedTables()).toEqual(before);
    expect(await prisma.recommendationLegacyUnit.count({ where: { year: YEAR, moved_at: { not: null } } })).toBe(0);
    expect(await prisma.recommendationUnitEvent.count({ where: { event_type: "LEGACY_MOVED", year: YEAR } })).toBe(0);
    expect(await prisma.rMWorkOrderChange.count({ where: { type: "RESET", year: YEAR } })).toBe(0);

    const real = await apply();
    expect({ ...real, outcome: "DRY_RUN" }).toEqual({ ...dry, moved_at: real.moved_at });
  });

  test("E5: a Discontinue WO of an item in Trash is reset too", async () => {
    const item = await createItemRm("TRASH", "NONE");
    const workOrder = await createFlowWorkOrder({ itemId: item.id, quantity: 10, month: 3, year: YEAR, source: "DISCONTINUE", status: "APPROVED" });
    await markLegacyUnits([DISCONTINUE(3)]);
    await deleteRm(item.id);

    const run = await apply();

    expect(run.work_orders_reset).toBe(1);
    expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: workOrder.id } })).status).toBe("DRAFT");
  });

  test("E3: the report counts the moved units of a finalized RM period", async () => {
    const item = await createItemRm("FINAL", "FFO");
    const workOrder = await createWorkOrder(item.id, 10, { period: { month: 5, year: YEAR }, status: "APPROVED" });
    await releaseUnitsOf([workOrder.id]);
    await prisma.rMForecast.create({
      data: {
        item_id: item.id, item_type: "RM", month: 5, year: YEAR, status: "FINALIZED", base_forecast: 1, final_forecast: 1,
        forecast_for: new Date(Date.UTC(YEAR, 4, 1)), generated_in: new Date(Date.UTC(YEAR, 3, 1)),
      },
    });
    try {
      const run = await apply();
      expect(run.moved_units.RM_GROUP).toBe(1);
      expect(run.finalized_period_units).toBe(1);
      expect(reportOf(run)).toContain("finalized");
    } finally {
      await prisma.rMForecast.deleteMany({ where: { item_id: item.id } });
    }
  });

  test("E6: the report counts a moved Prodev unit whose Projection is not OPEN", async () => {
    const supplier = await createSupplier("mv-e6", "LOCAL");
    const item = await createCandidateItem("E6", supplier.id);
    const projection = await createOpenProjection("e6", item);
    await createProdevWo({ itemId: item.id, projectionId: projection.projectionId, quantity: 10, status: "APPROVED" });
    await prisma.prodevProjection.update({ where: { id: projection.projectionId }, data: { status: "FINISHED" } });

    const run = await apply();

    expect(run.moved_units.PRODEV).toBe(1);
    expect(run.prodev_not_open_units).toBe(1);
  });

  test("a guard count that does not match rolls back every write (step 10)", async () => {
    const { workOrder } = await seedLegacyUnitWithPos();
    const before = await snapshotOfCheckedTables();

    // A writer outside the run sets moved_at after the steps 7 to 9 wrote: the guarded UPDATE of step 10 matches no row.
    await expect(apply({
      onStep: async (step: number) => {
        if (step === 10) await prisma.recommendationLegacyUnit.updateMany({ where: { year: YEAR }, data: { moved_at: new Date() } });
      },
    })).rejects.toThrow();

    expect(await snapshotOfCheckedTables()).toEqual(before);
    expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: workOrder.id } })).status).toBe("APPROVED");
    expect(await prisma.recommendationUnitEvent.count({ where: { event_type: "LEGACY_MOVED", year: YEAR } })).toBe(0);
    expect(await prisma.rMWorkOrderChange.count({ where: { type: "RESET", year: YEAR } })).toBe(0);
  });

  test("a guard count that does not match rolls back every write (step 7)", async () => {
    const { workOrder } = await seedLegacyUnitWithPos();

    await expect(apply({
      onStep: async (step: number) => {
        if (step === 7) {
          const active = await prisma.recommendationSignOff.findFirstOrThrow({ where: { year: YEAR, ended_at: null, role: "MAKER" } });
          await prisma.recommendationSignOff.update({ where: { id: active.id }, data: { ended_at: new Date(), ended_by: "outside@wosg.test", end_reason: "REVOKED" } });
        }
      },
    })).rejects.toThrow();

    expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: workOrder.id } })).status).toBe("APPROVED");
    expect(await prisma.recommendationSignOff.count({ where: { year: YEAR, end_reason: "LEGACY_MOVED" } })).toBe(0);
    expect(await prisma.recommendationLegacyUnit.count({ where: { year: YEAR, moved_at: { not: null } } })).toBe(0);
  });

  test("R3: a second LEGACY_MOVED event of one unit stops the run and rolls back", async () => {
    const { workOrder } = await seedLegacyUnitWithPos();
    await prisma.recommendationUnitEvent.create({
      data: { scope: "RM_GROUP", planning_group: "FP_LOCAL", month: 11, year: YEAR, event_type: "LEGACY_MOVED", actor_email: mover.email },
    });

    await expect(apply()).rejects.toThrow(/LEGACY_MOVED/);

    expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: workOrder.id } })).status).toBe("APPROVED");
    expect(await prisma.recommendationSignOff.count({ where: { year: YEAR, end_reason: "LEGACY_MOVED" } })).toBe(0);
    expect(await prisma.recommendationLegacyUnit.count({ where: { year: YEAR, moved_at: { not: null } } })).toBe(0);
  });

  test("an email without an account stops before any lock and any step", async () => {
    await seedLegacyUnitWithPos();
    const steps: number[] = [];

    await expect(runLegacyMove(prisma, { actor: "nobody@wosg.test", apply: true }, { onStep: (step: number) => { steps.push(step); } })).rejects.toBeInstanceOf(LegacyMoveActorError);

    expect(steps).toEqual([]);
    expect(await prisma.recommendationLegacyUnit.count({ where: { year: YEAR, moved_at: { not: null } } })).toBe(0);
  });

  test("D09: 2,001 WOs in 2,001 units run a fixed statement count per chunk of 1000", async () => {
    const groups = ["FFO", "FP_LOCAL", "FP_IMPORT"] as const;
    const periods: Array<{ month: number; year: number }> = [];
    for (let year = 2050; year <= 2100; year += 1) for (let month = 1; month <= 12; month += 1) periods.push({ month, year });

    // Every four WOs fill one period: a General WO in each of the three groups, and a Discontinue WO. Each WO is its own unit.
    const seed = async (count: number) => {
      const items = [await createItemRm("D09A", "FFO"), await createItemRm("D09B", "FP_LOCAL"), await createItemRm("D09C", "FP_IMPORT")];
      const units: SignOffUnit[] = [];
      const rows: Prisma.RMWorkOrderCreateManyInput[] = [];
      const approval = { status: "APPROVED" as const, approved_by: "d09@wosg.test", approved_at: new Date(), approved_by_name: "D09" };
      for (let index = 0; index < count; index += 1) {
        const period = periods[Math.floor(index / 4)] as { month: number; year: number };
        if (index % 4 === 3) {
          units.push({ scope: "DISCONTINUE", ...period });
          rows.push({ item_id: items[0]!.id, item_type: "RM", source: "DISCONTINUE", ...period, quantity: new Prisma.Decimal(10), created_by: "d09@wosg.test", updated_by: "d09@wosg.test", ...approval });
        } else {
          units.push({ scope: "RM_GROUP", group: groups[index % 4]!, ...period });
          rows.push({ item_id: items[index % 4]!.id, item_type: "RM", source: "GENERAL", ...period, quantity: new Prisma.Decimal(10), created_by: "d09@wosg.test", updated_by: "d09@wosg.test", ...approval });
        }
      }
      await prisma.rMWorkOrder.createMany({ data: rows });
      await markLegacyUnits(units);
    };

    await seed(5);
    const small = await statementsOf(async () => { expect((await apply()).work_orders_reset).toBe(5); });
    await cleanup();
    mover = await createSigner("Mover");

    await seed(2001);
    const large = await statementsOf(async () => { expect((await apply()).work_orders_reset).toBe(2001); });

    // Three chunks add a few statements, never one per WO or per unit.
    expect(large - small).toBeLessThanOrEqual(40);
    expect(large).toBeLessThan(150);
  }, 120_000);
});

describe("not released", () => {
  test("a null release answers NOT_RELEASED, runs no later step, and stores nothing", async () => {
    await seedLegacyUnitWithPos();
    const before = await snapshotOfCheckedTables();
    const steps: number[] = [];

    const run = await apply({ onStep: (step: number) => { steps.push(step); } });

    expect(run.outcome).toBe("NOT_RELEASED");
    expect(steps).toEqual([1]);
    expect(await snapshotOfCheckedTables()).toEqual(before);
    expect(reportOf(run)).toContain("legacy-backfill");
  });
});

describe("entry", () => {
  useApprovalRelease();

  const spawnMove = async (args: string[]) => {
    const child = Bun.spawn([process.execPath, "run", "--silent", "recommendation:legacy-move", ...args], {
      cwd: `${import.meta.dir}/../../../..`,
      env: { ...process.env },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [stdout, stderr, exitCode] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
    return { stdout, stderr, exitCode };
  };

  test("the package script prints the report and exits 0 for a dry run and for --apply", async () => {
    await seedLegacyUnitWithPos();

    const dry = await spawnMove(["--actor", mover.email]);
    expect(dry.exitCode).toBe(0);
    expect(dry.stdout).toContain("DRY_RUN");
    expect(await prisma.recommendationLegacyUnit.count({ where: { year: YEAR, moved_at: { not: null } } })).toBe(0);

    const applied = await spawnMove(["--actor", mover.email, "--apply"]);
    expect(applied.exitCode).toBe(0);
    expect(applied.stdout).toContain("MOVED");
    expect(await prisma.recommendationLegacyUnit.count({ where: { year: YEAR, moved_at: { not: null } } })).toBe(1);

    const again = await spawnMove(["--actor", mover.email, "--apply"]);
    expect(again.exitCode).toBe(0);
    expect(again.stdout).toContain("NOTHING_TO_MOVE");
  }, 60_000);

  test("a missing --actor exits 1 before any lock", async () => {
    const run = await spawnMove(["--apply"]);
    expect(run.exitCode).toBe(1);
    expect(run.stderr).toContain("--actor");
  }, 30_000);

  test("an email without an account exits 1", async () => {
    await seedLegacyUnitWithPos();
    const run = await spawnMove(["--actor", "nobody@wosg.test", "--apply"]);
    expect(run.exitCode).toBe(1);
    expect(await prisma.recommendationLegacyUnit.count({ where: { year: YEAR, moved_at: { not: null } } })).toBe(0);
  }, 30_000);
});
