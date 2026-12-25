import { afterAll, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { RequestPurchaseRmCandidateDraftActionSchema } from "@erp/shared/purchase/po/candidates/candidates.schema";
import * as legacyGuard from "../../../../modules/application/forecast/internal/sign-off/recommendation-legacy-guard.shared.js";
import { lockUnits } from "../../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import type { SignOffUnit } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import {
  addToDraft, approveWorkOrder, approveWorkOrdersBulk, deleteCorrection, saveCorrection,
} from "../../../../modules/application/purchase/po/candidates/candidates.service.js";
import { detailForWrite, replaceDraft } from "../../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../../types/index.js";
import { hashRequest } from "../../../../lib/idempotency.js";
import { holdLock, waitForLockWaiters } from "../../../fixtures/race.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import {
  approve, cleanupSignOff, createItemRm, createSigner, createWorkOrder, releaseUnitsOf, submitUnitsOf,
} from "../../../forecast/sign-off/sign-off.fixtures.js";
import { createPoLine } from "./prodev-source.fixture.js";

// T47 (recommendation approval be-legacy): every old Kandidat WO endpoint checks the unit of its own WO with the closure guard of
// T13 (README BR20, BR21, BR27; flow.md → Legacy closing; api.md → Legacy endpoints). A new-flow unit (no legacy row) answers
// 409 RECOMMENDATION_FLOW_UNIT, a finished legacy unit answers 409 RECOMMENDATION_LEGACY_CLOSED, an unfinished legacy unit
// works as before. A finished legacy unit here holds an APPROVED WO that is fully allocated and a DRAFT WO of quantity 0.
// The units of this file are in 2038, far from the periods of the other files.
const EMAIL = "wosg.legclose@wosg.test";
const system: RequestUser = { id: "system", role: "staff", perms: [], email: EMAIL, is_system: true };
const staff: RequestUser = { id: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:write", "purchase:po:local:read"], email: EMAIL, is_system: false };
const URL_BASE = "/api/app/purchase/po/candidates/general/local";
const IMPORT_BASE = "/api/app/purchase/po/candidates/general/import";
const FLOW_PERIOD = { month: 1, year: 2038 };
const FINISHED_PERIOD = { month: 2, year: 2038 };
const OPEN_PERIOD = { month: 3, year: 2038 };
const FLOW_UNIT = { statusCode: 409, code: "RECOMMENDATION_FLOW_UNIT" };
const LEGACY_CLOSED = { statusCode: 409, code: "RECOMMENDATION_LEGACY_CLOSED" };
const NOT_FOUND_MESSAGE = "Workorder tidak ditemukan";

const tokens = { approve: "", importApprove: "", correction: "", write: "", read: "" };
beforeAll(async () => {
  const sign = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: EMAIL });
  tokens.approve = await sign(["purchase:po:local:candidate-approve"]);
  tokens.importApprove = await sign(["purchase:po:import:candidate-approve"]);
  tokens.correction = await sign(["purchase:po:local:candidate-correction"]);
  tokens.write = await sign(["purchase:po:local:write"]);
  tokens.read = await sign(["purchase:po:local:read"]);
});
async function cleanup() {
  await prisma.loggingActivity.deleteMany({ where: { email: EMAIL } });
  await cleanupSignOff();
}
beforeEach(cleanup);
afterAll(cleanup);

type Period = { month: number; year: number };
let sequence = 0;
const nextKey = () => `lc${(sequence += 1)}`;
const unitOf = (period: Period, group: "FP_LOCAL" | "FP_IMPORT" = "FP_LOCAL"): SignOffUnit => ({ scope: "RM_GROUP", group, ...period });

/** A PO line that allocates `qty` of the WO of an item, on the preferred supplier of the item. */
async function allocate(itemId: string, workOrderId: number, qty: number, cancelledQty = 0) {
  const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: itemId, is_preferred: true } });
  return createPoLine({ key: nextKey(), supplierId: link.supplier_id, currency: "IDR", itemId, allocations: [{ workOrderId, qty, cancelledQty }] });
}

type Kind = "flow" | "open" | "finished";
/**
 * The unit case of the target item. `flow`: no legacy row, a DRAFT WO of 10. `open`: a legacy unit at DIAJUKAN with a DRAFT
 * WO of 10 (unfinished). `finished`: a legacy unit at DIAJUKAN where a filler WO of 10 is APPROVED and fully allocated and the
 * target WO has quantity 0, so every WO is placed (BR27).
 */
async function unitCase(kind: Kind, suffix: string, period: Period, group: "FP_LOCAL" | "FP_IMPORT" = "FP_LOCAL") {
  const item = await createItemRm(suffix, group);
  if (kind === "finished") {
    const filler = await createItemRm(`${suffix}F`, group);
    const full = await createWorkOrder(filler.id, 10, { period, status: "APPROVED" });
    await allocate(filler.id, full.id, 10);
    const wo = await createWorkOrder(item.id, 0, { period });
    await submitUnitsOf([wo.id, full.id]);
    return { item, wo, full, filler };
  }
  const wo = await createWorkOrder(item.id, 10, { period });
  if (kind === "open") await submitUnitsOf([wo.id]);
  return { item, wo, full: null, filler: null };
}

