import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { setRecommendationStage } from "../../fixtures/recommendation-units.js";
import { createPoLine, createSupplier } from "../../purchase/po/candidates/prodev-source.fixture.js";
import { cancelPoOfLine } from "../sign-off/recommendation-flow.fixtures.js";
import { createItemRm, createWorkOrder, type PreferredKind } from "../sign-off/sign-off.fixtures.js";
import { postJson } from "../sign-off/sign-off.route-helpers.js";
import { BASE } from "./recommendation.fixtures.js";
import { unitBody } from "./recommendation.action.fixtures.js";

// Shared helpers of the T32 tests (be-core: POST revise): an APPROVED unit with its Work Orders and PO lines, and the request body.

export const postRevise = async (body: unknown, bearer?: string): Promise<Response> => postJson(`${BASE}/revise`, body, bearer);

export const reviseBody = (unit: SignOffUnit, approverSignOffId: string, override: Record<string, unknown> = {}) => ({
  idempotency_key: crypto.randomUUID(),
  unit: unitBody(unit),
  approver_sign_off_id: approverSignOffId,
  ...override,
});

let counter = 0;
const nextTag = (prefix: string): string => {
  counter += 1;
  return `${prefix}${counter}`;
};

/** The id of a unit other than `unitId`, for a PO line in another unit (C3-R2-F2). It takes a seeded unit, or creates one tagged `WOSG-`. */
export async function otherUnitId(unitId: number): Promise<number> {
  const other = await prisma.unit.findFirst({ where: { id: { not: unitId } }, select: { id: true } });
  if (other) return other.id;
  return (await prisma.unit.upsert({ where: { slug: "wosg-t34-other-unit" }, create: { slug: "wosg-t34-other-unit", name: "WOSG-T34-OTHER" }, update: {}, select: { id: true } })).id;
}

/** One RM item of the kind and its General WO of `quantity` in the month of the unit. */
export async function seedWorkOrder(unit: SignOffUnit, quantity: number, kind: PreferredKind = "FFO", prefix = "T32W") {
  const item = await createItemRm(nextTag(prefix), kind);
  const order = await createWorkOrder(item.id, quantity, { period: { month: unit.month, year: unit.year } });
  return { item, order };
}

/** A PO line of a new supplier with one allocation of `workOrderId`. The PO is a DRAFT; `open_qty` is the line quantity. */
export async function seedPoLine(itemId: string, workOrderId: number, quantity: number, options: { cancelledQty?: number } = {}) {
  const key = nextTag("t32p");
  const supplier = await createSupplier(key, "LOCAL");
  const created = await createPoLine({
    key, supplierId: supplier.id, currency: "IDR", itemId,
    allocations: [{ workOrderId, qty: quantity, ...(options.cancelledQty === undefined ? {} : { cancelledQty: options.cancelledQty }) }],
  });
  return { ...created, supplier };
}

/** Moves the PO of a fixture line to `status` with a number, so a WO allocation on it is a linked or a floor allocation (BR13, BR12). */
export async function setPoState(poId: string, status: "DRAFT" | "PENDING_APPROVAL" | "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED", poNumber: string | null = null): Promise<void> {
  await prisma.purchaseOrder.update({ where: { id: poId }, data: { status, po_number: poNumber } });
}

/** The settled state of a PO line (BR15: open quantity 0): the whole line quantity cancelled, the PO CANCELLED. */
export async function settleLine(lineId: string, quantity: number): Promise<void> {
  await cancelPoOfLine(lineId, quantity);
  await prisma.pOWorkOrderAllocation.updateMany({ where: { po_item_id: lineId }, data: { cancelled_qty: new Prisma.Decimal(quantity) } });
}

/** The APPROVER row of the unit stamps each allocation of the lines, with the Priority snapshot, as the approve writes them. */
export async function stampAllocations(lineIds: string[], approverId: string): Promise<void> {
  await prisma.pOWorkOrderAllocation.updateMany({
    where: { po_item_id: { in: lineIds } },
    data: { recommendation_sign_off_id: approverId, work_order_priority: "NON_PRIORITY" },
  });
}

/**
 * Puts a PO line on the item of a WO and proves it (T1-R1-F4): an allocation links a WO to a line of ITS item. A PO fixture makes a
 * new item for each line, so a test that allocates a WO there must move the line onto the item of the WO first. The line unit follows the
 * item unit (the ratio of the fixture line is 1/1); the receipt, the cancel, and the revise then run on a realistic link.
 */
export async function putLineOnItemOf(poItemId: string, workOrderId: number): Promise<void> {
  const order = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: workOrderId }, select: { item_id: true } });
  const item = await prisma.item.findUniqueOrThrow({ where: { id: order.item_id as string }, select: { id: true, unit_id: true } });
  await prisma.purchaseOrderItem.update({ where: { id: poItemId }, data: { item_id: item.id, unit_id: item.unit_id } });
  const line = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: poItemId }, select: { item_id: true } });
  if (line.item_id !== order.item_id) throw new Error(`PO line ${poItemId} is not on the item of WO ${workOrderId}`);
}

/**
 * An APPROVED unit whose one WO holds an allocation on an existing PO line (a line that another fixture made, for example a
 * legacy RM line with open quantity). The allocation carries the APPROVER row, as the approve writes it.
 */
export async function approvedUnitOnLine(unit: SignOffUnit, poItemId: string, allocatedQty: number, prefix = "T32L", options: { sameItem?: boolean } = {}) {
  const wo = await seedWorkOrder(unit, allocatedQty, "FFO", prefix);
  // `sameItem`: the line moves onto the item of the WO (T1-R1-F4). A test whose line posts stock keeps the line item: its cleanup knows that item only.
  if (options.sameItem) await putLineOnItemOf(poItemId, wo.order.id);
  const { maker, approver } = await setRecommendationStage(unit, "APPROVED");
  await prisma.pOWorkOrderAllocation.create({
    data: {
      work_order_id: wo.order.id, po_item_id: poItemId, allocated_qty: new Prisma.Decimal(allocatedQty), created_by: "t32.fixture@wosg.test",
      recommendation_sign_off_id: approver!.id, work_order_priority: "NON_PRIORITY",
    },
  });
  return { wo, maker: maker!, approver: approver! };
}

/**
 * An APPROVED unit: the WOs are APPROVED (the stage fixture sets the approval columns), and each `lines[]` entry gives its WO
 * a PO line that is open (a DRAFT PO of the line quantity) or settled (cancelled).
 */
export async function approvedUnit(
  unit: SignOffUnit,
  options: { quantities?: number[]; lines?: Array<{ wo: number; quantity: number; settled: boolean }>; kind?: PreferredKind; prefix?: string } = {},
) {
  const seeded = [];
  for (const quantity of options.quantities ?? [30]) seeded.push(await seedWorkOrder(unit, quantity, options.kind ?? "FFO", options.prefix));
  const poLines = [];
  for (const line of options.lines ?? []) {
    const wo = seeded[line.wo]!;
    poLines.push({ ...(await seedPoLine(wo.item.id, wo.order.id, line.quantity)), settled: line.settled, wo });
  }
  const { maker, approver } = await setRecommendationStage(unit, "APPROVED");
  await stampAllocations(poLines.map((line) => line.item.id), approver!.id);
  for (const line of poLines) if (line.settled) await settleLine(line.item.id, Number(line.item.ordered_qty));
  return { seeded, poLines, maker: maker!, approver: approver! };
}
