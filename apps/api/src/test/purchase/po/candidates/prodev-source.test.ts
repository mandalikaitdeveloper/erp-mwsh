import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { approveWorkOrdersBulk, listCandidates } from "../../../../modules/application/purchase/po/candidates/candidates.service.js";
import type { RequestUser } from "../../../../types/index.js";
import { ResponsePurchaseRmCandidateBulkApproveSchema } from "@erp/shared/purchase/po/candidates/candidates.schema";
import {
  ACTOR, LAUNCH, cleanupPurchaseProdev, createCandidateRm, createGeneralWorkOrder, createOpenProjection, createProdevWo, createSupplier,
} from "./prodev-source.fixture.js";

// T15: bucket source, correction null on a Prodev bucket, bulk self-approval (AC6, AB7, AB13, BR11, BR21).

const PRODEV_CREATOR = "prodev.creator@test.local";
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
const asActor = (email: string): RequestUser => ({ ...system, email });
const period = { month: LAUNCH.month, year: LAUNCH.year };

beforeEach(cleanupPurchaseProdev);
afterEach(cleanupPurchaseProdev);

async function seedRm(key: string) {
  const supplier = await createSupplier(key, "LOCAL");
  const rm = await createCandidateRm(`t15-${key}`, supplier.id);
  const projection = await createOpenProjection(key, rm);
  return { rm, projection };
}

describe("candidate bucket source (BR11, AC6)", () => {
  test("lists a General and a Prodev bucket of one RM, and the Prodev one names its Projection and FG", async () => {
    const { rm, projection } = await seedRm("src");
    const general = await createGeneralWorkOrder({ rmId: rm.id, quantity: 100 });
    const prodev = await createProdevWo({ rmId: rm.id, projectionId: projection.projectionId, quantity: 40 });

    const buckets = (await listCandidates("LOCAL", period, system)).filter((bucket) => bucket.rm_slug === rm.slug);

    const byWorkOrder = new Map(buckets.map((bucket) => [bucket.work_order_id, bucket]));
    expect(byWorkOrder.get(general.id)?.work_order_source).toEqual({ kind: "GENERAL" });
    expect(byWorkOrder.get(prodev.id)?.work_order_source).toEqual({
      kind: "PRODEV", projection_id: projection.projectionId, name: projection.name, fg_names: [projection.fgName], finished: false,
    });
  });

  test("marks the source finished once the Projection is FINISHED", async () => {
    const { rm, projection } = await seedRm("fin");
    const prodev = await createProdevWo({ rmId: rm.id, projectionId: projection.projectionId, quantity: 40 });
    await prisma.prodevProjection.update({ where: { id: projection.projectionId }, data: { status: "FINISHED" } });

    const bucket = (await listCandidates("LOCAL", period, system)).find((row) => row.work_order_id === prodev.id);

    expect(bucket?.work_order_source).toMatchObject({ kind: "PRODEV", finished: true });
  });

  test("a bucket without Prodev work has only the General source", async () => {
    const supplier = await createSupplier("gen", "LOCAL");
    const rm = await createCandidateRm("t15-gen", supplier.id);
    const general = await createGeneralWorkOrder({ rmId: rm.id, quantity: 10 });

    const buckets = (await listCandidates("LOCAL", period, system)).filter((bucket) => bucket.rm_slug === rm.slug);

    expect(buckets.map((bucket) => [bucket.work_order_id, bucket.work_order_source])).toEqual([[general.id, { kind: "GENERAL" }]]);
  });

  test("keeps the General correction and gives a Prodev bucket correction null (BR21)", async () => {
    const { rm, projection } = await seedRm("cor");
    const general = await createGeneralWorkOrder({ rmId: rm.id, quantity: 100 });
    const prodev = await createProdevWo({ rmId: rm.id, projectionId: projection.projectionId, quantity: 40 });
    await prisma.rMRecommendationCorrection.create({ data: { rm_id: rm.id, ...period, quantity: 55, reason: "General only", created_by: ACTOR } });

    const buckets = await listCandidates("LOCAL", period, system);

    expect(buckets.find((row) => row.work_order_id === general.id)?.correction).toMatchObject({ quantity: 55, reason: "General only" });
    expect(buckets.find((row) => row.work_order_id === prodev.id)?.correction).toBeNull();
  });
});

