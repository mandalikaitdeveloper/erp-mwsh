import { afterAll, afterEach, beforeAll, describe, expect, setSystemTime, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { createDraft } from "../../../modules/application/purchase/po/po.service.js";
import { cancelRemainderForTest } from "../../fixtures/cancel-remainder.js";
import { approvePurchaseOrderData, submitCompleteDraft } from "./po-gate.fixture.js";
import { poItemFixture } from "./po-item.fixture.js";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import type { RequestUser } from "../../../types/index.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { withSupplierShareHeld } from "../../forecast/recommendation/recommendation.po-lock-probe.js";
import { ACTOR_EMAIL, KEY, cleanupT27, tokenWith } from "../../forecast/recommendation/recommendation.fixtures.js";
import { approvedUnitOnLine, postRevise, reviseBody } from "../../forecast/recommendation/recommendation.revise.fixtures.js";
import { cleanupReceiptFixtures, seedLegacyReceipt, seedOrderedPo } from "../receipt/receipt.fixtures.js";

// T32 (be-core): the supplier-first lock order of the Purchase `lockPurchaseOrder` and of the receipt reversal `postReversalTransaction`
// (flow.md → Lock order, item 4; N16, N18, SB1, SC6, SD6, SE4, SF1, P2-R9-F1, P2-R26-F1, P2-R27-F1, P2-R28-F2, P2-R29-F1). The revise holds the supplier
// row (3) before it asks for the PO row (4). A writer that holds the PO row and then asks for the supplier row deadlocks with it. A second connection
// holds the supplier row `FOR SHARE`; the writer starts and waits for it; a third connection locks the PO row `FOR UPDATE NOWAIT`. It succeeds only when
// the waiting writer holds no PO row. The unit of this file sits in 2070, far from the periods of the other files.
const YEAR = 2070;
const unit: SignOffUnit = { scope: "RM_GROUP", group: "FFO", month: 1, year: YEAR };
const ACTOR = "po-lock-order@test.local";
const SYSTEM_ACTOR: RequestUser = { id: "test", role: "system", perms: [], email: ACTOR, is_system: true };

let reverseToken: string;
let submitToken: string;
const cleanup = async () => {
  await cleanupReceiptFixtures();
  await cleanupT27();
  await prisma.recommendationActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: "recommendation:" } } });
};
beforeAll(async () => {
  await cleanup();
  reverseToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:reverse"], is_system: false, email: ACTOR });
  submitToken = await tokenWith([KEY.submit]);
});
afterEach(cleanup);
afterAll(cleanup);

const supplierOf = async (poId: string): Promise<number> => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: poId }, select: { supplier_id: true } })).supplier_id;

const reverseRequest = async (receiptSlug: string, itemSlug: string, poVersion: number): Promise<Response> =>
  app.request(`/api/app/purchase/po/receipts/${receiptSlug}/reverse`, {
    method: "POST",
    headers: { Authorization: `Bearer ${reverseToken}`, "content-type": "application/json" },
    body: JSON.stringify({ expected_version: poVersion, idempotency_key: crypto.randomUUID(), receipt_item_slug: itemSlug, reason: "Koreksi penerimaan" }),
  });

const errorOf = async (res: Response): Promise<{ status: number; code: string | undefined }> => ({ status: res.status, code: ((await res.json()) as { code?: string }).code });

/** A legacy RM line that is received 4 of 10, so open quantity is left (6). */
async function partlyReceivedPo() {
  const po = await seedOrderedPo({ version: 1, ordered_quantities: [10] });
  const receipt = await seedLegacyReceipt(po, [{ item_index: 0, qty: 4 }]);
  return { po, receipt };
}

describe("the Purchase lockPurchaseOrder takes the supplier row before the PO row (SB1, SD6, N18)", () => {
  const RUN = Date.now().toString(36).slice(-6);
  const fixture = poItemFixture(`LKO${RUN}-`);
  // The PO date rules read the clock, so the clock is fixed for this case only (the pg probes use real timers).
  const FIXED_NOW = new Date("2026-11-15T03:00:00.000Z");
  const poCleanup = async () => {
    await fixture.cleanup();
    await prisma.warehouse.deleteMany({ where: { slug: `lko-${RUN}` } });
  };
  afterEach(poCleanup);
  afterAll(poCleanup);

  test("while the supplier row is held, a cancel waits on it and holds no PO row; after the release it commits and no transaction answers 40P01", async () => {
    setSystemTime(FIXED_NOW);
    try {
      await prisma.warehouse.create({ data: { slug: `lko-${RUN}`, name: `LKO ${RUN}`, type: ["RAW_MATERIAL"], updated_by: ACTOR } });
      const supplier = await fixture.createSupplier("A");
      const rm = await fixture.createItem(`LKO${RUN}-RM`);
      await fixture.linkSupplier(rm.id, supplier.id, 1000);
      const draft = await createDraft({
        supplier_slug: supplier.slug, po_date: FIXED_NOW, destination_warehouse_slug: `lko-${RUN}`,
        items: [fixture.itemLine(rm, { ordered_qty: 5, manual_qty: 5, manual_reason: "Stok cadangan", unit_price: 1000, allocations: [] })],
      }, SYSTEM_ACTOR, undefined, ACTOR);
      const submitted = await submitCompleteDraft(draft.slug, { expected_version: 1 }, SYSTEM_ACTOR, "submitter@test.local");
      const ordered = await approvePurchaseOrderData(draft.slug, { expected_version: submitted.version }, SYSTEM_ACTOR, "approver@test.local");
      const line = ordered.items![0]!;
      const poId = (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug }, select: { id: true } })).id;
      const cancellation = { item_slug: line.slug, cancel_qty: 5, manual_cancel_qty: 5, allocation_cancellations: [] };

      const run = await withSupplierShareHeld(
        { supplierId: supplier.id, poId },
        () => cancelRemainderForTest(draft.slug, { expected_version: ordered.version, reason: "Supplier kurang stok", cancellations: [cancellation] }, SYSTEM_ACTOR, ACTOR),
      );

      expect(run.probe).toEqual({ ok: true });
      expect(run.settled).toMatchObject({ ok: true });
      expect((await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po_id: poId } })).cancelled_qty.toNumber()).toBe(5);
    } finally {
      setSystemTime();
    }
  });
});

