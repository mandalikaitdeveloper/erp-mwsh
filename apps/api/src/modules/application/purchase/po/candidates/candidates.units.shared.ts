import type { Prisma } from "@prisma/client";
import type { ResponseApproversUnitDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import type { RequestUser } from "../../../../../types/index.js";
import { approverKeysFor } from "../../../forecast/internal/sign-off/sign-off.approver.shared.js";
import type { SignOffUnit } from "../../../forecast/internal/sign-off/sign-off-content.shared.js";
import {
  computeUnitStage, findLegacyWorkOrderIds, unitHasPoAllocation, unitKeyOf, unitsOfWorkOrders, type UnitStage,
} from "../../../forecast/internal/sign-off/recommendation-stage.shared.js";
import { loadProdevProjectionLabels } from "../../internal/prodev-projection.shared.js";

/**
 * Unit view of the candidates list and the approvers response (BR24, BR30). A Work Order is visible when its unit is
 * DIAJUKAN or DIRILIS, or when it is legacy. Everything else is hidden: the list drops it, and the approvers response
 * carries no name, signature, or approval for it. The unit entries (`units[]`) carry label, stage, and WO count for a
 * DRAFT unit, and the sign hints only for DIAJUKAN and DIRILIS.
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

const canAct = (actor: RequestUser, unit: SignOffUnit): boolean =>
  actor.is_system || approverKeysFor(unit).some((key) => actor.perms.includes(key));

/**
 * Classifies the open Work Orders of a bucket: the visible ids, and one entry per unit that has an open Work Order.
 * Batched: one ref read, one group read, one legacy query, and one content read per unit (D09).
 */
export const classifyOpenWorkOrders = async (
  db: Prisma.TransactionClient,
  openIds: readonly number[],
  actor: RequestUser,
): Promise<OpenWorkOrderUnits> => {
  if (openIds.length === 0) return { visibleIds: [], releasedIds: new Set(), units: [] };
  const refs = await db.rMWorkOrder.findMany({
    where: { id: { in: [...openIds] } },
    select: { id: true, rm_id: true, month: true, year: true, source: true, prodev_projection_id: true },
  });
  const unitOfRef = await unitsOfWorkOrders(db, refs);
  const legacy = await findLegacyWorkOrderIds(db, refs.map((ref) => ref.id));
  const distinct = new Map<string, SignOffUnit>();
  for (const unit of unitOfRef) if (unit) distinct.set(unitKeyOf(unit), unit);
  const states = new Map(await Promise.all([...distinct].map(async ([key, unit]) => [key, { unit, state: await computeUnitStage(db, unit) }] as const)));
  const stageByKey = new Map<string, UnitStage>([...states].map(([key, entry]) => [key, entry.state.stage]));

  const visible = new Set<number>();
  const releasedIds = new Set<number>();
  refs.forEach((ref, index) => {
    const unit = unitOfRef[index];
    const stage = unit ? stageByKey.get(unitKeyOf(unit)) ?? "DRAFT" : "DRAFT";
    if (legacy.has(ref.id) || stage !== "DRAFT") visible.add(ref.id);
    if (legacy.has(ref.id) || stage === "DIRILIS") releasedIds.add(ref.id);
  });

  const projectionIds = [...states.values()].flatMap(({ unit }) => (unit.scope === "PRODEV" ? [unit.projectionId] : []));
  const labels = await loadProdevProjectionLabels(db, projectionIds);
  const prodevNames = new Map([...labels].map(([id, label]) => [id, label.name]));

  const units = await Promise.all([...states].map(async ([key, { unit, state }]): Promise<ResponseApproversUnitDTO> => {
    const base = { kind: unit.scope, key, label: labelOf(unit, prodevNames), wo_count: state.workOrderIds.length };
    if (state.stage === "DRAFT") return { ...base, stage: "DRAFT" };
    const approvedCount = state.workOrderIds.length === 0 ? 0 : await db.rMWorkOrder.count({ where: { id: { in: state.workOrderIds }, status: "APPROVED" } });
    const allApproved = state.workOrderIds.length > 0 && approvedCount === state.workOrderIds.length;
    const mayAct = canAct(actor, unit);
    return {
      ...base,
      stage: state.stage,
      approved_count: approvedCount,
      all_approved: allApproved,
      can_sign: mayAct && state.stage === "DIAJUKAN" && allApproved,
      can_revoke: mayAct && state.stage === "DIRILIS" && !(await unitHasPoAllocation(db, state.workOrderIds)),
    };
  }));
  units.sort((left, right) => KIND_ORDER[left.kind] - KIND_ORDER[right.kind] || left.label.localeCompare(right.label));
  return { visibleIds: openIds.filter((id) => visible.has(id)), releasedIds, units };
};
