import { Prisma } from "@prisma/client";
import type { POWorkOrderAllocation, RecommendationSignOff } from "@prisma/client";
import prisma from "../../config/prisma.js";
import { loadUnitContent, type SignOffUnit } from "../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";

// Unit fixtures of the recommendation approval tracks (T10). Every helper writes direct rows, never through an endpoint.
// - A legacy unit (BR20): a `recommendation_legacy_units` row. The old endpoints and the old stages answer it.
// - A new-flow unit: no legacy row. `setRecommendationStage` puts it in one of the five stages (N17).
// The helpers record what they write, so each cleanup removes only its own rows.

/** The unit columns that the sign-off, legacy, and event tables share. */
export function unitShape(unit: SignOffUnit) {
  return {
    scope: unit.scope,
    month: unit.month,
    year: unit.year,
    planning_group: unit.scope === "RM_GROUP" ? unit.group : null,
    prodev_projection_id: unit.scope === "PRODEV" ? unit.projectionId : null,
  };
}

/**
 * Deletes sign-off rows and the rows that restrict them, in the order of N5: the unit events, the allocations,
 * the APPROVER rows (an APPROVER row restricts its MAKER row), then the MAKER rows.
 */
export async function deleteSignOffRows(where: Prisma.RecommendationSignOffWhereInput): Promise<void> {
  await prisma.recommendationUnitEvent.deleteMany({ where: { sign_off: where } });
  await prisma.pOWorkOrderAllocation.deleteMany({ where: { recommendation_sign_off: where } });
  await prisma.recommendationSignOff.deleteMany({ where: { AND: [where, { role: "APPROVER" }] } });
  await prisma.recommendationSignOff.deleteMany({ where });
}

// --- Legacy units ---

const legacyUnitIds = new Set<string>();

/**
 * Marks the units as legacy (one row per unit; a repeat adds nothing). It records the ids of the rows it created, never
 * a row that existed before the call (B1-R1-F6).
 */
export async function markLegacyUnits(units: SignOffUnit[]): Promise<void> {
  if (units.length === 0) return;
  const created = await prisma.recommendationLegacyUnit.createManyAndReturn({ data: units.map(unitShape), skipDuplicates: true, select: { id: true } });
  for (const row of created) legacyUnitIds.add(row.id);
}

/**
 * Marks the units as legacy units that the release move already took to the new flow (purchase-estimate BR11, R1): the same row
 * as `markLegacyUnits` with `moved_at` set. A repeat adds nothing. `cleanupLegacyUnits` removes the rows it created.
 */
export async function markMovedLegacyUnits(units: SignOffUnit[], movedAt: Date = new Date()): Promise<void> {
  if (units.length === 0) return;
  const created = await prisma.recommendationLegacyUnit.createManyAndReturn({
    data: units.map((unit) => ({ ...unitShape(unit), moved_at: movedAt })),
    skipDuplicates: true,
    select: { id: true },
  });
  for (const row of created) legacyUnitIds.add(row.id);
}

/** Deletes the legacy rows that `markLegacyUnits` created. A PRODEV row restricts its Projection: run it before the Projection delete. */
export async function cleanupLegacyUnits(): Promise<void> {
  const ids = [...legacyUnitIds];
  legacyUnitIds.clear();
  if (ids.length === 0) return;
  await prisma.recommendationLegacyUnit.deleteMany({ where: { id: { in: ids } } });
}

// --- Stages of a new-flow unit ---

export type RecommendationStage = "DRAFT" | "WAITING_APPROVAL" | "APPROVED" | "REVISION_REQUIRED" | "CONFIRMED_EMPTY";
export type StageSigner = { accountId: string; email: string; name: string };
/** `seq` comes from the sequence when not given. An explicit value must stay clear of the values the sequence gives later. */
export type StageRow = { signedAt?: Date; seq?: bigint };
export type StageAllocation = { workOrderId: number; poItemId: string; allocatedQty: number; cancelledQty?: number };
export type StageOptions = {
  maker?: StageSigner;
  approver?: StageSigner;
  /** Default: the fingerprint of the unit now. */
  fingerprint?: string;
  makerRow?: StageRow;
  approverRow?: StageRow;
  /** REVISION_REQUIRED only: the end of both rows. */
  endedAt?: Date;
  /** REVISION_REQUIRED only, at least one: each WO becomes DRAFT and holds an allocation of the APPROVER row. */
  allocations?: StageAllocation[];
};
export type StageResult = { maker: RecommendationSignOff | null; approver: RecommendationSignOff | null; allocations: POWorkOrderAllocation[] };

