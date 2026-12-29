import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { createDraft } from "../../../modules/application/purchase/po/po.service.js";
import { cancelRemainderForTest } from "../../fixtures/cancel-remainder.js";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import type { RequestUser } from "../../../types/index.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { approvePurchaseOrderData, submitCompleteDraft } from "../../purchase/po/po-gate.fixture.js";
import { poItemFixture } from "../../purchase/po/po-item.fixture.js";
import { countedAs, countItem, NO_WEIGHT } from "../../qc/incoming/incoming.count-body.fixture.js";
import {
  arriveShipmentOf, cleanupCoverage, countLot, incomingOf, raceBehindPoLock, receivePhysical, seedCountPo, seedCoverageWarehouse, type IncomingView,
} from "../../qc/incoming/incoming.coverage.fixture.js";
import { SYSTEM_ACTOR } from "../../qc/incoming/incoming.fixture.js";
import { cleanupQcItemFixture, receiveAtQc, seedItemQcContext, shipToQc } from "../../qc/qc-item.fixture.js";
import { openQtyOfPoLine } from "../sign-off/recommendation-flow.fixtures.js";
import { actionRowsOf, stageNow } from "./recommendation.action.fixtures.js";
import { KEY, cleanupT27, tokenWith } from "./recommendation.fixtures.js";
import { approvedUnitOnLine, postRevise, reviseBody } from "./recommendation.revise.fixtures.js";

// T32 (be-core): the races of the revise against the PO writers (BR15, S3-F7, D14, PO3, P2-R12-F3). Each race holds the PO row from a second connection, starts
// the writer (it takes the supplier row, then queues on the PO row), then starts the revise (it queues on the supplier row, before it locks the PO row). The
// release lets the writer commit first. The revise then reads the open quantity after its PO lock: a read before the locks would have decided on the old value.
// The races against a draft replace, a draft delete, a PO cancel of the approve, and the approve are T75 and T76. The unit of this file sits in 2069.
const YEAR = 2069;
const unit: SignOffUnit = { scope: "RM_GROUP", group: "FFO", month: 1, year: YEAR };
const ACTOR = "revise-races@test.local";
const SYSTEM: RequestUser = { id: "test", role: "system", perms: [], email: ACTOR, is_system: true };

let submitToken: string;
const RUN = Date.now().toString(36).slice(-6);
const fixture = poItemFixture(`RRC${RUN}-`);
const cleanup = async () => {
  await prisma.pOWorkOrderAllocation.deleteMany({ where: { created_by: "t32.fixture@wosg.test" } });
  await cleanupCoverage();
  await cleanupQcItemFixture();
  await fixture.cleanup();
  await prisma.warehouse.deleteMany({ where: { slug: `rrc-${RUN}` } });
  await cleanupT27();
  await prisma.recommendationActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: "recommendation:" } } });
};
beforeAll(async () => {
  await cleanup();
  submitToken = await tokenWith([KEY.submit]);
});
beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

const reviseRequest = async (approverId: string) => {
  const res = await postRevise(reviseBody(unit, approverId), submitToken);
  const body = (await res.json()) as { code?: string; data?: { stage: string } };
  return { status: res.status, code: body.code, stage: body.data?.stage };
};

