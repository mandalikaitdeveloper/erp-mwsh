import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { ResponsePurchaseOrderProdevSourceSchema } from "@erp/shared/purchase/po/po-prodev-source.schema";
import { z } from "zod";
import { seedLegacyWorkOrder } from "../../fixtures/legacy-rows.js";
import {
  ACTOR, LAUNCH, cleanupPurchaseProdev, createCandidateItem, createGeneralWorkOrder, createOpenProjection, createPoLine, createProdevWo, createSupplier,
} from "./candidates/prodev-source.fixture.js";

// T15 and S9a T14: GET /api/app/purchase/po/prodev-sources (BR11, BR12, S01, S22). The lines and Work Orders are item rows;
// an old `rm_id` Prodev Work Order is never named (BR1, AC26).

const envelope = z.object({ status: z.literal("success"), data: ResponsePurchaseOrderProdevSourceSchema });
const get = (token: string | null, slugs: string) => app.request(`/api/app/purchase/po/prodev-sources?po_item_slugs=${encodeURIComponent(slugs)}`, {
  headers: token ? { Authorization: `Bearer ${token}` } : {},
});
const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "reader@test.local" });
const lineSlug = (key: string) => `prdv-t15-line-${key}`;

beforeEach(cleanupPurchaseProdev);
afterEach(cleanupPurchaseProdev);

async function seedLine(key: string, category: "LOCAL" | "IMPORT" | "FRAGRANCE", options: { finished?: boolean; cancelled?: boolean; prodev?: boolean } = {}) {
  const supplier = await createSupplier(key, category);
  const rm = await createCandidateItem(`t15-${key}`, supplier.id);
  const general = await createGeneralWorkOrder({ itemId: rm.id, quantity: 100 });
  const allocations = [{ workOrderId: general.id, qty: 60 }];
  let projection: { projectionId: string; name: string } | null = null;
  if (options.prodev !== false) {
    projection = await createOpenProjection(key, rm);
    const prodev = await createProdevWo({ itemId: rm.id, projectionId: projection.projectionId, quantity: 40 });
    allocations.push({ workOrderId: prodev.id, qty: 40, ...(options.cancelled ? { cancelledQty: 40 } : {}) } as { workOrderId: number; qty: number });
    if (options.finished) await prisma.prodevProjection.update({ where: { id: projection.projectionId }, data: { status: "FINISHED" } });
  }
  await createPoLine({
    key, supplierId: supplier.id, currency: category === "IMPORT" ? "USD" : "IDR", itemId: rm.id, allocations,
  });
  return { projection, rm };
}

describe("GET /purchase/po/prodev-sources", () => {
  test("401 without a token", async () => {
    expect((await get(null, lineSlug("x"))).status).toBe(401);
  });

  test("403 with a token that holds no PO read key", async () => {
    expect((await get(await token(["purchase:po:local:write"]), lineSlug("x"))).status).toBe(403);
  });

  test("names the Projection of each line, for lines of several POs in one call", async () => {
    const a = await seedLine("a", "LOCAL");
    const b = await seedLine("b", "LOCAL");
    await seedLine("c", "LOCAL", { prodev: false });

    const response = await get(await token(["purchase:po:local:read"]), [lineSlug("a"), lineSlug("b"), lineSlug("c")].join(","));

    expect(response.status).toBe(200);
    const { items } = envelope.parse(await response.json()).data;
    expect(items).toEqual([
      { po_item_slug: lineSlug("a"), projections: [{ projection_id: a.projection!.projectionId, name: a.projection!.name, finished: false }] },
      { po_item_slug: lineSlug("b"), projections: [{ projection_id: b.projection!.projectionId, name: b.projection!.name, finished: false }] },
      { po_item_slug: lineSlug("c"), projections: [] },
    ]);
  });

  test("marks a finished Projection as finished", async () => {
    await seedLine("fin", "LOCAL", { finished: true });

    const response = await get(await token(["purchase:po:local:read"]), lineSlug("fin"));

    expect(envelope.parse(await response.json()).data.items[0]?.projections[0]?.finished).toBe(true);
  });

  test("ignores an allocation that is fully cancelled", async () => {
    await seedLine("can", "LOCAL", { cancelled: true });

    const response = await get(await token(["purchase:po:local:read"]), lineSlug("can"));

    expect(envelope.parse(await response.json()).data.items).toEqual([{ po_item_slug: lineSlug("can"), projections: [] }]);
  });

  // S9a BR1, BR12, AC26: the label reads item-member Projections only. An allocation to an old `rm_id` Prodev Work Order
  // is not named, even when it still holds quantity.
  test("does not name the Projection of an allocation to an old rm_id Prodev Work Order", async () => {
    const { rm } = await seedLine("old", "LOCAL", { prodev: false });
    const seeded = await createOpenProjection("oldwo", rm);
    // OLD-ROW guard (legacy-rows.ts, AC26, BR1).
    const { workOrder: oldWo } = await seedLegacyWorkOrder({ tag: "t15-old-rm", source: "PRODEV", projectionId: seeded.projectionId, quantity: 5, status: "APPROVED", month: LAUNCH.month, year: LAUNCH.year });
    const line = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { slug: lineSlug("old") } });
    await prisma.pOWorkOrderAllocation.create({ data: { work_order_id: oldWo.id, po_item_id: line.id, allocated_qty: 5, created_by: ACTOR } });

    const response = await get(await token(["purchase:po:local:read"]), lineSlug("old"));

    expect(envelope.parse(await response.json()).data.items).toEqual([{ po_item_slug: lineSlug("old"), projections: [] }]);
  });

  test("leaves out the lines of a category the actor cannot read, and unknown slugs", async () => {
    await seedLine("loc", "LOCAL");
    await seedLine("imp", "IMPORT");

    const response = await get(await token(["purchase:po:local:read"]), [lineSlug("loc"), lineSlug("imp"), "prdv-t15-line-missing"].join(","));

    expect(envelope.parse(await response.json()).data.items.map((item) => item.po_item_slug)).toEqual([lineSlug("loc")]);
  });

  test("422 over 100 slugs, and 422 without the query", async () => {
    const slugs = Array.from({ length: 101 }, (_, index) => `s-${index}`).join(",");

    expect((await get(await token(["purchase:po:local:read"]), slugs)).status).toBe(422);
    expect((await app.request("/api/app/purchase/po/prodev-sources", { headers: { Authorization: `Bearer ${await token(["purchase:po:local:read"])}` } })).status).toBe(422);
  });

  test("accepts exactly 100 slugs", async () => {
    const slugs = Array.from({ length: 100 }, (_, index) => `s-${index}`).join(",");

    const response = await get(await token(["purchase:po:local:read"]), slugs);

    expect(response.status).toBe(200);
    expect(envelope.parse(await response.json()).data.items).toEqual([]);
  });

  test("does not log an activity row for a read", async () => {
    await get(await token(["purchase:po:local:read"]), lineSlug("x"));

    expect(await prisma.loggingActivity.count({ where: { email: "reader@test.local" } })).toBe(0);
    expect(ACTOR).toBeTruthy();
  });
});
