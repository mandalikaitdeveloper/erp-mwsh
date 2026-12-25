import type { Prisma } from "@prisma/client";
import type { ResponseApproversUnitDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import type { RequestUser } from "../../../../../types/index.js";
import { approverKeysFor } from "../../../forecast/internal/sign-off/sign-off.approver.shared.js";
import type { SignOffUnit } from "../../../forecast/internal/sign-off/sign-off-content.shared.js";
import {
  computeRecommendationStates, findLegacyWorkOrderIds, unitKeyOf, unitsOfWorkOrders, type RecommendationUnitState,
} from "../../../forecast/internal/sign-off/recommendation-stage.shared.js";
import { resolveUnitFlows, type UnitFlowState } from "../../../forecast/internal/sign-off/recommendation-legacy-guard.shared.js";
import { loadProdevProjectionLabels } from "../../internal/prodev-projection.shared.js";
import { MAX_CANDIDATES, findEligibleOpenWorkOrderIds, findLegacyUnitsWithOpenWorkOrders, type OpenWorkOrderScope } from "./candidates.open-work-orders.shared.js";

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
 * The two lookups by the Work Orders of a whole unit. A legacy unit can hold tens of thousands of Work Orders, and PostgreSQL refuses
 * a statement above 65535 bind parameters, so each id list travels as ONE array parameter (L1-R2-F4).
 */
const findApprovedIds = async (db: Prisma.TransactionClient, ids: readonly number[]): Promise<Set<number>> => {
  if (ids.length === 0) return new Set();
  const rows = await db.$queryRaw<Array<{ id: number }>>`SELECT id FROM "rm_work_orders" WHERE id = ANY(${[...ids]}::int[]) AND status = 'APPROVED'`;
  return new Set(rows.map((row) => row.id));
};

/** Same rule as `findWorkOrderIdsWithPoAllocation` of be-basis (BR27: quantity left, PO not cancelled), with one array parameter. */
const findIdsWithLiveAllocation = async (db: Prisma.TransactionClient, ids: readonly number[]): Promise<Set<number>> => {
  if (ids.length === 0) return new Set();
  const rows = await db.$queryRaw<Array<{ work_order_id: number }>>`
    SELECT DISTINCT a.work_order_id FROM "po_work_order_allocations" a
    JOIN "purchase_order_items" poi ON poi.id = a.po_item_id
    JOIN "purchase_orders" po ON po.id = poi.po_id
    WHERE a.work_order_id = ANY(${[...ids]}::int[]) AND a.allocated_qty > a.cancelled_qty AND po.status <> 'CANCELLED'`;
  return new Set(rows.map((row) => row.work_order_id));
};

/**
 * What the code knows of a set of units, read once per request in one snapshot (R3-F3): the stage state of each unit, which legacy units are
 * unfinished, and the response entry of each unfinished legacy unit. A scan of many pages reuses it, so the content of a big unit is read
 * once, not once per page.
 */
export type UnitFacts = {
  states: Map<string, RecommendationUnitState>;
  /** Keys of the unfinished legacy units (BR27). A unit of the new flow and a finished legacy unit are not in it. */
  unfinished: Set<string>;
  entries: ResponseApproversUnitDTO[];
};

/** Units per call of the stage reader and the closing reader: 1000 units stay far below the 65535 bind parameters of PostgreSQL (R4-F2). */
export const UNIT_BATCH_SIZE = 1000;

const batchesOf = <T>(list: readonly T[], size: number): T[][] => {
  const batches: T[][] = [];
  for (let from = 0; from < list.length; from += size) batches.push(list.slice(from, from + size));
  return batches;
};

/** The response entry of each unit, in one batch: the labels, the approved counts, and the live allocations (D09). */
const buildUnitEntries = async (
  db: Prisma.TransactionClient,
  members: ReadonlyArray<{ unit: SignOffUnit; state: RecommendationUnitState }>,
  actor: RequestUser,
  unitBatchSize: number,
): Promise<ResponseApproversUnitDTO[]> => {
  const projectionIds = members.flatMap(({ unit }) => (unit.scope === "PRODEV" ? [unit.projectionId] : []));
  const prodevNames = new Map<string, string>();
  for (const batch of batchesOf(projectionIds, unitBatchSize)) {
    for (const [id, label] of await loadProdevProjectionLabels(db, batch)) prodevNames.set(id, label.name);
  }
  // One read of the approved Work Orders and one of the PO allocations for all units (D09).
  const actionable = members.filter(({ state }) => state.stage !== "DRAFT");
  const approved = await findApprovedIds(db, actionable.flatMap(({ state }) => state.workOrderIds));
  const allocated = await findIdsWithLiveAllocation(db, members.filter(({ state }) => state.stage === "DIRILIS").flatMap(({ state }) => state.workOrderIds));

  const units = members.map(({ unit, state }): ResponseApproversUnitDTO => {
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
  return units.sort((left, right) => KIND_ORDER[left.kind] - KIND_ORDER[right.kind] || left.label.localeCompare(right.label));
};

/**
 * The facts of `units` (BR21, BR27). Only an unfinished legacy unit is read as a source of rows. The closing guard reads the allocations of
 * the legacy units in one query, and decides "finished" on the unit content, as the sign-off does (R3-F2).
 */
const computeUnitFacts = async (
  db: Prisma.TransactionClient,
  units: ReadonlyMap<string, SignOffUnit>,
  actor: RequestUser,
  options: { readStates: UnitStateReader; unitBatchSize: number },
): Promise<UnitFacts> => {
  // The unit readers bind several parameters per unit (four for a Prodev unit in the stage read, five in the legacy key read), so the units go
  // in batches. Every batch reads inside the one snapshot of the caller (R4-F2).
  const states = new Map<string, RecommendationUnitState>();
  for (const batch of batchesOf([...units.values()], options.unitBatchSize)) {
    for (const [key, state] of await options.readStates(batch)) states.set(key, state);
  }
  const legacyUnits = [...units.values()].filter((unit) => states.get(unitKeyOf(unit))?.flow === "LEGACY");
  const flows = new Map<string, UnitFlowState>();
  for (const batch of batchesOf(legacyUnits, options.unitBatchSize)) {
    for (const [key, flow] of await resolveUnitFlows(db, batch)) flows.set(key, flow);
  }
  const unfinishedUnits = legacyUnits.filter((unit) => flows.get(unitKeyOf(unit))?.finished === false);
  const entries = await buildUnitEntries(db, unfinishedUnits.map((unit) => ({ unit, state: states.get(unitKeyOf(unit)) as RecommendationUnitState })), actor, options.unitBatchSize);
  return { states, unfinished: new Set(unfinishedUnits.map(unitKeyOf)), entries };
};

/**
 * Classifies the open Work Orders of a bucket: the visible ids, and one entry per unfinished legacy unit that has an open Work
 * Order (BR21, BR27). A Work Order of a unit of the new flow or of a finished legacy unit is never visible. A Work Order that
 * is in no unit (an item with no planning group) stays in the old rules.
 * Batched: the number of queries does not depend on the number of units (D09). A caller that scans many pages passes the `facts` of
 * the units once, so each page reads only its own Work Orders.
 */
export const classifyOpenWorkOrders = async (
  db: Prisma.TransactionClient,
  openIds: readonly number[],
  actor: RequestUser,
  options: { readStates?: UnitStateReader; facts?: UnitFacts; unitBatchSize?: number } = {},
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
  const known = options.facts ?? await computeUnitFacts(db, new Map(unitOfRef.flatMap((unit) => (unit ? [[unitKeyOf(unit), unit] as const] : []))), actor, {
    readStates: options.readStates ?? ((units) => computeRecommendationStates(db, units)),
    unitBatchSize: options.unitBatchSize ?? UNIT_BATCH_SIZE,
  });

  const visible = new Set<number>();
  const releasedIds = new Set<number>();
  refs.forEach((ref, index) => {
    const unit = unitOfRef[index];
    const state = unit ? known.states.get(unitKeyOf(unit)) : undefined;
    // A unit of the new flow or a finished legacy unit gives no row.
    if (unit && !known.unfinished.has(unitKeyOf(unit))) return;
    const stage = state?.stage ?? "DRAFT";
    if (legacy.has(ref.id) || stage !== "DRAFT") visible.add(ref.id);
    if (legacy.has(ref.id) || stage === "DIRILIS") releasedIds.add(ref.id);
  });
  return { visibleIds: openIds.filter((id) => visible.has(id)), releasedIds, units: known.entries };
};

/**
 * The open Work Orders of a bucket after the flow filter and the BR24 filter, capped at MAX_CANDIDATES visible ids (D10). The unit rule
 * (a Work Order of a unit of the new flow never goes on, BR21, BR27) runs in SQL before the page limit (L1-R2-F4): the ids are read in
 * pages of MAX_CANDIDATES eligible Work Orders in list order, and each page is classified in a batch, until the visible cap or the end.
 * So no Work Order of the new flow, however many there are, takes a page or a query, and no statement carries an id per Work Order of
 * the bucket. Hidden eligible Work Orders (the DRAFT unit of a legacy Work Order, BR24) still take a page each, but only for their own rows.
 * `units` holds EVERY unfinished legacy unit with an open Work Order in the bucket and month: they come from one unit query, never from the
 * pages (R3-F1), so the cap of the shown rows never hides a unit box. The stage and the closing of each unit are read once (R3-F3).
 * `excludeIds` are Work Orders that another read already owns (the totals of the new flow).
 */
export const findVisibleOpenWorkOrders = async (
  db: Prisma.TransactionClient,
  scope: OpenWorkOrderScope,
  actor: RequestUser,
  options: { readStates?: UnitStateReader; excludeIds?: readonly number[]; unitBatchSize?: number } = {},
): Promise<OpenWorkOrderUnits> => {
  const readStates = options.readStates ?? ((units: readonly SignOffUnit[]) => computeRecommendationStates(db, units));
  const unitBatchSize = options.unitBatchSize ?? UNIT_BATCH_SIZE;
  const period = { month: scope.month, year: scope.year };
  const candidates = (await findLegacyUnitsWithOpenWorkOrders(db, scope)).map((identity): SignOffUnit => ({ ...identity, ...period }));
  const facts = await computeUnitFacts(db, new Map(candidates.map((unit) => [unitKeyOf(unit), unit])), actor, { readStates, unitBatchSize });
  const visibleIds: number[] = [];
  const releasedIds = new Set<number>();
  for (let offset = 0; visibleIds.length < MAX_CANDIDATES; offset += MAX_CANDIDATES) {
    const open = await findEligibleOpenWorkOrderIds(db, scope, { offset, excludeIds: options.excludeIds });
    if (open.length === 0) break;
    const classified = await classifyOpenWorkOrders(db, open, actor, { readStates, facts });
    visibleIds.push(...classified.visibleIds.slice(0, MAX_CANDIDATES - visibleIds.length));
    for (const id of classified.releasedIds) releasedIds.add(id);
    if (open.length < MAX_CANDIDATES) break;
  }
  const shown = new Set(visibleIds);
  return { visibleIds, releasedIds: new Set([...releasedIds].filter((id) => shown.has(id))), units: facts.entries };
};
