import type { Prisma } from "@prisma/client";
import type { ResponseApproversUnitDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import type { RequestUser } from "../../../../../types/index.js";
import { approverKeysFor } from "../../../forecast/internal/sign-off/sign-off.approver.shared.js";
import { findLegacyUnitKeys, type SignOffUnit } from "../../../forecast/internal/sign-off/sign-off-content.shared.js";
import {
  computeRecommendationStates, findLegacyWorkOrderIds, findWorkOrderIdsWithPoAllocation, unitKeyOf, unitsOfWorkOrders, type RecommendationUnitState,
} from "../../../forecast/internal/sign-off/recommendation-stage.shared.js";
import { resolveUnitFlows, type UnitFlowState } from "../../../forecast/internal/sign-off/recommendation-legacy-guard.shared.js";
import { loadProdevProjectionLabels } from "../../internal/prodev-projection.shared.js";
import { MAX_CANDIDATES, findOpenWorkOrderRefs, type CandidateBucket } from "./candidates.open-work-orders.shared.js";

/**
 * Unit view of the candidates list and the approvers response (BR24, BR30). Only the unfinished legacy units are read here
 * (BR21, BR27): a Work Order of a unit of the new flow or of a finished legacy unit is never visible, and its unit has no
 * entry. A Work Order is visible when its unit is DIAJUKAN or DIRILIS, or when it is legacy (BR30). Everything else is hidden:
 * the list drops it, and the approvers response carries no name, signature, or approval for it. The unit entries (`units[]`)
 * carry label, stage, and WO count for a DRAFT unit, and the sign hints only for DIAJUKAN and DIRILIS.
 */
const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"] as const;
const GROUP_LABEL = { FFO: "FFO", FP_IMPORT: "FP Import", FP_LOCAL: "FP Local", TESTER: "Kertas Tester" } as const;
const KIND_ORDER = { RM_GROUP: 0, PRODEV: 1, DISCONTINUE: 2 } as const;

export type OpenWorkOrderUnits = {
  /** Ids that the list and the approver boxes may show. */
  visibleIds: number[];
  /** Ids whose unit is DIRILIS or that are legacy: "Tambah ke PO" is allowed (BR28, BR30). */
  releasedIds: Set<number>;
  units: ResponseApproversUnitDTO[];
};

const periodLabel = (unit: SignOffUnit): string => `${MONTHS[unit.month - 1]} ${unit.year}`;

const labelOf = (unit: SignOffUnit, prodevNames: ReadonlyMap<string, string>): string => {
  if (unit.scope === "RM_GROUP") return `${GROUP_LABEL[unit.group]} ${periodLabel(unit)}`;
  if (unit.scope === "PRODEV") return `Prodev ${prodevNames.get(unit.projectionId) ?? "Projection"} ${periodLabel(unit)}`;
  return `Discontinue ${periodLabel(unit)}`;
};

/** The key of the response (api.md): the group code, the Projection id, or "DISCONTINUE". `unitKeyOf` stays the internal map key. */
const naturalKeyOf = (unit: SignOffUnit): string =>
  unit.scope === "RM_GROUP" ? unit.group : unit.scope === "PRODEV" ? unit.projectionId : "DISCONTINUE";

const canAct = (actor: RequestUser, unit: SignOffUnit): boolean =>
  actor.is_system || approverKeysFor(unit).some((key) => actor.perms.includes(key));

/** Reads the state of units without a lock. A service passes the snapshot reader of the be-basis track (one read-only RepeatableRead transaction). */
export type UnitStateReader = (units: readonly SignOffUnit[]) => Promise<Map<string, RecommendationUnitState>>;

/**
 * Classifies the open Work Orders of a bucket: the visible ids, and one entry per unfinished legacy unit that has an open Work
 * Order (BR21, BR27). A Work Order of a unit of the new flow or of a finished legacy unit is never visible. A Work Order that
 * is in no unit (an item with no planning group) stays in the old rules.
 * Batched: the number of queries does not depend on the number of units (D09).
 */
export const classifyOpenWorkOrders = async (
  db: Prisma.TransactionClient,
  openIds: readonly number[],
  actor: RequestUser,
  readStates: UnitStateReader = (units) => computeRecommendationStates(db, units),
): Promise<OpenWorkOrderUnits> => {
  if (openIds.length === 0) return { visibleIds: [], releasedIds: new Set(), units: [] };
  // Item Work Orders only (BR4): an old RM Work Order (`rm_id`) is not a candidate and cannot be allocated (S9a BR1).
  // General, Prodev, and Discontinue item rows each resolve to their own unit.
  const refs = await db.rMWorkOrder.findMany({
    where: { id: { in: [...openIds] }, item_id: { not: null } },
    select: { id: true, rm_id: true, item_id: true, month: true, year: true, source: true, prodev_projection_id: true },
  });
  const unitOfRef = await unitsOfWorkOrders(db, refs);
  const legacy = await findLegacyWorkOrderIds(db, refs.map((ref) => ref.id));
  const distinct = new Map<string, SignOffUnit>();
  for (const unit of unitOfRef) if (unit) distinct.set(unitKeyOf(unit), unit);
  const allStates = distinct.size === 0 ? new Map<string, RecommendationUnitState>() : await readStates([...distinct.values()]);
  // BR21, BR27: only an unfinished legacy unit is read here. The closing guard reads the allocations of the legacy units in one query.
  const legacyUnits = [...distinct.values()].filter((unit) => allStates.get(unitKeyOf(unit))?.flow === "LEGACY");
  const flows = legacyUnits.length === 0 ? new Map<string, UnitFlowState>() : await resolveUnitFlows(db, legacyUnits);
  const states = new Map([...allStates].filter(([key, state]) => state.flow === "LEGACY" && flows.get(key)?.finished === false));

  const visible = new Set<number>();
  const releasedIds = new Set<number>();
  refs.forEach((ref, index) => {
    const unit = unitOfRef[index];
    const state = unit ? allStates.get(unitKeyOf(unit)) : undefined;
    // A unit of the new flow or a finished legacy unit gives no row.
    if (unit && !states.has(unitKeyOf(unit))) return;
    const stage = state?.stage ?? "DRAFT";
    if (legacy.has(ref.id) || stage !== "DRAFT") visible.add(ref.id);
    if (legacy.has(ref.id) || stage === "DIRILIS") releasedIds.add(ref.id);
  });

  const projectionIds = [...states.keys()].flatMap((key) => {
    const unit = distinct.get(key);
    return unit?.scope === "PRODEV" ? [unit.projectionId] : [];
  });
  const labels = await loadProdevProjectionLabels(db, projectionIds);
  const prodevNames = new Map([...labels].map(([id, label]) => [id, label.name]));

  // One read of the approved Work Orders and one of the PO allocations for all units (D09).
  const actionable = [...states.values()].filter((state) => state.stage !== "DRAFT");
  const approved = new Set(
    (await db.rMWorkOrder.findMany({ where: { id: { in: actionable.flatMap((state) => state.workOrderIds) }, status: "APPROVED" }, select: { id: true } })).map((row) => row.id),
  );
  const allocated = await findWorkOrderIdsWithPoAllocation(db, [...states.values()].filter((state) => state.stage === "DIRILIS").flatMap((state) => state.workOrderIds));

  const units = [...states].map(([key, state]): ResponseApproversUnitDTO => {
    const unit = distinct.get(key) as SignOffUnit;
    const base = { kind: unit.scope, key: naturalKeyOf(unit), label: labelOf(unit, prodevNames), wo_count: state.workOrderIds.length };
    if (state.stage === "DRAFT") return { ...base, stage: "DRAFT" };
    const approvedCount = state.workOrderIds.filter((id) => approved.has(id)).length;
    const allApproved = state.workOrderIds.length > 0 && approvedCount === state.workOrderIds.length;
    const mayAct = canAct(actor, unit);
    return {
      ...base,
      stage: state.stage,
      approved_count: approvedCount,
      all_approved: allApproved,
      can_sign: mayAct && state.stage === "DIAJUKAN" && allApproved,
      can_revoke: mayAct && state.stage === "DIRILIS" && !state.workOrderIds.some((id) => allocated.has(id)),
    };
  });
  units.sort((left, right) => KIND_ORDER[left.kind] - KIND_ORDER[right.kind] || left.label.localeCompare(right.label));
  return { visibleIds: openIds.filter((id) => visible.has(id)), releasedIds, units };
};

/**
 * The open Work Orders of a bucket after the flow filter and the BR24 filter, capped at MAX_CANDIDATES visible ids (D10).
 * The flow filter runs before any limit (L1-R1-F6): the unit of every open Work Order is resolved in one batch, and only a
 * Work Order that is in no unit or in a legacy unit goes on (BR21, BR27). So a Work Order of a unit of the new flow, however
 * many there are, never takes the place of a legacy Work Order, and the number of statements does not depend on their count.
 * The classification then drops the finished legacy units and the Work Orders of DRAFT units (BR24, BR30). `units` holds every
 * unfinished legacy unit that has an open Work Order in the bucket and month, so an empty `units` means that the category has none
 * (AC28d). `excludeIds` are Work Orders that another read already owns (the totals of the new flow).
 */
export const findVisibleOpenWorkOrders = async (
  db: Prisma.TransactionClient,
  bucket: CandidateBucket,
  month: number,
  year: number,
  actor: RequestUser,
  options: { readStates?: UnitStateReader; excludeIds?: readonly number[] } = {},
): Promise<OpenWorkOrderUnits> => {
  const refs = await findOpenWorkOrderRefs(db, bucket, month, year, options.excludeIds);
  if (refs.length === 0) return { visibleIds: [], releasedIds: new Set(), units: [] };
  const unitOfRef = await unitsOfWorkOrders(db, refs);
  const distinct = new Map<string, SignOffUnit>();
  for (const unit of unitOfRef) if (unit) distinct.set(unitKeyOf(unit), unit);
  const legacyKeys = distinct.size === 0 ? new Set<string>() : await findLegacyUnitKeys(db, [...distinct.values()]);
  const eligibleIds = refs.filter((_ref, index) => {
    const unit = unitOfRef[index];
    return !unit || legacyKeys.has(unitKeyOf(unit));
  }).map((ref) => ref.id);
  const classified = await classifyOpenWorkOrders(db, eligibleIds, actor, options.readStates);
  const visibleIds = classified.visibleIds.slice(0, MAX_CANDIDATES);
  const shown = new Set(visibleIds);
  return { visibleIds, releasedIds: new Set([...classified.releasedIds].filter((id) => shown.has(id))), units: classified.units };
};
