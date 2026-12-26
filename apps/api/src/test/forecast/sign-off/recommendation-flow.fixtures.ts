import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { loadSupplierCoverageForItems } from "../../../lib/purchase-coverage/coverage.js";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { cleanupRecommendationStages, markLegacyUnits, setRecommendationStage, unitShape } from "../../fixtures/recommendation-units.js";
import { cleanupPurchaseProdev, createCandidateItem, createPoLine, createSupplier } from "../../purchase/po/candidates/prodev-source.fixture.js";
import { ACTOR, cleanupSignOff, cleanupUnitFixtures } from "./sign-off.fixtures.js";

// Fixtures of the T11 tests (recommendation approval, be-basis): new-flow stages, the flow of the content read, and
// legacy sign-offs written with a fingerprint that the test computes by hand. Sign-off rows carry "@wosg.test", so
// `cleanupSignOff` removes them; PO rows carry the supplier prefix of `prodev-source.fixture.ts`.
export type DiscontinueUnit = Extract<SignOffUnit, { scope: "DISCONTINUE" }>;
export const discontinueUnit = (month: number, year: number): DiscontinueUnit => ({ scope: "DISCONTINUE", month, year });
/** The period of a unit, for `createWorkOrder` of `sign-off.fixtures.ts` (it spreads the period into the row). */
export const periodOf = (unit: SignOffUnit): { month: number; year: number } => ({ month: unit.month, year: unit.year });

const FLOW_SIGNER = { signer_account_id: "wosg-flow-fixture", signer_email: "flow.fixture@wosg.test", signer_name: "Flow Fixture" };
export const FLOW_FIXTURE_EMAIL = FLOW_SIGNER.signer_email;

/** Runs every cleanup of the T11 files, in the N5 order: stage rows, unit fixtures, sign-offs, PO rows, then Prodev rows. */
export async function cleanupRecommendationFlow(): Promise<void> {
  await cleanupRecommendationStages();
  await cleanupUnitFixtures();
  await cleanupSignOff();
  // It ends with `cleanupProdev` (Projections and PRDV items).
  await cleanupPurchaseProdev();
}

type WorkOrderSource = "GENERAL" | "PRODEV" | "DISCONTINUE";

/** A Work Order of an item, written directly. APPROVED sets the approval columns. */
export async function createFlowWorkOrder(options: {
  itemId: string;
  quantity: number;
  month: number;
  year: number;
  source?: WorkOrderSource;
  status?: "DRAFT" | "APPROVED";
  projectionId?: string;
  itemType?: "FG" | "RM";
}) {
  const approved = options.status === "APPROVED"
    ? { status: "APPROVED" as const, approved_by: ACTOR, approved_at: new Date(), approved_by_name: "Flow Approver" }
    : { status: "DRAFT" as const };
  return prisma.rMWorkOrder.create({
    data: {
      item_id: options.itemId, item_type: options.itemType ?? "RM", source: options.source ?? "DISCONTINUE", month: options.month, year: options.year,
      prodev_projection_id: options.projectionId ?? null, quantity: new Prisma.Decimal(options.quantity), created_by: ACTOR, updated_by: ACTOR,
      ...approved,
    },
  });
}

/** The quantity of the one allocation of a REVISION_REQUIRED unit; the PO line holds exactly this quantity (B1-R1-F4). */
export const REVISION_ALLOCATION_QTY = 10;

/**
 * Cancels a PO that has this one line, the state of a full cancel of a PO without receipt (BR15: open quantity 0): the whole
 * line quantity cancelled and the PO `CANCELLED` with its cancel stamp. The caller writes the matching cancelled quantity of the
 * allocation (the stage fixture takes `cancelledQty`). A DRAFT PO cannot be cancelled in production, so this is the settled state.
 */
export async function cancelPoOfLine(lineId: string, quantity: number): Promise<void> {
  const line = await prisma.purchaseOrderItem.update({ where: { id: lineId }, data: { cancelled_qty: new Prisma.Decimal(quantity) }, select: { po_id: true } });
  await prisma.purchaseOrder.update({ where: { id: line.po_id }, data: { status: "CANCELLED", cancelled_by: ACTOR, cancelled_at: new Date() } });
}

