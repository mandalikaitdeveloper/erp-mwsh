import { afterAll, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import { loadUnitContent, type SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { viewSignOff } from "../../../modules/application/forecast/internal/sign-off/sign-off.shared.js";
import { createDraft } from "../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../types/index.js";
import { markLegacyUnits } from "../../fixtures/recommendation-units.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { PERIOD, approve, cleanupSignOff, createItemRm, createSigner, createWorkOrder } from "./sign-off.fixtures.js";

// L1-R2-F1 (N9): a new "Tambah ke PO" request answers 503 before the release, so these tests run in the released state.
useApprovalRelease();

spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://cdn.test/${key}`);
// One serial process shares s3Lib across files: restore every spy of this file when it ends (L617).
afterAll(() => mock.restore());

// AC16 (PO allocation part): a PO that allocates an APPROVED WO leaves the sign-off valid. The allocation comes from the
// real "Tambah ke PO" service path, never from a row inserted into po_work_order_allocations.
const LOCAL_UNIT: SignOffUnit = { scope: "RM_GROUP", group: "FP_LOCAL", ...PERIOD };
const system: RequestUser = { id: "system", role: "staff", perms: [], email: "wosg.po@wosg.test", is_system: true };

beforeEach(cleanupSignOff);
afterAll(cleanupSignOff);

describe("AC16: a PO allocation does not move the fingerprint", () => {
  test("the sign-off of the unit stays VALID after Tambah ke PO allocates the approved WO", async () => {
    const planner = await createSigner("PlannerA", { signature: true });
    const approver = await createSigner("ApproverC", { signature: true });
    // "Tambah ke PO" takes item Work Orders only (BR4, T12): the unit under test is the FP_LOCAL unit of an item Work Order.
    const rm = await createItemRm("ALLOC1", "FP_LOCAL");
    const wo = await approve((await createWorkOrder(rm.id, 100)).id, approver);
    // A legacy unit with an open WO (recommendation approval BR20, BR27): the old maker sign works for it.
    await markLegacyUnits([LOCAL_UNIT]);
    const signed = (await loadUnitContent(prisma, LOCAL_UNIT)).fingerprint;
    // The old maker sign was removed (purchase-estimate BR14): the fixture writes the MAKER row the sign made.
    await prisma.recommendationSignOff.create({ data: {
      scope: "RM_GROUP", month: PERIOD.month, year: PERIOD.year, planning_group: "FP_LOCAL", fingerprint: signed,
      role: "MAKER", signer_account_id: planner.actor.id, signer_email: planner.email, signer_name: "PlannerA",
    } });
    // BR28: an allocation needs a DIRILIS unit, so the approver row exists (the maker row stays the signer under test).
    await prisma.recommendationSignOff.create({ data: {
      scope: "RM_GROUP", month: PERIOD.month, year: PERIOD.year, planning_group: "FP_LOCAL", fingerprint: signed,
      role: "APPROVER", signer_account_id: approver.actor.id, signer_email: approver.email, signer_name: "ApproverC",
    } });
    const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: rm.id, is_preferred: true }, select: { supplier: { select: { slug: true } } } });

    const unitId = (await prisma.item.findUniqueOrThrow({ where: { id: rm.id }, select: { unit_id: true } })).unit_id;
    const draft = await createDraft({
      supplier_slug: link.supplier.slug, po_date: new Date(Date.UTC(PERIOD.year, PERIOD.month - 1, 15)),
      items: [{ item_id: rm.id, unit_id: unitId, ordered_qty: 40, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: wo.id, allocated_qty: 40 }] }],
    }, system, undefined, system.email);

    expect(draft.slug).toBeTruthy();
    expect(await prisma.pOWorkOrderAllocation.count({ where: { work_order_id: wo.id } })).toBe(1);
    expect((await loadUnitContent(prisma, LOCAL_UNIT)).fingerprint).toBe(signed);
    expect(await viewSignOff(prisma, LOCAL_UNIT)).toMatchObject({ status: "VALID", signer_email: planner.email, fingerprint: signed });
  });
});
