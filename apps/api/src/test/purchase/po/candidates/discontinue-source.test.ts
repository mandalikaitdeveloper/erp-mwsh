import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { approveWorkOrdersBulk, listCandidates } from "../../../../modules/application/purchase/po/candidates/candidates.service.js";
import type { RequestUser } from "../../../../types/index.js";
import { ResponsePurchaseRmCandidateBulkApproveSchema } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { submitUnitsOf } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { ACTOR, LAUNCH, cleanupPurchaseProdev, createCandidateRm, createGeneralWorkOrder, createSupplier } from "./prodev-source.fixture.js";

// T3: a Discontinue Work Order is a candidate with its own source, no General correction, and General approval rules (BR11).

const CREATOR = "discontinue.creator@test.local";
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
const period = { month: LAUNCH.month, year: LAUNCH.year };

beforeEach(cleanupPurchaseProdev);
afterEach(cleanupPurchaseProdev);

async function seedRm(key: string) {
  const supplier = await createSupplier(key, "LOCAL");
  return createCandidateRm(`t3-${key}`, supplier.id);
}

const createDiscontinueWo = async (rmId: string, options: { quantity: number; status: "DRAFT" | "APPROVED"; month?: number }) => {
  const created = await prisma.rMWorkOrder.create({
    data: {
      rm_id: rmId, month: options.month ?? period.month, year: period.year, quantity: options.quantity, status: options.status,
      source: "DISCONTINUE", created_by: CREATOR, updated_by: CREATOR,
    },
  });
  await submitUnitsOf([created.id]); // the unit is DIAJUKAN: the WO is listed and approvable
  return created;
};

describe("Discontinue candidate source (BR11)", () => {
  test("lists a Discontinue bucket with kind DISCONTINUE and correction null while a General correction exists", async () => {
    const rm = await seedRm("src");
    const general = await createGeneralWorkOrder({ rmId: rm.id, quantity: 100 });
    const discontinue = await createDiscontinueWo(rm.id, { quantity: 30, status: "APPROVED" });
    await prisma.rMRecommendationCorrection.create({ data: { rm_id: rm.id, ...period, quantity: 55, reason: "General only", created_by: ACTOR } });

    const buckets = (await listCandidates("LOCAL", period, system)).filter((bucket) => bucket.rm_slug === rm.slug);

    const byWorkOrder = new Map(buckets.map((bucket) => [bucket.work_order_id, bucket]));
    expect(byWorkOrder.get(discontinue.id)?.work_order_source).toEqual({ kind: "DISCONTINUE" });
    expect(byWorkOrder.get(discontinue.id)?.correction).toBeNull();
    expect(byWorkOrder.get(general.id)?.work_order_source).toEqual({ kind: "GENERAL" });
    expect(byWorkOrder.get(general.id)?.correction).toMatchObject({ quantity: 55, reason: "General only" });
  });

  test("a Discontinue-only RM lists one Discontinue bucket and no General correction", async () => {
    const rm = await seedRm("only");
    const discontinue = await createDiscontinueWo(rm.id, { quantity: 30, status: "DRAFT" });
    await prisma.rMRecommendationCorrection.create({ data: { rm_id: rm.id, ...period, quantity: 55, reason: "General only", created_by: ACTOR } });

    const buckets = (await listCandidates("LOCAL", period, system)).filter((bucket) => bucket.rm_slug === rm.slug);

    expect(buckets.map((bucket) => [bucket.work_order_id, bucket.work_order_source, bucket.correction])).toEqual([[discontinue.id, { kind: "DISCONTINUE" }, null]]);
  });
});

describe("Discontinue approval follows the General rules (BR11)", () => {
  test("bulk: the creator of a Discontinue Work Order may approve it", async () => {
    const rm = await seedRm("blk");
    const discontinue = await createDiscontinueWo(rm.id, { quantity: 10, status: "DRAFT" });

    const result = ResponsePurchaseRmCandidateBulkApproveSchema.parse(
      await approveWorkOrdersBulk("LOCAL", { rows: [{ work_order_id: discontinue.id, expected_version: discontinue.version }] }, system, CREATOR),
    );

    expect(result.results[0]).toMatchObject({ work_order_id: discontinue.id, status: "APPROVED" });
  });

  test("single: the creator of a Discontinue Work Order gets 200", async () => {
    const rm = await seedRm("one");
    const discontinue = await createDiscontinueWo(rm.id, { quantity: 10, status: "DRAFT" });
    const token = await encryptAccess({
      sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:local:candidate-approve"], is_system: false, email: CREATOR,
    });

    const response = await app.request(`/api/app/purchase/po/candidates/general/local/${rm.slug}/work-order/approve`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ work_order_id: discontinue.id, expected_version: discontinue.version, ...period }),
    });

    expect(response.status).toBe(200);
    expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: discontinue.id } })).status).toBe("APPROVED");
  });
});