const post = (base: string, path: string, token: string | null, body: unknown, method = "POST") =>
  app.request(`${base}${path}`, {
    method,
    headers: { "content-type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
const approveBody = (wo: { id: number; version: number }, period: Period) => ({ ...period, work_order_id: wo.id, expected_version: wo.version });
const fresh = (id: number) => prisma.rMWorkOrder.findUniqueOrThrow({ where: { id } });
const changeCount = (itemId: string, types: string[]) =>
  prisma.rMWorkOrderChange.count({ where: { item_id: itemId, type: { in: types as never[] } } });
const approvedRows = (itemId: string) => changeCount(itemId, ["APPROVED"]);
const correctionRows = (itemId: string) => changeCount(itemId, ["CORRECTION_UPDATED", "CORRECTION_CLEARED"]);
const bodyOf = async (res: Response) => (await res.json()) as { code?: string; message?: string; data?: unknown };

describe("single approve: the closure guard (BR21, BR27, AC27c, AC28)", () => {
  useApprovalRelease();
  test("AC28: Given a new-flow unit, then the route answers 409 RECOMMENDATION_FLOW_UNIT and the WO stays DRAFT", async () => {
    const { item, wo } = await unitCase("flow", "SA1", FLOW_PERIOD);

    const res = await post(URL_BASE, `/${item.id}/work-order/approve`, tokens.approve, approveBody(wo, FLOW_PERIOD));

    expect(res.status).toBe(409);
    expect((await bodyOf(res)).code).toBe("RECOMMENDATION_FLOW_UNIT");
    expect(await fresh(wo.id)).toMatchObject({ status: "DRAFT", version: wo.version, approved_by: null });
    expect(await approvedRows(item.id)).toBe(0);
  });

  test("AC27c: Given a finished legacy unit at DIAJUKAN, then 409 RECOMMENDATION_LEGACY_CLOSED and no APPROVED row", async () => {
    const { item, wo } = await unitCase("finished", "SA2", FINISHED_PERIOD);

    const res = await post(URL_BASE, `/${item.id}/work-order/approve`, tokens.approve, approveBody(wo, FINISHED_PERIOD));

    expect(res.status).toBe(409);
    expect((await bodyOf(res)).code).toBe("RECOMMENDATION_LEGACY_CLOSED");
    expect(await fresh(wo.id)).toMatchObject({ status: "DRAFT", version: wo.version });
    expect(await approvedRows(item.id)).toBe(0);
  });

  test("Given an unfinished legacy unit, then the approve works (200) and the old path is unchanged", async () => {
    const { item, wo } = await unitCase("open", "SA3", OPEN_PERIOD);

    const res = await post(URL_BASE, `/${item.id}/work-order/approve`, tokens.approve, approveBody(wo, OPEN_PERIOD));

    expect(res.status).toBe(200);
    expect((await fresh(wo.id)).status).toBe("APPROVED");
    expect(await approvedRows(item.id)).toBe(1);
  });

  test("401 without a token; 403 without the key of the category; 403 with the key of another category", async () => {
    const { item, wo } = await unitCase("finished", "SA4", FINISHED_PERIOD);
    const body = approveBody(wo, FINISHED_PERIOD);

    expect((await post(URL_BASE, `/${item.id}/work-order/approve`, null, body)).status).toBe(401);
    expect((await post(URL_BASE, `/${item.id}/work-order/approve`, tokens.read, body)).status).toBe(403);
    // The import key on the import route, for an item of the local bucket: 403 from the scope check, never the closure answer (S05).
    const res = await post(IMPORT_BASE, `/${item.id}/work-order/approve`, tokens.importApprove, body);
    expect(res.status).toBe(403);
    expect((await bodyOf(res)).code).not.toBe("RECOMMENDATION_LEGACY_CLOSED");
    expect(await approvedRows(item.id)).toBe(0);
  });

  test("P4-R14-F1: a WO of another item (finished legacy, new-flow) and an id that does not exist give the same 404, and no row changes", async () => {
    const target = await createItemRm("SA5", "FP_LOCAL");
    const finished = await unitCase("finished", "SA5A", FINISHED_PERIOD);
    const flow = await unitCase("flow", "SA5B", FLOW_PERIOD);
    const attempts = [
      post(URL_BASE, `/${target.id}/work-order/approve`, tokens.approve, approveBody(finished.wo, FINISHED_PERIOD)),
      post(URL_BASE, `/${target.id}/work-order/approve`, tokens.approve, approveBody(flow.wo, FLOW_PERIOD)),
      post(URL_BASE, `/${target.id}/work-order/approve`, tokens.approve, { ...FLOW_PERIOD, work_order_id: 2_000_000_000, expected_version: 1 }),
    ];

    const answers = await Promise.all((await Promise.all(attempts)).map(async (res) => ({ status: res.status, ...(await bodyOf(res)) })));

    expect(answers.map((answer) => [answer.status, answer.code, answer.message])).toEqual([
      [404, answers[2]!.code, NOT_FOUND_MESSAGE], [404, answers[2]!.code, NOT_FOUND_MESSAGE], [404, answers[2]!.code, NOT_FOUND_MESSAGE],
    ]);
    expect([await fresh(finished.wo.id), await fresh(flow.wo.id)].map((row) => [row.status, row.version])).toEqual([["DRAFT", finished.wo.version], ["DRAFT", flow.wo.version]]);
    expect(await approvedRows(finished.item.id) + await approvedRows(flow.item.id) + await approvedRows(target.id)).toBe(0);
  });

  test("L1-R1-F1: Given a DRAFT WO of a new-flow unit that becomes visible after the first read of the lock set, then 409 STALE_RM_WORK_ORDER and nothing is approved", async () => {
    // The creator of the WO holds the item row (the foreign key lock) and has not committed, so the first read of the WO by id
    // finds nothing and the request takes no unit lock. The request waits on the item lock, the creator commits, and the ownership
    // check then finds the WO. Without a refusal, the WO of the new-flow unit is approved with no unit lock and no stage check.
    const item = await createItemRm("SA8", "FP_LOCAL");
    let created!: { id: number; version: number };
    const holder = await holdLock(async (tx) => {
      created = await tx.rMWorkOrder.create({ data: { item_id: item.id, item_type: "RM", ...FLOW_PERIOD, quantity: 10, status: "DRAFT", created_by: EMAIL, updated_by: EMAIL } });
    });
    let outcome!: Promise<string | undefined>;
    try {
      outcome = approveWorkOrder("LOCAL", item.id, approveBody(created, FLOW_PERIOD), system, EMAIL).then(() => "approved", (error: { code?: string }) => error.code);
      await waitForLockWaiters(1);
    } finally {
      await holder.release();
    }

    expect(await outcome).toBe("STALE_RM_WORK_ORDER");
    expect(await fresh(created.id)).toMatchObject({ status: "DRAFT", version: created.version, approved_by: null });
    expect(await approvedRows(item.id)).toBe(0);
  });

  test("D14: Given the unit lock held while the unit gets finished, then the approve waits and answers 409 RECOMMENDATION_LEGACY_CLOSED (the check is after the lock)", async () => {
    const { item, wo } = await unitCase("open", "SA6", OPEN_PERIOD);
    const holder = await holdLock((tx) => lockUnits(tx, [unitOf(OPEN_PERIOD)], "EXCLUSIVE"));

    const outcome = approveWorkOrder("LOCAL", item.id, approveBody(wo, OPEN_PERIOD), system, EMAIL).then(() => "approved", (error: { code?: string }) => error.code);
    await waitForLockWaiters(1);
    await allocate(item.id, wo.id, 10);
    await holder.release();

    expect(await outcome).toBe("RECOMMENDATION_LEGACY_CLOSED");
    expect((await fresh(wo.id)).status).toBe("DRAFT");
    expect(await approvedRows(item.id)).toBe(0);
  });

  test("P4-R24-F3: Given the group of the item moves between the WO read and the unit lock, then 409 STALE_RM_WORK_ORDER, never RECOMMENDATION_LEGACY_CLOSED", async () => {
    const { item, wo } = await unitCase("finished", "SA7", FINISHED_PERIOD);
    const sku = (await prisma.item.findUniqueOrThrow({ where: { id: item.id }, select: { sku: true } })).sku;
    const holder = await holdLock(async (tx) => {
      // The move takes the origin and the target unit, then changes the group (a TESTER SKU, BR11), uncommitted.
      await lockUnits(tx, [unitOf(FINISHED_PERIOD), { scope: "RM_GROUP", group: "TESTER", ...FINISHED_PERIOD }], "EXCLUSIVE");
      await tx.item.update({ where: { id: item.id }, data: { sku: "KA-WOSGMOVE" } });
    });
    try {
      const outcome = approveWorkOrder("LOCAL", item.id, approveBody(wo, FINISHED_PERIOD), system, EMAIL).then(() => "approved", (error: { code?: string }) => error.code);
      await waitForLockWaiters(1);
      await holder.release();

      expect(await outcome).toBe("STALE_RM_WORK_ORDER");
    } finally {
      await prisma.item.update({ where: { id: item.id }, data: { sku } });
    }
    expect((await fresh(wo.id)).status).toBe("DRAFT");
    expect(await approvedRows(item.id)).toBe(0);
  });
});

describe("bulk approve: the closure guard per row (BR21, BR27, AC27c, AC28)", () => {
  useApprovalRelease();
  test("P4-R4-F2: Given an unfinished legacy WO, a finished legacy WO, and a new-flow WO, then 200, approved_count 1, and the two failures in request order", async () => {
    const open = await unitCase("open", "BK1", OPEN_PERIOD);
    const finished = await unitCase("finished", "BK2", FINISHED_PERIOD);
    const flow = await unitCase("flow", "BK3", FLOW_PERIOD);

    const res = await post(URL_BASE, "/work-order/approve-bulk", tokens.approve, { rows: [open, finished, flow].map(({ wo }) => ({ work_order_id: wo.id, expected_version: wo.version })) });

    expect(res.status).toBe(200);
    const { data } = (await res.json()) as { data: { approved_count: number; failed_count: number; results: Array<{ work_order_id: number; status: string; code: string | null }> } };
    expect(data.approved_count).toBe(1);
    expect(data.failed_count).toBe(2);
    expect(data.results.map((row) => [row.work_order_id, row.status, row.code])).toEqual([
      [open.wo.id, "APPROVED", null],
      [finished.wo.id, "FAILED", "RECOMMENDATION_LEGACY_CLOSED"],
      [flow.wo.id, "FAILED", "RECOMMENDATION_FLOW_UNIT"],
    ]);
    expect([open.wo, finished.wo, flow.wo].length).toBe(3);
    expect((await fresh(open.wo.id)).status).toBe("APPROVED");
    expect((await fresh(finished.wo.id)).status).toBe("DRAFT");
    expect((await fresh(flow.wo.id)).status).toBe("DRAFT");
    expect(await approvedRows(finished.item.id) + await approvedRows(flow.item.id)).toBe(0);
  });

  test("A29: the APPROVED change row of a bulk approve carries the unit identity (scope, group, no Projection)", async () => {
    const open = await unitCase("open", "BK4", OPEN_PERIOD);

    await approveWorkOrdersBulk("LOCAL", { rows: [{ work_order_id: open.wo.id, expected_version: open.wo.version }] }, system, EMAIL);

    const row = await prisma.rMWorkOrderChange.findFirstOrThrow({ where: { work_order_id: open.wo.id, type: "APPROVED" } });
    expect(row).toMatchObject({ unit_scope: "RM_GROUP", unit_planning_group: "FP_LOCAL", unit_prodev_projection_id: null });
  });

  test("P4-R13-F2: a LOCAL request with IMPORT WOs (finished legacy, new-flow) and a missing id gives three identical NOT_FOUND rows", async () => {
    const finished = await unitCase("finished", "BK5", FINISHED_PERIOD, "FP_IMPORT");
    const flow = await unitCase("flow", "BK6", FLOW_PERIOD, "FP_IMPORT");

    const res = await post(URL_BASE, "/work-order/approve-bulk", tokens.approve, { rows: [
      { work_order_id: finished.wo.id, expected_version: finished.wo.version },
      { work_order_id: flow.wo.id, expected_version: flow.wo.version },
      { work_order_id: 2_000_000_000, expected_version: 1 },
    ] });

    const { data } = (await res.json()) as { data: { results: Array<{ status: string; code: string | null; message: string | null }> } };
    expect(res.status).toBe(200);
    expect(data.results.map((row) => [row.status, row.code, row.message])).toEqual(Array(3).fill(["FAILED", "NOT_FOUND", "Work Order tidak ditemukan"]));
    expect(await approvedRows(finished.item.id) + await approvedRows(flow.item.id)).toBe(0);
    expect([(await fresh(finished.wo.id)).status, (await fresh(flow.wo.id)).status]).toEqual(["DRAFT", "DRAFT"]);
  });

  test("P4-R23-F2: a new-flow WO in a finalized period answers RM_PERIOD_FINALIZED, because the finalized check runs before the closure guard", async () => {
    const flow = await unitCase("flow", "BK7", FLOW_PERIOD);
    await prisma.rMForecast.create({
      data: {
        item_id: flow.item.id, item_type: "RM", ...FLOW_PERIOD, status: "FINALIZED", base_forecast: 10, final_forecast: 10,
        forecast_for: new Date(Date.UTC(FLOW_PERIOD.year, FLOW_PERIOD.month - 1, 1)), generated_in: new Date(),
      },
    });
    try {
      const result = await approveWorkOrdersBulk("LOCAL", { rows: [{ work_order_id: flow.wo.id, expected_version: flow.wo.version }] }, system, EMAIL);

      expect(result.results[0]).toMatchObject({ status: "FAILED", code: "RM_PERIOD_FINALIZED" });
      expect(await approvedRows(flow.item.id)).toBe(0);
    } finally {
      await prisma.rMForecast.deleteMany({ where: { item_id: flow.item.id } });
    }
  });

  test("PY1: Given a legacy Discontinue unit at DIAJUKAN over a WO of an item in Trash and a DRAFT WO of a live item, then the live WO approves", async () => {
    const trashed = await createItemRm("BK8T", "FP_LOCAL");
    const live = await createItemRm("BK8L", "FP_LOCAL");
    const period = { month: 4, year: 2038 };
    const trashedWo = await createWorkOrder(trashed.id, 10, { period, source: "DISCONTINUE" });
    const liveWo = await createWorkOrder(live.id, 10, { period, source: "DISCONTINUE" });
    await submitUnitsOf([trashedWo.id, liveWo.id]);
    await prisma.item.update({ where: { id: trashed.id }, data: { deleted_at: new Date() } });

    const result = await approveWorkOrdersBulk("LOCAL", { rows: [{ work_order_id: liveWo.id, expected_version: liveWo.version }] }, system, EMAIL);

    expect(result).toMatchObject({ approved_count: 1, failed_count: 0 });
    expect((await fresh(liveWo.id)).status).toBe("APPROVED");
  });

  test("D09: a bulk request of 3 WOs in 3 units reads the flow of all units in one call, never one call per row", async () => {
    const cases = [await unitCase("open", "BK9A", OPEN_PERIOD), await unitCase("open", "BK9B", { month: 5, year: 2038 }), await unitCase("open", "BK9C", { month: 6, year: 2038 })];
    const reads = spyOn(legacyGuard, "resolveUnitFlows");
    try {
      const result = await approveWorkOrdersBulk("LOCAL", { rows: cases.map(({ wo }) => ({ work_order_id: wo.id, expected_version: wo.version })) }, system, EMAIL);

      expect(result.approved_count).toBe(3);
      expect(reads).toHaveBeenCalledTimes(1);
      expect(reads.mock.calls[0]?.[1]).toHaveLength(3);
    } finally {
      reads.mockRestore();
    }
  });
});

describe("correction save and delete: the closure guard (BR21, BR27)", () => {
  useApprovalRelease();
  const body = (period: Period, quantity: number | null, expected_version = 0) => ({ ...period, quantity, reason: "cek", expected_version });

  test("AC28: Given a new-flow unit, then save and delete answer 409 RECOMMENDATION_FLOW_UNIT (never 422) and no row changes", async () => {
    const { item } = await unitCase("flow", "CR1", FLOW_PERIOD);

    const saved = await post(URL_BASE, `/${item.id}/correction`, tokens.correction, body(FLOW_PERIOD, 12), "PUT");
    const deleted = await post(URL_BASE, `/${item.id}/correction`, tokens.correction, { ...FLOW_PERIOD, expected_version: 1 }, "DELETE");

    expect([saved.status, (await bodyOf(saved)).code]).toEqual([409, "RECOMMENDATION_FLOW_UNIT"]);
    expect([deleted.status, (await bodyOf(deleted)).code]).toEqual([409, "RECOMMENDATION_FLOW_UNIT"]);
    expect(await prisma.rMRecommendationCorrection.count({ where: { item_id: item.id } })).toBe(0);
    expect(await correctionRows(item.id)).toBe(0);
  });

  test("AC27c: Given a finished legacy unit at DIAJUKAN, then save and delete answer 409 RECOMMENDATION_LEGACY_CLOSED and the stored correction stays", async () => {
    const { item } = await unitCase("finished", "CR2", FINISHED_PERIOD);
    await prisma.rMRecommendationCorrection.create({ data: { item_id: item.id, item_type: "RM", ...FINISHED_PERIOD, quantity: 5, reason: "lama", version: 1, created_by: EMAIL, updated_by: EMAIL } });

    await expect(saveCorrection("LOCAL", item.id, body(FINISHED_PERIOD, 12, 1), system, EMAIL)).rejects.toMatchObject(LEGACY_CLOSED);
    await expect(deleteCorrection("LOCAL", item.id, { ...FINISHED_PERIOD, expected_version: 1 }, system, EMAIL)).rejects.toMatchObject(LEGACY_CLOSED);

    expect(await prisma.rMRecommendationCorrection.findFirstOrThrow({ where: { item_id: item.id } })).toMatchObject({ version: 1, reason: "lama" });
    expect(await correctionRows(item.id)).toBe(0);
  });

  test("Given an unfinished legacy unit at DIAJUKAN, then save and delete work (the old path)", async () => {
    const { item } = await unitCase("open", "CR3", OPEN_PERIOD);

    const saved = await post(URL_BASE, `/${item.id}/correction`, tokens.correction, body(OPEN_PERIOD, 12), "PUT");
    const deleted = await post(URL_BASE, `/${item.id}/correction`, tokens.correction, { ...OPEN_PERIOD, expected_version: 1 }, "DELETE");

    expect([saved.status, deleted.status]).toEqual([200, 200]);
    expect(await correctionRows(item.id)).toBe(2);
  });

  test("401, and 403 for a token without the correction key or with the key of another category", async () => {
    const { item } = await unitCase("finished", "CR4", FINISHED_PERIOD);

    expect((await post(URL_BASE, `/${item.id}/correction`, null, body(FINISHED_PERIOD, 12), "PUT")).status).toBe(401);
    expect((await post(URL_BASE, `/${item.id}/correction`, tokens.approve, body(FINISHED_PERIOD, 12), "PUT")).status).toBe(403);
    expect((await post(URL_BASE, `/${item.id}/correction`, tokens.approve, { ...FINISHED_PERIOD, expected_version: 1 }, "DELETE")).status).toBe(403);
  });

  test("D14: Given the unit lock held while the unit gets finished, then the correction waits and answers 409 RECOMMENDATION_LEGACY_CLOSED", async () => {
    const { item, wo } = await unitCase("open", "CR5", OPEN_PERIOD);
    const holder = await holdLock((tx) => lockUnits(tx, [unitOf(OPEN_PERIOD)], "EXCLUSIVE"));

    const outcome = saveCorrection("LOCAL", item.id, body(OPEN_PERIOD, 12), system, EMAIL).then(() => "saved", (error: { code?: string }) => error.code);
    await waitForLockWaiters(1);
    await allocate(item.id, wo.id, 10);
    await holder.release();

    expect(await outcome).toBe("RECOMMENDATION_LEGACY_CLOSED");
    expect(await correctionRows(item.id)).toBe(0);
  });
});

describe("add-to-draft: the closure guard through the allocation gate seam, and the replay (BR27, S11, PX3)", () => {
  useApprovalRelease();
  const supplierOf = async (itemId: string) =>
    (await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: itemId, is_preferred: true }, select: { supplier: { select: { slug: true } } } })).supplier.slug;
  const addBody = (wo: { id: number; version: number }, period: Period, supplierSlug: string, qty: number, idempotencyKey = randomUUID()) => ({
    supplier_slug: supplierSlug, qty, unit_price: 1000, currency: "IDR" as const, work_order_id: wo.id,
    expected_work_order_version: wo.version, ...period, idempotency_key: idempotencyKey,
  });
  const addRoute = (itemId: string, requestBody: unknown) => post(URL_BASE, `/${itemId}/add-to-draft`, tokens.write, requestBody);
  const writes = async (supplierSlug: string, workOrderIds: number[]) => ({
    pos: await prisma.purchaseOrder.count({ where: { supplier: { slug: supplierSlug } } }),
    allocations: await prisma.pOWorkOrderAllocation.count({ where: { work_order_id: { in: workOrderIds } } }),
    keys: await prisma.purchaseCandidateDraftRequest.count(),
    logs: await prisma.loggingActivity.count({ where: { email: EMAIL } }),
  });

  /**
   * One legacy unit at DIRILIS: WO A (10, the last open quantity) of the target item and WO B (5, already fully allocated) of
   * a filler item. The first add of 10 for A finishes the unit.
   */
  async function lastOpenQuantity() {
    const signer = await createSigner(`LcSigner${nextKey()}`, { signature: true });
    const item = await createItemRm(`AD${nextKey()}`, "FP_LOCAL");
    const filler = await createItemRm(`ADF${nextKey()}`, "FP_LOCAL");
    const a = await approve((await createWorkOrder(item.id, 10, { period: OPEN_PERIOD })).id, signer);
    const b = await approve((await createWorkOrder(filler.id, 5, { period: OPEN_PERIOD })).id, signer);
    await allocate(filler.id, b.id, 5);
    await releaseUnitsOf([a.id, b.id]);
    return { item, filler, a, b, supplierSlug: await supplierOf(item.id) };
  }

  test("PX3, P4-R21-F2: Given an APPROVED new-flow WO, then 409 RECOMMENDATION_FLOW_UNIT (never 422) and nothing is written (regression of T14)", async () => {
    const signer = await createSigner(`LcSigner${nextKey()}`, { signature: true });
    const item = await createItemRm(`ADN${nextKey()}`, "FP_LOCAL");
    const wo = await approve((await createWorkOrder(item.id, 10, { period: FLOW_PERIOD })).id, signer);
    const supplierSlug = await supplierOf(item.id);

    const res = await addRoute(item.id, addBody(wo, FLOW_PERIOD, supplierSlug, 4));

    expect([res.status, (await bodyOf(res)).code]).toEqual([409, "RECOMMENDATION_FLOW_UNIT"]);
    expect(await writes(supplierSlug, [wo.id])).toEqual({ pos: 0, allocations: 0, keys: 0, logs: 0 });
  });

  test("a DRAFT WO answers 403 from the scope check, before the guard (S05)", async () => {
    const { item, wo } = await unitCase("open", "AD2", OPEN_PERIOD);

    const res = await addRoute(item.id, addBody(wo, OPEN_PERIOD, await supplierOf(item.id), 4));

    expect(res.status).toBe(403);
  });

  test("P4-R19-F5, PX3: after the first add (key K) finishes the unit and a price edit raises the version, the replay of K answers the current detail and writes nothing; a new key answers 409 RECOMMENDATION_LEGACY_CLOSED", async () => {
    const { item, filler, a, b, supplierSlug } = await lastOpenQuantity();
    const keyK = randomUUID();
    const first = await addRoute(item.id, addBody(a, OPEN_PERIOD, supplierSlug, 10, keyK));
    expect(first.status).toBe(201);
    const created = ((await first.json()) as { data: { slug: string; version: number } }).data;
    // A lawful change of the draft: a price edit that keeps every allocation and raises the version.
    const detail = await detailForWrite(created.slug, system);
    const line = detail.items![0]!;
    await replaceDraft(created.slug, {
      supplier_slug: supplierSlug, po_date: detail.po_date, currency: detail.currency, expected_version: detail.version,
      items: [{
        item_id: item.id, unit_id: line.unit!.id, ordered_qty: line.ordered_qty, manual_qty: line.manual_qty, unit_price: 2000,
        allocations: line.allocations.map((allocation) => ({ work_order_id: allocation.work_order_id, allocated_qty: allocation.allocated_qty })),
      }],
    }, system, undefined, EMAIL);
    const changed = await detailForWrite(created.slug, system);
    expect(changed.version).toBeGreaterThan(created.version);
    const before = { ...(await writes(supplierSlug, [a.id, b.id])), version: (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: created.slug } })).version };

    const replay = await addRoute(item.id, addBody(a, OPEN_PERIOD, supplierSlug, 10, keyK));
    const replayBody = (await replay.json()) as { data: { slug: string; version: number; items: Array<{ unit_price: number }>; replayed?: unknown } };

    expect(replay.status).toBe(201);
    expect(replayBody.data).toMatchObject({ slug: created.slug, version: changed.version });
    expect(replayBody.data.items[0]?.unit_price).toBe(2000);
    expect("replayed" in replayBody.data).toBe(false);
    expect({ ...(await writes(supplierSlug, [a.id, b.id])), version: (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: created.slug } })).version }).toEqual(before);
    // The service reports the replay. The key scope holds the actor id, so the call uses the actor of the token.
    // The request hash follows the key order of the validated body (the route parses it first), so the test parses it too.
    const parsed = RequestPurchaseRmCandidateDraftActionSchema.parse(addBody(a, OPEN_PERIOD, supplierSlug, 10, keyK));
    const serviceReplay = await addToDraft("LOCAL", item.id, parsed, staff, EMAIL);
    expect(serviceReplay).toMatchObject({ replayed: true, data: { slug: created.slug } });
    // A new key for another WO of the finished unit is refused with no write.
    const fillerSupplier = await supplierOf(filler.id);
    const other = await addRoute(filler.id, addBody(b, OPEN_PERIOD, fillerSupplier, 1));
    expect([other.status, (await bodyOf(other)).code]).toEqual([409, "RECOMMENDATION_LEGACY_CLOSED"]);
    expect({ ...(await writes(supplierSlug, [a.id, b.id])), version: (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: created.slug } })).version }).toEqual(before);
  });

  test("Given an unfinished legacy unit, then add-to-draft works (201, the old path)", async () => {
    const { item, a, supplierSlug } = await lastOpenQuantity();

    const res = await addRoute(item.id, addBody(a, OPEN_PERIOD, supplierSlug, 4));

    expect(res.status).toBe(201);
    expect(await prisma.pOWorkOrderAllocation.count({ where: { work_order_id: a.id } })).toBe(1);
  });
});