describe("the revise reads the open quantity after its PO lock", () => {
  useApprovalRelease();

  test("against a receipt: the writer takes the supplier row first and receives the last open 10 of the linked line; the revise waits on the supplier row, then reads open 0 and succeeds", async () => {
    const ctx = await seedItemQcContext({ ordered: [10] });
    const created = await shipToQc(ctx, 10);
    const line = ctx.po.po_item_ids[0]!;
    const { approver } = await approvedUnitOnLine(unit, line, 10);
    expect(await openQtyOfPoLine(line)).toBe(10);

    const [receipt, revise] = await raceBehindPoLock(ctx.po.po_id, () => receiveAtQc(ctx, created.slug, [{ qty: 10 }]), () => reviseRequest(approver.id));

    expect(receipt).toMatchObject({ ok: true });
    expect(revise).toEqual({ ok: true, value: { status: 200, code: undefined, stage: "REVISION_REQUIRED" } });
    expect(await openQtyOfPoLine(line)).toBe(0);
    expect(await stageNow(unit)).toBe("REVISION_REQUIRED");
  });

  test("against a QC count correction: the correction reopens the line (counted 10, corrected to 5); the revise then reads open 5 and succeeds (BR12), and the unit is in revision", async () => {
    const po = await seedCountPo(10);
    const warehouse = await seedCoverageWarehouse();
    const { incomingSlug } = await arriveShipmentOf(po, 10, warehouse);
    await receivePhysical(po, incomingSlug, 10);
    const counted = await countLot(incomingSlug, countedAs(10, "Sesuai"));
    const line = po.po_item_ids[0]!;
    const { approver } = await approvedUnitOnLine(unit, line, 10);
    expect(await openQtyOfPoLine(line)).toBe(0);
    const correction = (current: IncomingView): incomingService.CorrectIncomingInput => {
      const lot = current.items![0]!.lots[0]!;
      return {
        expected_version: current.version, expected_po_version: current.po.version, idempotency_key: crypto.randomUUID(), correction_kind: "COUNT",
        source_event_slug: lot.counts.at(-1)!.slug, reason: "Salah hitung", count_items: [countItem(lot, { ...countedAs(5, "Kurang 5"), ...NO_WEIGHT })],
      };
    };

    const [corrected, revise] = await raceBehindPoLock(po.po_id, () => incomingService.correct(incomingSlug, correction(counted), SYSTEM_ACTOR), () => reviseRequest(approver.id));

    expect(corrected).toMatchObject({ ok: true });
    expect(revise).toEqual({ ok: true, value: { status: 200, code: undefined, stage: "REVISION_REQUIRED" } });
    expect(await openQtyOfPoLine(line)).toBe(5);
    expect(await stageNow(unit)).toBe("REVISION_REQUIRED");
    expect((await incomingOf(incomingSlug)).items![0]!.lots[0]!.counts.map((count) => count.reversed)).toEqual([true, false]);
  });

  test("against a PO cancel of the base code: the cancel takes the supplier row first and cancels the open line; the revise waits, then reads open 0 and succeeds", async () => {
    const FIXED_NOW = new Date("2026-11-15T03:00:00.000Z");
    setSystemTime(FIXED_NOW);
    try {
      await prisma.warehouse.create({ data: { slug: `rrc-${RUN}`, name: `RRC ${RUN}`, type: ["RAW_MATERIAL"], updated_by: ACTOR } });
      const supplier = await fixture.createSupplier("A");
      const rm = await fixture.createItem(`RRC${RUN}-RM`);
      await fixture.linkSupplier(rm.id, supplier.id, 1000);
      const draft = await createDraft({
        supplier_slug: supplier.slug, po_date: FIXED_NOW, destination_warehouse_slug: `rrc-${RUN}`,
        items: [fixture.itemLine(rm, { ordered_qty: 5, manual_qty: 5, manual_reason: "Stok cadangan", unit_price: 1000, allocations: [] })],
      }, SYSTEM, undefined, ACTOR);
      const submitted = await submitCompleteDraft(draft.slug, { expected_version: 1 }, SYSTEM, "submitter@test.local");
      const ordered = await approvePurchaseOrderData(draft.slug, { expected_version: submitted.version }, SYSTEM, "approver@test.local");
      // The fixed clock is for the PO date rules of the setup only; the interactive transactions of the race need the real clock.
      setSystemTime();
      const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug }, select: { id: true } });
      const line = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po_id: po.id }, select: { id: true, slug: true } });
      const { approver } = await approvedUnitOnLine(unit, line.id, 5);
      expect(await openQtyOfPoLine(line.id)).toBe(5);
      const cancellation = { item_slug: line.slug, cancel_qty: 5, manual_cancel_qty: 5, allocation_cancellations: [] };

      const [cancelled, revise] = await raceBehindPoLock(
        po.id,
        () => cancelRemainderForTest(draft.slug, { expected_version: ordered.version, reason: "Supplier kurang stok", cancellations: [cancellation] }, SYSTEM, ACTOR),
        () => reviseRequest(approver.id),
      );

      expect(cancelled).toMatchObject({ ok: true });
      expect(revise).toEqual({ ok: true, value: { status: 200, code: undefined, stage: "REVISION_REQUIRED" } });
      expect(await openQtyOfPoLine(line.id)).toBe(0);
    } finally {
      setSystemTime();
    }
  });

  test("the revise that ran after a writer left no action request behind when it was refused", async () => {
    const po = await seedCountPo(10);
    const warehouse = await seedCoverageWarehouse();
    const { incomingSlug } = await arriveShipmentOf(po, 10, warehouse);
    await receivePhysical(po, incomingSlug, 10);
    const { approver } = await approvedUnitOnLine(unit, po.po_item_ids[0]!, 10);
    // BR12: an open line no longer refuses the revise; a stale approver row still does, and a refusal leaves no action request.
    expect(approver.id).toBeString();
    const body = reviseBody(unit, "00000000-0000-4000-8000-000000000000");

    const res = await postRevise(body, submitToken);

    expect([res.status, await actionRowsOf(body.idempotency_key)]).toEqual([409, []]);
  });
});