describe("bulk approval self-approval guard (BR21, AB13, N9)", () => {
  test("fails the row of a Prodev Work Order that the actor created or last updated, and approves the others", async () => {
    const { rm, projection } = await seedRm("blk");
    const createdByActor = await createProdevWo({ rmId: rm.id, projectionId: projection.projectionId, quantity: 10, status: "DRAFT", createdBy: ACTOR, month: 7 });
    const updatedByActor = await createProdevWo({ rmId: rm.id, projectionId: projection.projectionId, quantity: 10, status: "DRAFT", createdBy: PRODEV_CREATOR, updatedBy: ACTOR, month: 8 });
    const foreign = await createProdevWo({ rmId: rm.id, projectionId: projection.projectionId, quantity: 10, status: "DRAFT", createdBy: PRODEV_CREATOR, month: 9 });
    const general = await createGeneralWorkOrder({ rmId: rm.id, quantity: 10, status: "DRAFT", createdBy: ACTOR });
    const rows = [createdByActor, updatedByActor, foreign, general].map((wo) => ({ work_order_id: wo.id, expected_version: wo.version }));

    const result = ResponsePurchaseRmCandidateBulkApproveSchema.parse(await approveWorkOrdersBulk("LOCAL", { rows }, system, ACTOR));

    const byId = new Map(result.results.map((row) => [row.work_order_id, row]));
    expect(byId.get(createdByActor.id)).toMatchObject({ status: "FAILED", code: "SELF_APPROVAL" });
    expect(byId.get(updatedByActor.id)).toMatchObject({ status: "FAILED", code: "SELF_APPROVAL" });
    expect(byId.get(foreign.id)?.status).toBe("APPROVED");
    expect(byId.get(general.id)?.status).toBe("APPROVED");
    const stored = await prisma.rMWorkOrder.findMany({ where: { id: { in: [createdByActor.id, updatedByActor.id] } } });
    expect(stored.map((wo) => wo.status)).toEqual(["DRAFT", "DRAFT"]);
    expect(stored.every((wo) => wo.approved_by === null)).toBe(true);
  });
});

describe("candidate approve routes (AB7, AB13)", () => {
  const post = async (token: string, rmSlug: string, body: object) => app.request(`/api/app/purchase/po/candidates/general/local/${rmSlug}/work-order/approve`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const token = (perms: string[], email: string) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });

  test("AB7: approve without the category key is 403 and the Work Order stays DRAFT", async () => {
    const { rm, projection } = await seedRm("ab7");
    const prodev = await createProdevWo({ rmId: rm.id, projectionId: projection.projectionId, quantity: 10, status: "DRAFT" });

    const response = await post(await token(["purchase:po:local:read"], "planner@test.local"), rm.slug, { work_order_id: prodev.id, expected_version: prodev.version, ...period });

    expect(response.status).toBe(403);
    expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: prodev.id } })).status).toBe("DRAFT");
  });

  test("AB13: the creator and the last updater get 403, another approver gets 200", async () => {
    const { rm, projection } = await seedRm("ab13");
    const prodev = await createProdevWo({ rmId: rm.id, projectionId: projection.projectionId, quantity: 10, status: "DRAFT", createdBy: PRODEV_CREATOR, updatedBy: "editor@test.local" });
    const perms = ["purchase:po:local:read", "purchase:po:local:candidate-approve"];
    const body = { work_order_id: prodev.id, expected_version: prodev.version, ...period };

    expect((await post(await token(perms, PRODEV_CREATOR), rm.slug, body)).status).toBe(403);
    expect((await post(await token(perms, "editor@test.local"), rm.slug, body)).status).toBe(403);
    expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: prodev.id } })).status).toBe("DRAFT");
    expect((await post(await token(perms, "planner@test.local"), rm.slug, body)).status).toBe(200);
  });
});