// L1-R1-F2, N9, T47: before `approval_released_at` is stored, every old write answers 503 RECOMMENDATION_NOT_RELEASED, after the permission
// check and before the unit classification (the same guard as the two T48 reads). The legacy set can be half filled at that time. This
// describe holds no release fixture: the setting is null.
describe("N9: the old writes answer 503 before the release", () => {
  const body = (period: Period, quantity: number | null, expected_version = 0) => ({ ...period, quantity, reason: "cek", expected_version });
  const code = async (res: Response) => ({ status: res.status, code: (await bodyOf(res)).code });
  const NOT_RELEASED = { statusCode: 503, code: "RECOMMENDATION_NOT_RELEASED" };

  test("approve, bulk approve, correction save, and correction delete answer 503 for an unfinished legacy unit, and change no WO, correction, or history row", async () => {
    expect((await prisma.recommendationReleaseSetting.findUniqueOrThrow({ where: { id: 1 } })).approval_released_at).toBeNull();
    const { item, wo } = await unitCase("open", "SA3N", OPEN_PERIOD);
    // L1-R2-F6: a stored correction of version 1, so the DELETE would remove it if the guard let it through.
    await prisma.rMRecommendationCorrection.create({ data: { item_id: item.id, item_type: "RM", ...OPEN_PERIOD, quantity: 5, reason: "lama", version: 1, created_by: EMAIL, updated_by: EMAIL } });
    const correctionsBefore = await prisma.rMRecommendationCorrection.findMany({ where: { item_id: item.id } });

    const results = [
      await code(await post(URL_BASE, `/${item.id}/work-order/approve`, tokens.approve, approveBody(wo, OPEN_PERIOD))),
      await code(await post(URL_BASE, "/work-order/approve-bulk", tokens.approve, { rows: [{ work_order_id: wo.id, expected_version: wo.version }] })),
      await code(await post(URL_BASE, `/${item.id}/correction`, tokens.correction, body(OPEN_PERIOD, 12), "PUT")),
      await code(await post(URL_BASE, `/${item.id}/correction`, tokens.correction, { ...OPEN_PERIOD, expected_version: 1 }, "DELETE")),
    ];

    expect(results).toEqual(Array(4).fill({ status: 503, code: "RECOMMENDATION_NOT_RELEASED" }));
    expect(await fresh(wo.id)).toMatchObject({ status: "DRAFT", version: wo.version, approved_by: null });
    expect(await prisma.rMRecommendationCorrection.findMany({ where: { item_id: item.id } })).toEqual(correctionsBefore);
    expect(await prisma.rMWorkOrderChange.count({ where: { item_id: item.id } })).toBe(0);
  });

  test("the services answer 503 too, so no caller can reach the write before the release", async () => {
    const { item, wo } = await unitCase("open", "SA3S", OPEN_PERIOD);

    await expect(approveWorkOrder("LOCAL", item.id, approveBody(wo, OPEN_PERIOD), system, EMAIL)).rejects.toMatchObject(NOT_RELEASED);
    await expect(approveWorkOrdersBulk("LOCAL", { rows: [{ work_order_id: wo.id, expected_version: wo.version }] }, system, EMAIL)).rejects.toMatchObject(NOT_RELEASED);
    await expect(saveCorrection("LOCAL", item.id, body(OPEN_PERIOD, 12), system, EMAIL)).rejects.toMatchObject(NOT_RELEASED);
    await expect(deleteCorrection("LOCAL", item.id, { ...OPEN_PERIOD, expected_version: 1 }, system, EMAIL)).rejects.toMatchObject(NOT_RELEASED);
    expect(await approvedRows(item.id)).toBe(0);
  });

  // L1-R2-F1: "Tambah ke PO" is a write too. Migration B stores the Prodev and Discontinue legacy units before the release, so a new
  // request for an APPROVED Discontinue WO with quantity left would reach the write without the guard. A replay of a stored key
  // reads the old result only and keeps working.
  describe("add-to-draft", () => {
    const supplierOf = async (itemId: string) =>
      (await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: itemId, is_preferred: true }, select: { supplier: { select: { slug: true } } } })).supplier.slug;
    const addBody = (wo: { id: number; version: number }, supplierSlug: string, qty: number, idempotencyKey = randomUUID()) => ({
      supplier_slug: supplierSlug, qty, unit_price: 1000, currency: "IDR" as const, work_order_id: wo.id,
      expected_work_order_version: wo.version, ...OPEN_PERIOD, idempotency_key: idempotencyKey,
    });
    /** An APPROVED Discontinue WO of 10 kg in a legacy unit at DIRILIS: the write is lawful in every way but the release. */
    async function releasedDiscontinueWorkOrder() {
      const signer = await createSigner(`LcN9${nextKey()}`, { signature: true });
      const item = await createItemRm(`N9AD${nextKey()}`, "FP_LOCAL");
      const wo = await approve((await createWorkOrder(item.id, 10, { period: OPEN_PERIOD, source: "DISCONTINUE" })).id, signer);
      await releaseUnitsOf([wo.id]);
      return { item, wo, supplierSlug: await supplierOf(item.id) };
    }
    const counts = async (supplierSlug: string, workOrderId: number) => ({
      pos: await prisma.purchaseOrder.count({ where: { supplier: { slug: supplierSlug } } }),
      allocations: await prisma.pOWorkOrderAllocation.count({ where: { work_order_id: workOrderId } }),
      keys: await prisma.purchaseCandidateDraftRequest.count(),
    });

    test("a new request answers 503 RECOMMENDATION_NOT_RELEASED and writes no PO, allocation, or key", async () => {
      const { item, wo, supplierSlug } = await releasedDiscontinueWorkOrder();
      const before = await counts(supplierSlug, wo.id);

      const res = await post(URL_BASE, `/${item.id}/add-to-draft`, tokens.write, addBody(wo, supplierSlug, 4));

      expect([res.status, (await bodyOf(res)).code]).toEqual([503, "RECOMMENDATION_NOT_RELEASED"]);
      expect(await counts(supplierSlug, wo.id)).toEqual(before);
    });

    test("the permission check comes first: 401 without a token, 403 without the write key", async () => {
      const { item, wo, supplierSlug } = await releasedDiscontinueWorkOrder();

      expect((await post(URL_BASE, `/${item.id}/add-to-draft`, null, addBody(wo, supplierSlug, 4))).status).toBe(401);
      expect((await post(URL_BASE, `/${item.id}/add-to-draft`, tokens.read, addBody(wo, supplierSlug, 4))).status).toBe(403);
    });

    test("a replay of a stored key answers the stored PO and writes nothing, before the release too", async () => {
      const { item, wo, supplierSlug } = await releasedDiscontinueWorkOrder();
      const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: item.id, is_preferred: true } });
      const { po } = await createPoLine({ key: nextKey(), supplierId: link.supplier_id, currency: "IDR", itemId: item.id, allocations: [], orderedQty: 4 });
      const keyK = randomUUID();
      const parsed = RequestPurchaseRmCandidateDraftActionSchema.parse(addBody(wo, supplierSlug, 4, keyK));
      const { idempotency_key: _key, ...payload } = parsed;
      await prisma.purchaseCandidateDraftRequest.create({
        data: { idempotency_scope: `candidate-draft:LOCAL:${staff.id}`.slice(0, 64), idempotency_key: keyK, request_hash: hashRequest({ item_id: item.id, ...payload }), po_id: po.id },
      });
      const before = await counts(supplierSlug, wo.id);

      const replay = await addToDraft("LOCAL", item.id, parsed, staff, EMAIL);

      expect(replay).toMatchObject({ replayed: true, data: { slug: po.slug } });
      expect(await counts(supplierSlug, wo.id)).toEqual(before);
    });
  });

  test("the permission check comes first: 401 without a token, 403 without the key of the category", async () => {
    const { item, wo } = await unitCase("open", "SA3P", OPEN_PERIOD);

    expect((await post(URL_BASE, `/${item.id}/work-order/approve`, null, approveBody(wo, OPEN_PERIOD))).status).toBe(401);
    expect((await post(URL_BASE, `/${item.id}/work-order/approve`, tokens.read, approveBody(wo, OPEN_PERIOD))).status).toBe(403);
    expect((await post(URL_BASE, "/work-order/approve-bulk", tokens.read, { rows: [{ work_order_id: wo.id, expected_version: wo.version }] })).status).toBe(403);
    expect((await post(URL_BASE, `/${item.id}/correction`, tokens.read, body(OPEN_PERIOD, 12), "PUT")).status).toBe(403);
  });
});