export const STAGE_FIXTURE_ACTOR = "recommendation.stage.fixture@test.local";
const STAGE_MAKER: StageSigner = { accountId: "recommendation-stage-maker", email: "stage.maker@recommendation.test", name: "Stage Maker" };
const STAGE_APPROVER: StageSigner = { accountId: "recommendation-stage-approver", email: "stage.approver@recommendation.test", name: "Stage Approver" };

const stageSignOffIds = new Set<string>();
const stageAllocationIds = new Set<string>();

/** The ids of the WOs of the unit with a quantity above 0 (the WOs that a submit locks and an approve signs). */
async function positiveWorkOrderIds(unit: SignOffUnit): Promise<number[]> {
  const { workOrderIds } = await loadUnitContent(prisma, unit);
  const rows = await prisma.rMWorkOrder.findMany({ where: { id: { in: workOrderIds }, quantity: { gt: 0 } }, select: { id: true } });
  return rows.map((row) => row.id);
}

/**
 * Puts a unit of the new flow in a stage (flow.md → Stage computation). It deletes the legacy row of the unit, ends its
 * active rows with REVOKED, then writes the rows of the stage. It builds reachable states only (B1-R1-F3, B1-R1-F5):
 * - WAITING_APPROVAL and APPROVED need a WO above 0 in the unit (a submit of an empty unit is not possible). APPROVED sets
 *   the status and the approval snapshot of every positive WO; a WO of quantity 0 stays DRAFT.
 * - DRAFT is for a new unit only: a unit with any sign-off row (active or ended) is refused before any write. A unit that
 *   was APPROVED leaves it by a revise (REVISION_REQUIRED), and one whose latest row ended with REJECTED or REVISED reads
 *   REVISION_REQUIRED, so neither reaches DRAFT by this helper (B1-R2-F5).
 */
