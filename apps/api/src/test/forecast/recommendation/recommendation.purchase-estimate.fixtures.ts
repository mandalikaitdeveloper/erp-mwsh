import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import type { RecommendationStage, StageSigner } from "../../fixtures/recommendation-units.js";
import { createItemRm, createWorkOrder, setPreferred } from "../sign-off/sign-off.fixtures.js";
import { createPoLine } from "../../purchase/po/candidates/prodev-source.fixture.js";

// Fixtures of the Estimasi Pembelian read (purchase-estimate T8): preferred supplier rows with a price, exchange-rate rows
// (the WO snapshot and the master row), and allocations. It builds on the sign-off fixtures (items and WOs of the "WOSG-" prefix)
// and on `src/test/fixtures/recommendation-units.ts` (stages, legacy units), which it reads without a change.
// Every period of the estimate tests is in a year of its own, far from the periods of other files: a unit covers the whole month.

export type Currency = "IDR" | "USD" | "CNY" | "EUR" | "JPY";
export type PriceSpec = { unitPrice: number | string; currency: Currency; minBuy?: number | null };
export type PlanningKind = "FFO" | "FP_IMPORT" | "FP_LOCAL";

/** The signers of AC9: a name with the role in brackets, an email that the "@wosg.test" cleanup finds. */
export const MAKER_SIGNER: StageSigner = { accountId: "estimate-maker", email: "rina.estimate@wosg.test", name: "Rina (PPIC)" };
export const APPROVER_SIGNER: StageSigner = { accountId: "estimate-approver", email: "budi.estimate@wosg.test", name: "Budi (Manager SC)" };

/**
 * An RM item of a planning group. `price` sets the preferred supplier row; `null` removes every supplier, so the item has no price
 * and its category fallback puts it in FP_IMPORT (so use it in an FP_IMPORT unit).
 */
export async function pricedItem(suffix: string, kind: PlanningKind, price: PriceSpec | null) {
  if (price === null) {
    const item = await createItemRm(suffix, "NONE");
    await setPreferred(item.id, "NONE");
    return item;
  }
  const item = await createItemRm(suffix, kind);
  await prisma.itemSupplier.updateMany({
    where: { item_id: item.id, is_preferred: true },
    data: { unit_price: new Prisma.Decimal(price.unitPrice), currency: price.currency, min_buy: price.minBuy === undefined || price.minBuy === null ? null : new Prisma.Decimal(price.minBuy) },
  });
  return item;
}

/** An item whose preferred supplier is deleted: it has no price and falls to the FP_IMPORT fallback (use it in an FP_IMPORT unit). */
export async function itemWithDeletedSupplier(suffix: string, price: PriceSpec) {
  const item = await pricedItem(suffix, "FP_IMPORT", price);
  const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: item.id, is_preferred: true } });
  await prisma.supplier.update({ where: { id: link.supplier_id }, data: { deleted_at: new Date() } });
  return item;
}

/** An APPROVED WO of an item in a period. */
export const approvedWorkOrder = (itemId: string, quantity: number, period: { month: number; year: number }) =>
  createWorkOrder(itemId, quantity, { period: { month: period.month, year: period.year }, status: "APPROVED" });

// --- Exchange rates ---

const rateIds = new Set<string>();
/** Far in the future, so the row is the latest master row whatever other rows exist; it is never stale. */
export const FAR_FUTURE = new Date(Date.now() + 10 * 365 * 24 * 60 * 60 * 1000);

export type RateSpec = { usd?: number; cny?: number; eur?: number; jpy?: number | null; fetchedAt?: Date };

/** One master row (the snapshot of a WO or the live row). A rate of 0 is stored as is: it is not usable. */
export async function createRate(spec: RateSpec): Promise<{ id: string; fetched_at: Date }> {
  const row = await prisma.exchangeRateHistory.create({
    data: {
      usd_sell: new Prisma.Decimal(spec.usd ?? 16000), cny_sell: new Prisma.Decimal(spec.cny ?? 2200), eur_sell: new Prisma.Decimal(spec.eur ?? 17500),
      jpy_sell: spec.jpy === null ? null : new Prisma.Decimal(spec.jpy ?? 110), fetched_at: spec.fetchedAt ?? FAR_FUTURE,
    },
    select: { id: true, fetched_at: true },
  });
  rateIds.add(row.id);
  return row;
}

/** Points the snapshot of a WO at a master row (the approval locks it, BR5). */
export const setSnapshot = (workOrderId: number, rateId: string) =>
  prisma.rMWorkOrder.update({ where: { id: workOrderId }, data: { exchange_rate_history_id: rateId } });

/** Deletes the rows that `createRate` made. Run it after the WO cleanup: a WO restricts its snapshot row. */
export async function cleanupRates(): Promise<void> {
  const ids = [...rateIds];
  rateIds.clear();
  if (ids.length > 0) await prisma.exchangeRateHistory.deleteMany({ where: { id: { in: ids } } });
}

// --- Allocations ---

let lineSequence = 0;

/** A PO line (any PO status) that allocates `qty` of a WO to the preferred supplier of the item; `cancelledQty` of it is cancelled. Returns the line id. */
export async function allocate(itemId: string, workOrderId: number, qty: number, cancelledQty = 0): Promise<string> {
  const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: itemId, is_preferred: true } });
  const { item } = await createPoLine({ key: `pe${(lineSequence += 1)}`, supplierId: link.supplier_id, currency: "IDR", itemId, allocations: [{ workOrderId, qty, cancelledQty }] });
  return item.id;
}

/** An empty PO line that a stage fixture allocates into. */
export async function emptyLine(itemId: string, orderedQty: number): Promise<string> {
  const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: itemId, is_preferred: true } });
  const { item } = await createPoLine({ key: `pe${(lineSequence += 1)}`, supplierId: link.supplier_id, currency: "IDR", itemId, allocations: [], orderedQty });
  return item.id;
}

export type { RecommendationStage };