describe("the receipt reversal takes the supplier row, then the PO row, on its whole path (SC6, SE4, SF1)", () => {
  useApprovalRelease();

  test("SC6, P2-R26-F1: a legacy partly received PO; the reversal waits on the supplier row and holds no PO row; the revise of a unit with an allocation on that PO runs while it waits; the reversal then answers 409 PURCHASE_RECEIPT_LEGACY_REVERSAL_REFUSED and no row changes", async () => {
    // C3-R1-F7 (P2-R28-F3): two lines on the same PO. Line 0 is the partly received legacy line that the reversal targets. Line 1
    // is closed (open quantity 0) and holds the allocation of the unit, so the revise commits while the reversal waits.
    const po = await seedOrderedPo({ version: 1, ordered_quantities: [10, 5] });
    const receipt = await seedLegacyReceipt(po, [{ item_index: 0, qty: 4 }]);
    await prisma.purchaseOrderItem.update({ where: { id: po.po_item_ids[1]! }, data: { cancelled_qty: 5 } });
    const { approver } = await approvedUnitOnLine(unit, po.po_item_ids[1]!, 5);
    const item = receipt.items[0]!;

    const run = await withSupplierShareHeld(
      { supplierId: await supplierOf(po.po_id), poId: po.po_id },
      () => reverseRequest(receipt.receipt_slug, item.slug, receipt.po_version),
      async () => {
        const res = await postRevise(reviseBody(unit, approver.id), submitToken);
        return errorOf(res);
      },
    );

    expect(run.probe).toEqual({ ok: true });
    // The revise holds the supplier row and the PO row `FOR SHARE` and commits; the waiting reversal holds neither (no deadlock).
    expect(run.during).toEqual({ status: 200, code: undefined });
    expect((await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: approver.id } })).end_reason).toBe("REVISED");
    expect(run.settled.ok).toBe(true);
    if (run.settled.ok) expect(await errorOf(run.settled.value)).toEqual({ status: 409, code: "PURCHASE_RECEIPT_LEGACY_REVERSAL_REFUSED" });
    expect(await prisma.purchaseReceiptItem.count({ where: { reversal_of_item_id: item.id } })).toBe(0);
    expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id } })).version).toBe(receipt.po_version);
  });

  test("SE4, P2-R28-F2: a non-legacy RM receipt item (stock_movement_id null) runs the same steps and then answers its current QC_RECEIPT_REQUIRED", async () => {
    const { po, receipt } = await partlyReceivedPo();
    const item = receipt.items[0]!;
    await prisma.purchaseReceiptItem.update({ where: { id: item.id }, data: { stock_movement_id: null } });

    const run = await withSupplierShareHeld(
      { supplierId: await supplierOf(po.po_id), poId: po.po_id },
      () => reverseRequest(receipt.receipt_slug, item.slug, receipt.po_version),
    );

    expect(run.probe).toEqual({ ok: true });
    expect(run.settled.ok).toBe(true);
    if (run.settled.ok) expect(await errorOf(run.settled.value)).toEqual({ status: 400, code: "QC_RECEIPT_REQUIRED" });
  });

  test("SF1, P2-R29-F1: a legacy receipt item that was reversed before still answers 409 PURCHASE_RECEIPT_ALREADY_REVERSED, not the legacy refusal; the lock order is the same", async () => {
    const { po, receipt } = await partlyReceivedPo();
    const item = receipt.items[0]!;
    await prisma.purchaseReceiptItem.create({
      data: {
        slug: `receipt-item-${crypto.randomUUID()}`, receipt_id: receipt.receipt_id, po_id: po.po_id, po_item_id: po.po_item_ids[0]!, type: "REVERSAL",
        qty: 4, missing_qty: 0, reversal_of_item_id: item.id, reversal_reason: "Sudah direversal", created_by: ACTOR,
      },
    });

    const run = await withSupplierShareHeld(
      { supplierId: await supplierOf(po.po_id), poId: po.po_id },
      () => reverseRequest(receipt.receipt_slug, item.slug, receipt.po_version),
    );

    expect(run.probe).toEqual({ ok: true });
    expect(run.settled.ok).toBe(true);
    if (run.settled.ok) expect(await errorOf(run.settled.value)).toEqual({ status: 409, code: "PURCHASE_RECEIPT_ALREADY_REVERSED" });
  });
});