/** The status of the PO that holds the line. */
export async function poStatusOfLine(lineId: string): Promise<string> {
  return (await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: lineId }, select: { po: { select: { status: true } } } })).po.status;
}

/** The "Qty terbuka" of a PO line from the production coverage reader (`loadSupplierCoverageForItems`), the value the revise reads (BR15). */
export async function openQtyOfPoLine(lineId: string): Promise<number> {
  const [row] = await loadSupplierCoverageForItems(prisma, [lineId]);
  return Number(row!.open_qty);
}

/**
 * Puts a new-flow Discontinue unit in REVISION_REQUIRED (the stage fixture needs an allocation): a candidate item, an
 * APPROVED WO of the unit, and a PO line of exactly the allocated quantity with one allocation, the one of the APPROVER
 * row. A revise needs open quantity 0 on every linked line (BR15), so the line and its allocation are settled as cancelled
 * before the stage is set; the coverage reader then reports `open_qty = 0`.
 */
export async function revisionRequiredUnit(unit: DiscontinueUnit, key: string, options: { signedAt?: Date } = {}) {
  const supplier = await createSupplier(key, "LOCAL");
  const item = await createCandidateItem(key.toUpperCase(), supplier.id);
  const wo = await createFlowWorkOrder({ itemId: item.id, quantity: 30, month: unit.month, year: unit.year, status: "APPROVED" });
  const { item: line } = await createPoLine({ key, supplierId: supplier.id, currency: "IDR", itemId: item.id, allocations: [], orderedQty: REVISION_ALLOCATION_QTY });
  await cancelPoOfLine(line.id, REVISION_ALLOCATION_QTY);
  const stage = await setRecommendationStage(unit, "REVISION_REQUIRED", {
    allocations: [{ workOrderId: wo.id, poItemId: line.id, allocatedQty: REVISION_ALLOCATION_QTY, cancelledQty: REVISION_ALLOCATION_QTY }],
    ...(options.signedAt ? { makerRow: { signedAt: options.signedAt }, approverRow: { signedAt: options.signedAt } } : {}),
  });
  return { ...stage, wo, item, supplier, line };
}

/**
 * Marks the unit legacy and writes its sign-off rows with a fingerprint the test gives: a MAKER row, plus an APPROVER row
 * for DIRILIS. A hand-computed fingerprint does not depend on the content read under test (N18).
 */
export async function signLegacyUnit(unit: SignOffUnit, fingerprint: string, stage: "DIAJUKAN" | "DIRILIS"): Promise<void> {
  await markLegacyUnits([unit]);
  const base = { ...unitShape(unit), fingerprint, ...FLOW_SIGNER };
  await prisma.recommendationSignOff.create({ data: { ...base, role: "MAKER" } });
  if (stage === "DIRILIS") await prisma.recommendationSignOff.create({ data: { ...base, role: "APPROVER" } });
}

/** A sign-off row written directly, for the order cases of `seq` (AC16k, AC20c). */
export async function insertSignOffRow(unit: SignOffUnit, data: Omit<Prisma.RecommendationSignOffUncheckedCreateInput, "scope" | "month" | "year" | "planning_group" | "prodev_projection_id" | "signer_account_id" | "signer_email" | "signer_name">) {
  return prisma.recommendationSignOff.create({ data: { ...unitShape(unit), ...FLOW_SIGNER, ...data } });
}

/** A PO line of a live item that holds an open allocation of `workOrderId` (the unit is not finished). */
export async function openAllocation(key: string, itemId: string, supplierId: number, workOrderId: number) {
  return createPoLine({ key, supplierId, currency: "IDR", itemId, allocations: [{ workOrderId, qty: 10 }] });
}

export const trashItem = (itemId: string) => prisma.item.update({ where: { id: itemId }, data: { deleted_at: new Date() } });
export const restoreItem = (itemId: string) => prisma.item.update({ where: { id: itemId }, data: { deleted_at: null } });
