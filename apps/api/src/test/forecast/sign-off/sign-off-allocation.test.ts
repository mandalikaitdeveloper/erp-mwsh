import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import { loadUnitContent, type SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { signOff, viewSignOff } from "../../../modules/application/forecast/internal/sign-off/sign-off.shared.js";
import { addToDraft } from "../../../modules/application/purchase/po/candidates/candidates.service.js";
import type { RequestUser } from "../../../types/index.js";
import { PERIOD, approve, cleanupSignOff, createRm, createSigner, createWorkOrder } from "./sign-off.fixtures.js";

spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://cdn.test/${key}`);

// AC16 (PO allocation part): a PO that allocates an APPROVED WO leaves the sign-off valid. The allocation comes from the
// real "Tambah ke PO" service path, never from a row inserted into po_work_order_allocations.
const DISCONTINUE_UNIT: SignOffUnit = { scope: "DISCONTINUE", ...PERIOD };
const system: RequestUser = { id: "system", role: "staff", perms: [], email: "wosg.po@wosg.test", is_system: true };

beforeEach(cleanupSignOff);
afterAll(cleanupSignOff);

describe("AC16: a PO allocation does not move the fingerprint", () => {
  test("the sign-off of the unit stays VALID after Tambah ke PO allocates the approved WO", async () => {
    const planner = await createSigner("PlannerA", { signature: true });
    const approver = await createSigner("ApproverC", { signature: true });
    // Item Work Orders cannot join a PO until S4 (BR15), so the unit under test is the Discontinue unit of an old RM Work Order.
    const rm = await createRm("ALLOC1", "FP_LOCAL");
    const wo = await approve((await createWorkOrder(rm.id, 100, { source: "DISCONTINUE" })).id, approver);
    const signed = (await loadUnitContent(prisma, DISCONTINUE_UNIT)).fingerprint;
    await signOff(prisma, DISCONTINUE_UNIT, signed, planner.actor);
    // BR28: an allocation needs a DIRILIS unit, so the approver row exists (the maker row stays the signer under test).
    await prisma.recommendationSignOff.create({ data: {
      scope: "DISCONTINUE", month: PERIOD.month, year: PERIOD.year, planning_group: null, fingerprint: signed,
      role: "APPROVER", signer_account_id: approver.actor.id, signer_email: approver.email, signer_name: "ApproverC",
    } });
    const link = await prisma.supplierMaterial.findFirstOrThrow({ where: { raw_material_id: rm.id, is_preferred: true }, select: { supplier: { select: { slug: true } } } });

    const { data: draft } = await addToDraft(
      "LOCAL",
      rm.slug,
      {
        supplier_slug: link.supplier.slug, qty: 40, unit_price: 1000, currency: "IDR",
        work_order_id: wo.id, expected_work_order_version: wo.version, ...PERIOD, idempotency_key: randomUUID(),
      },
      system,
      system.email,
    );

    expect(draft.slug).toBeTruthy();
    expect(await prisma.pOWorkOrderAllocation.count({ where: { work_order_id: wo.id } })).toBe(1);
    expect((await loadUnitContent(prisma, DISCONTINUE_UNIT)).fingerprint).toBe(signed);
    expect(await viewSignOff(prisma, DISCONTINUE_UNIT)).toMatchObject({ status: "VALID", signer_email: planner.email, fingerprint: signed });
  });
});
