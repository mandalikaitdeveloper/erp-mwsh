import { afterEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { legacyRmStock, legacyStockMovement } from "../../fixtures/legacy-rows.js";
import { reverseReceiptWithReplayInfo } from "../../../modules/application/purchase/po/receipt/receipt.service.js";
import type { RequestUser } from "../../../types/index.js";
import { cleanupReceiptFixtures, seedOrderedPo, seedLegacyReceipt, seedReceivedPo } from "./receipt.fixtures.js";

// Q24 (item S12b): a receipt posted before the cutover (stock in the frozen legacy ledger) is never reversed.
// OLD-ROW guard (legacy-rows.ts): the old receipt is the subject of the rule, so the test reads the frozen ledger.
const ACTOR = "purchase-receipt-q24@test.local";
const SYSTEM_ACTOR: RequestUser = { id: "test", role: "system", perms: [], email: ACTOR, is_system: true };

afterEach(cleanupReceiptFixtures);

const reverse = (
  receiptSlug: string,
  fixture: { po_version: number },
  itemSlug: string,
  overrides: { expected_version?: number; idempotency_key?: string } = {},
) => reverseReceiptWithReplayInfo(receiptSlug, {
  expected_version: overrides.expected_version ?? fixture.po_version,
  idempotency_key: overrides.idempotency_key ?? crypto.randomUUID(),
  receipt_item_slug: itemSlug,
  reason: "Koreksi penerimaan",
}, ACTOR, SYSTEM_ACTOR);

describe("Q24: reversal of a pre-cutover receipt", () => {
  test("refuses with 409 and changes no stock, receipt, or PO state", async () => {
    const fixture = await seedReceivedPo();
    const stockBefore = await legacyRmStock.findMany({
      where: { rm_id: fixture.rm_id, location_id: fixture.warehouse_id },
      orderBy: { period_month: "asc" },
      select: { period_month: true, qty: true, qty_before: true },
    });
    const poBefore = await prisma.purchaseOrder.findUniqueOrThrow({
      where: { id: fixture.po_id },
      select: { status: true, version: true },
    });

    await expect(reverse(fixture.receipt_slug, fixture, fixture.receipt_item_slug)).rejects.toMatchObject({
      statusCode: 409,
      code: "PURCHASE_RECEIPT_LEGACY_REVERSAL_REFUSED",
      message: expect.stringContaining("penyesuaian stok item"),
    });

    expect(await legacyRmStock.findMany({
      where: { rm_id: fixture.rm_id, location_id: fixture.warehouse_id },
      orderBy: { period_month: "asc" },
      select: { period_month: true, qty: true, qty_before: true },
    })).toEqual(stockBefore);
    expect(await prisma.purchaseReceiptItem.count({ where: { reversal_of_item_id: fixture.receipt_item_id } })).toBe(0);
    expect(await legacyStockMovement.count({ where: { correction_of_id: fixture.original_movement_id } })).toBe(0);
    expect(await prisma.purchaseOrder.findUniqueOrThrow({
      where: { id: fixture.po_id },
      select: { status: true, version: true },
    })).toEqual(poBefore);
  });

  test("keeps the stale expected_version answer ahead of the refusal", async () => {
    const fixture = await seedReceivedPo();

    await expect(reverse(fixture.receipt_slug, fixture, fixture.receipt_item_slug, { expected_version: 99 }))
      .rejects.toMatchObject({ statusCode: 409, code: expect.not.stringMatching("LEGACY_REVERSAL") });
  });

  test("keeps the no-physical-receipt answer for a missing-only line", async () => {
    const po = await seedOrderedPo({ version: 1, ordered_quantities: [10] });
    const receipt = await seedLegacyReceipt(po, [{ item_index: 0, qty: 0, missing_qty: 4 }]);

    await expect(reverse(receipt.receipt_slug, receipt, receipt.items[0]!.slug)).rejects.toMatchObject({
      statusCode: 422,
      message: "Receipt tanpa penerimaan fisik tidak dapat direversal",
    });
  });

  test("a receipt item without a legacy movement is corrected through QC Incoming", async () => {
    const fixture = await seedReceivedPo();
    await prisma.purchaseReceiptItem.update({ where: { id: fixture.receipt_item_id }, data: { stock_movement_id: null } });

    await expect(reverse(fixture.receipt_slug, fixture, fixture.receipt_item_slug)).rejects.toMatchObject({
      statusCode: 400,
      code: "QC_RECEIPT_REQUIRED",
    });
  });
});