export async function setRecommendationStage(unit: SignOffUnit, stage: RecommendationStage, options: StageOptions = {}): Promise<StageResult> {
  const shape = unitShape(unit);
  if (stage === "REVISION_REQUIRED" && !options.allocations?.length) throw new Error("REVISION_REQUIRED needs at least one allocation");
  const positiveIds = stage === "WAITING_APPROVAL" || stage === "APPROVED" ? await positiveWorkOrderIds(unit) : [];
  if ((stage === "WAITING_APPROVAL" || stage === "APPROVED") && positiveIds.length === 0) {
    throw new Error(`${stage} needs a WO above 0 in the unit (a submit of a unit without one is not reachable)`);
  }
  if (stage === "DRAFT") {
    if ((await prisma.recommendationSignOff.count({ where: shape })) > 0) {
      throw new Error("DRAFT is not reachable: the unit already has sign-off rows (use a new unit)");
    }
    // A WO that is APPROVED already belongs to an approved unit, never to a DRAFT one (B1-R3-F2). The check comes before the
    // legacy marker is removed, so a refusal changes nothing.
    const { workOrderIds } = await loadUnitContent(prisma, unit);
    if ((await prisma.rMWorkOrder.count({ where: { id: { in: workOrderIds }, status: "APPROVED" } })) > 0) {
      throw new Error("DRAFT is not reachable: the unit has an APPROVED WO (use a new unit)");
    }
  }
  await prisma.recommendationLegacyUnit.deleteMany({ where: shape });
  await prisma.recommendationSignOff.updateMany({
    where: { ...shape, ended_at: null },
    data: { ended_at: new Date(), ended_by: STAGE_FIXTURE_ACTOR, end_reason: "REVOKED" },
  });
  if (stage === "DRAFT") return { maker: null, approver: null, allocations: [] };

  const fingerprint = options.fingerprint ?? (await loadUnitContent(prisma, unit)).fingerprint;
  const insert = async (role: "MAKER" | "APPROVER", signer: StageSigner, row: StageRow = {}, extra: Pick<Prisma.RecommendationSignOffUncheckedCreateInput, "is_empty_confirmation" | "maker_sign_off_id"> = {}) => {
    const created = await prisma.recommendationSignOff.create({
      data: {
        ...shape, fingerprint, role,
        signer_account_id: signer.accountId, signer_email: signer.email, signer_name: signer.name,
        ...(row.signedAt ? { signed_at: row.signedAt } : {}),
        ...(row.seq !== undefined ? { seq: row.seq } : {}),
        ...extra,
      },
    });
    stageSignOffIds.add(created.id);
    return created;
  };
  const approverSigner = options.approver ?? STAGE_APPROVER;

  if (stage === "CONFIRMED_EMPTY") {
    const approver = await insert("APPROVER", approverSigner, options.approverRow, { is_empty_confirmation: true });
    return { maker: null, approver, allocations: [] };
  }
  const maker = await insert("MAKER", options.maker ?? STAGE_MAKER, options.makerRow);
  if (stage === "WAITING_APPROVAL") return { maker, approver: null, allocations: [] };
  const approver = await insert("APPROVER", approverSigner, options.approverRow, { maker_sign_off_id: maker.id });
  if (stage === "APPROVED") {
    // The approval snapshot of every positive WO comes from the APPROVER row: the same signer and time (B1-R2-F3). A WO that
    // is APPROVED already gets the same snapshot, so the two never differ.
    await prisma.rMWorkOrder.updateMany({
      where: { id: { in: positiveIds } },
      data: {
        status: "APPROVED", approved_by: approver.signer_email, approved_at: approver.signed_at, approved_by_name: approver.signer_name,
        approved_signature_id: null, version: { increment: 1 },
      },
    });
    return { maker, approver, allocations: [] };
  }

  // REVISION_REQUIRED: a revise ended both rows, set the WOs back to DRAFT, and kept the allocations (BR15, BR16).
  const allocations = options.allocations ?? [];
  const end = { ended_at: options.endedAt ?? new Date(), ended_by: STAGE_FIXTURE_ACTOR, end_reason: "REVISED" as const };
  await prisma.recommendationSignOff.updateMany({ where: { id: { in: [maker.id, approver.id] } }, data: end });
  const workOrderIds = allocations.map((allocation) => allocation.workOrderId);
  await prisma.rMWorkOrder.updateMany({
    where: { id: { in: workOrderIds } },
    data: { status: "DRAFT", approved_by: null, approved_at: null, approved_by_name: null, approved_signature_id: null, version: { increment: 1 } },
  });
  const priorities = new Map((await prisma.rMWorkOrder.findMany({ where: { id: { in: workOrderIds } }, select: { id: true, priority: true } })).map((row) => [row.id, row.priority]));
  const created = await prisma.pOWorkOrderAllocation.createManyAndReturn({
    data: allocations.map((allocation) => ({
      work_order_id: allocation.workOrderId,
      po_item_id: allocation.poItemId,
      allocated_qty: new Prisma.Decimal(allocation.allocatedQty),
      cancelled_qty: new Prisma.Decimal(allocation.cancelledQty ?? 0),
      created_by: STAGE_FIXTURE_ACTOR,
      recommendation_sign_off_id: approver.id,
      work_order_priority: priorities.get(allocation.workOrderId) ?? "NON_PRIORITY",
    })),
  });
  for (const row of created) stageAllocationIds.add(row.id);
  const ended = await prisma.recommendationSignOff.findMany({ where: { id: { in: [maker.id, approver.id] } }, orderBy: { seq: "asc" } });
  return { maker: ended[0] ?? null, approver: ended[1] ?? null, allocations: created };
}

/** Deletes the rows of the stage fixtures (N5 order) and the legacy rows of `markLegacyUnits`. */
export async function cleanupRecommendationStages(): Promise<void> {
  const signOffIds = [...stageSignOffIds];
  const allocationIds = [...stageAllocationIds];
  stageSignOffIds.clear();
  stageAllocationIds.clear();
  await prisma.pOWorkOrderAllocation.deleteMany({ where: { id: { in: allocationIds } } });
  await deleteSignOffRows({ id: { in: signOffIds } });
  await cleanupLegacyUnits();
}