// L568, api.md → Legacy endpoints: each old endpoint of this task, and the callers of its path outside the module. A caller
// that is not on the list is a new caller: read it against the closure guard, then add it here.
describe("the old endpoints and their callers outside the module (L568)", () => {
  const ROUTES = "src/modules/application/purchase/po/candidates/candidates.route.ts";
  const RM_ROUTES = "src/modules/application/forecast/rm/rm-forecast.route.ts";
  const ENDPOINTS: Array<{ name: string; file: string; pattern: RegExp }> = [
    { name: "POST general/<category>/:item_id/work-order/approve", file: ROUTES, pattern: /post\("\/general\/local\/:item_id\/work-order\/approve"/ },
    { name: "POST <category>/work-order/approve-bulk", file: ROUTES, pattern: /post\("\/general\/local\/work-order\/approve-bulk"/ },
    { name: "PUT general/<category>/:item_id/correction", file: ROUTES, pattern: /put\("\/general\/local\/:item_id\/correction"/ },
    { name: "DELETE general/<category>/:item_id/correction", file: ROUTES, pattern: /delete\("\/general\/local\/:item_id\/correction"/ },
    { name: "POST general/<category>/:item_id/add-to-draft", file: ROUTES, pattern: /post\("\/general\/local\/:item_id\/add-to-draft"/ },
    { name: "POST /workorder/:item_id/approve (Forecast RM)", file: RM_ROUTES, pattern: /"\/workorder\/:item_id\/approve"/ },
    { name: "PUT /workorder/:item_id/correction (Forecast RM)", file: RM_ROUTES, pattern: /put\(\s*"\/workorder\/:item_id\/correction"/ },
    { name: "DELETE /workorder/:item_id/correction (Forecast RM)", file: RM_ROUTES, pattern: /delete\(\s*"\/workorder\/:item_id\/correction"/ },
  ];
  // The test files outside this module that call one of these paths. The first two are the cross-track integration proofs (T77, T79):
  // `recommendation-cross-track.flows.test.ts` calls the old per-WO approve routes of the Kandidat WO and of Forecast RM (the closed
  // answer for a new-flow unit), and `recommendation-cross-track.draft-flows.test.ts` calls "Tambah ke PO" next to a Recommendation
  // draft (BR28). The next one reads the act-as rule of the approve routes; the last two build their allocations through "Tambah ke PO".
  // Their units are legacy or the calls stop at the gate, which `bun run test` of these files proves (T47 report).
  const OUTSIDE_CALLERS = [
    "src/test/forecast/recommendation/recommendation-cross-track.draft-flows.test.ts",
    "src/test/forecast/recommendation/recommendation-cross-track.flows.test.ts",
    "src/test/middleware/forbid-act-as.routes.test.ts",
    "src/test/purchase/po/po.allocation-gate.test.ts",
    "src/test/purchase/po/po.detail-extras.test.ts",
  ];

  test("each endpoint is registered in its route file", async () => {
    for (const endpoint of ENDPOINTS) {
      expect(await Bun.file(endpoint.file).text(), endpoint.name).toMatch(endpoint.pattern);
    }
  });

  test("the callers of these paths outside the module are the recorded files", async () => {
    const own = ["src/test/purchase/po/candidates/", "src/test/forecast/rm/rm-forecast.work-order.routes.test.ts", "src/test/forecast/rm/sign-off/", "src/test/prodev/sign-off/"];
    const callers: string[] = [];
    for (const root of ["src", "scripts"]) {
      for await (const path of new Bun.Glob("**/*.ts").scan({ cwd: root })) {
        const file = `${root}/${path}`;
        if (file.startsWith("src/modules/") || own.some((prefix) => file.startsWith(prefix))) continue;
        const text = await Bun.file(file).text();
        const calls = ["work-order/approve", "approve-bulk", "add-to-draft"].some((needle) => text.includes(needle))
          || (text.includes("candidates/") && text.includes("/correction"))
          || /workorder\/[^\s"'`]*\/(approve|correction)/.test(text);
        if (calls) callers.push(file);
      }
    }

    expect(callers.sort()).toEqual(OUTSIDE_CALLERS);
  });
});
