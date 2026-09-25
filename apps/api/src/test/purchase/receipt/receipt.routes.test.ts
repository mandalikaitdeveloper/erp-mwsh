import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import prisma from "../../../config/prisma.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { ResponsePurchaseReceiptSchema } from "@erp/shared/purchase/receipt/receipt.schema";
import {
  cleanupReceiptFixtures,
  seedReceivedPo,
  seedOrderedPo,
} from "./receipt.fixtures.js";

let receiptCreateToken: string;
let receiptReverseToken: string;
let noPermToken: string;
let superToken: string;

const ACTOR = "receipt-route@test.local";
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({ ...auth(t), "content-type": "application/json" });

afterEach(cleanupReceiptFixtures);

beforeAll(async () => {
  receiptCreateToken = await encryptAccess({
    sub: TEST_STAFF_ID,
    role: "staff",
    perms: ["purchase:po:local:receive"],
    is_system: false,
    email: ACTOR,
  });
  receiptReverseToken = await encryptAccess({
    sub: TEST_STAFF_ID,
    role: "staff",
    perms: ["purchase:po:local:reverse"],
    is_system: false,
    email: ACTOR,
  });
  noPermToken = await encryptAccess({
    sub: TEST_STAFF_ID,
    role: "staff",
    perms: [],
    is_system: false,
    email: ACTOR,
  });
  superToken = await encryptAccess({
    sub: TEST_SUPERADMIN_ID,
    role: "superadmin",
    perms: [],
    is_system: true,
    email: "superadmin@test.local",
  });
});

describe("receipt route auth matrix", () => {
  async function postReceipt(token: string) {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    return app.request(`/api/app/purchase/po/${fixture.po_slug}/receipts`, {
      method: "POST",
      headers: json(token),
      body: JSON.stringify({
        expected_version: fixture.version,
        idempotency_key: crypto.randomUUID(),
        warehouse_slug: fixture.warehouse_slug,
        receipt_date: new Date().toISOString(),
        items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 4 }],
        notes: null,
      }),
    });
  }

  test("POST receipt 401 without a token", async () => {
    const res = await postReceipt("invalid");
    expect(res.status).toBe(401);
  });

  test("POST receipt 403 without Local receive permission", async () => {
    const res = await postReceipt(receiptReverseToken);
    expect(res.status).toBe(403);
  });

  test("POST receipt 403 with no permissions", async () => {
    const res = await postReceipt(noPermToken);
    expect(res.status).toBe(403);
  });

  test("reverse 401 without a token", async () => {
    const res = await app.request(
      "/api/app/purchase/po/receipts/prcv-route-receipt/reverse",
      { method: "POST", headers: json("invalid"), body: JSON.stringify({ expected_version: 1, idempotency_key: crypto.randomUUID(), receipt_item_slug: "prcv-route-item", reason: "Batal" }) },
    );
    expect(res.status).toBe(401);
  });

  test("reverse 403 without Local reverse permission", async () => {
    const fixture = await seedReceivedPo();
    const res = await app.request(
      `/api/app/purchase/po/receipts/${fixture.receipt_slug}/reverse`,
      { method: "POST", headers: json(receiptCreateToken), body: JSON.stringify({ expected_version: fixture.po_version, idempotency_key: crypto.randomUUID(), receipt_item_slug: fixture.receipt_item_slug, reason: "Batal" }) },
    );
    expect(res.status).toBe(403);
  });

  test("system position bypasses permission checks", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    const res = await app.request(
      `/api/app/purchase/po/${fixture.po_slug}/receipts`,
      {
        method: "POST",
        headers: json(superToken),
        body: JSON.stringify({
          expected_version: fixture.version,
          idempotency_key: crypto.randomUUID(),
          warehouse_slug: fixture.warehouse_slug,
          receipt_date: new Date().toISOString(),
          items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 4 }],
          notes: null,
        }),
      },
    );
    expect(res.status).toBe(201);
  });
});

describe("receipt route lifecycle", () => {
  test("201 posts a receipt whose real serialized response parses the shared schema", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    const response = await app.request(
      `/api/app/purchase/po/${fixture.po_slug}/receipts`,
      {
        method: "POST",
        headers: json(receiptCreateToken),
        body: JSON.stringify({
          expected_version: fixture.version,
          idempotency_key: crypto.randomUUID(),
          warehouse_slug: fixture.warehouse_slug,
          receipt_date: new Date().toISOString(),
          items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 5, missing_qty: 2 }],
          notes: null,
        }),
      },
    );
    expect(response.status).toBe(201);
    const body = await response.json() as { data: object };
    expect(ResponsePurchaseReceiptSchema.safeParse(body.data).success).toBe(true);
    expect((body.data as { items: Array<{ missing_qty: number }> }).items[0]!.missing_qty).toBe(2);
    expect(body.data).not.toHaveProperty("stock_movement_id");
    expect((body.data as { items: object[] }).items[0]).not.toHaveProperty(
      "stock_movement_id",
    );
  });

  test("201 reversal parses the shared schema and persists activity", async () => {
    const fixture = await seedReceivedPo();
    const activityCountBefore = await prisma.loggingActivity.count({ where: { email: ACTOR } });
    const response = await app.request(
      `/api/app/purchase/po/receipts/${fixture.receipt_slug}/reverse`,
      {
        method: "POST",
        headers: json(receiptReverseToken),
        body: JSON.stringify({
          expected_version: fixture.po_version,
          idempotency_key: crypto.randomUUID(),
          receipt_item_slug: fixture.receipt_item_slug,
          reason: "Penerimaan tercatat dua kali",
        }),
      },
    );
    expect(response.status).toBe(201);
    const body = await response.json() as { data: object };
    expect(ResponsePurchaseReceiptSchema.safeParse(body.data).success).toBe(true);
    expect((body.data as { type: string }).type).toBe("REVERSAL");
    const activities = await prisma.loggingActivity.findMany({
      where: {
        email: ACTOR,
        description: { contains: "Reversed purchase receipt line" },
      },
      orderBy: { created_at: "desc" },
    });
    expect(activities).toHaveLength(1);
    expect(activities[0]!.activity).toBe("UPDATE");
    expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(activityCountBefore + 1);
  });

  test("exact reversal retry returns the original 201 response", async () => {
    const fixture = await seedReceivedPo();
    const idempotencyKey = crypto.randomUUID();
    const activityCountBefore = await prisma.loggingActivity.count({ where: { email: ACTOR } });
    const body = {
      expected_version: fixture.po_version,
      idempotency_key: idempotencyKey,
      receipt_item_slug: fixture.receipt_item_slug,
      reason: "Koreksi retry",
    };
    const first = await app.request(
      `/api/app/purchase/po/receipts/${fixture.receipt_slug}/reverse`,
      { method: "POST", headers: json(receiptReverseToken), body: JSON.stringify(body) },
    );
    const firstBody = await first.json() as { data: unknown };
    const firstData = ResponsePurchaseReceiptSchema.parse(firstBody.data);
    const activityCountAfterFirst = await prisma.loggingActivity.count({ where: { email: ACTOR } });

    const retry = await app.request(
      `/api/app/purchase/po/receipts/${fixture.receipt_slug}/reverse`,
      { method: "POST", headers: json(receiptReverseToken), body: JSON.stringify(body) },
    );
    const retryBody = await retry.json() as { data: unknown };
    const retryData = ResponsePurchaseReceiptSchema.parse(retryBody.data);
    const activityCountAfterRetry = await prisma.loggingActivity.count({ where: { email: ACTOR } });

    expect(first.status).toBe(201);
    expect(retry.status).toBe(201);
    expect(retryData).toEqual(firstData);
    expect(await prisma.purchaseReceipt.count({ where: { po_id: fixture.po_id } })).toBe(2);
    expect(activityCountAfterFirst).toBe(activityCountBefore + 1);
    expect(activityCountAfterRetry).toBe(activityCountAfterFirst);
  });

  test("400 when the request contains a client is_over_receipt flag", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    const response = await app.request(
      `/api/app/purchase/po/${fixture.po_slug}/receipts`,
      {
        method: "POST",
        headers: json(superToken),
        body: JSON.stringify({
          expected_version: 1,
          idempotency_key: crypto.randomUUID(),
          warehouse_slug: fixture.warehouse_slug,
          receipt_date: new Date().toISOString(),
          items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 4, is_over_receipt: true }],
          notes: null,
        }),
      },
    );
    expect(response.status).toBe(400);
  });

  test("400 for a duplicate po_item_slug", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    const response = await app.request(
      `/api/app/purchase/po/${fixture.po_slug}/receipts`,
      {
        method: "POST",
        headers: json(superToken),
        body: JSON.stringify({
          expected_version: 1,
          idempotency_key: crypto.randomUUID(),
          warehouse_slug: fixture.warehouse_slug,
          receipt_date: new Date().toISOString(),
          items: [
            { po_item_slug: fixture.po_item_slugs[0]!, qty: 4 },
            { po_item_slug: fixture.po_item_slugs[0]!, qty: 4 },
          ],
          notes: null,
        }),
      },
    );
    expect(response.status).toBe(400);
  });

  test("404 for an unknown PO slug", async () => {
    const response = await app.request(
      "/api/app/purchase/po/not-a-real-po/receipts",
      {
        method: "POST",
        headers: json(receiptCreateToken),
        body: JSON.stringify({
          expected_version: 1,
          idempotency_key: crypto.randomUUID(),
          warehouse_slug: "wh",
          receipt_date: new Date().toISOString(),
          items: [{ po_item_slug: "item", qty: 4 }],
          notes: null,
        }),
      },
    );
    expect(response.status).toBe(404);
  });

  test("exact receipt retry returns the original 201 response without duplicating the receipt", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    const idempotencyKey = crypto.randomUUID();
    const activityCountBefore = await prisma.loggingActivity.count({ where: { email: ACTOR } });
    const body = {
      expected_version: fixture.version,
      idempotency_key: idempotencyKey,
      warehouse_slug: fixture.warehouse_slug,
      receipt_date: new Date().toISOString(),
      items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 5 }],
      notes: null,
    };

    const first = await app.request(`/api/app/purchase/po/${fixture.po_slug}/receipts`, {
      method: "POST",
      headers: json(receiptCreateToken),
      body: JSON.stringify(body),
    });
    const firstBody = await first.json() as { data: unknown };
    const firstData = ResponsePurchaseReceiptSchema.parse(firstBody.data);
    const activityCountAfterFirst = await prisma.loggingActivity.count({ where: { email: ACTOR } });

    const retry = await app.request(`/api/app/purchase/po/${fixture.po_slug}/receipts`, {
      method: "POST",
      headers: json(receiptCreateToken),
      body: JSON.stringify(body),
    });
    const retryBody = await retry.json() as { data: unknown };
    const retryData = ResponsePurchaseReceiptSchema.parse(retryBody.data);
    const activityCountAfterRetry = await prisma.loggingActivity.count({ where: { email: ACTOR } });

    expect(first.status).toBe(201);
    expect(retry.status).toBe(201);
    expect(retryData).toEqual(firstData);
    expect(await prisma.purchaseReceipt.count({ where: { po_id: fixture.po_id } })).toBe(1);
    expect(activityCountAfterFirst).toBe(activityCountBefore + 1);
    expect(activityCountAfterRetry).toBe(activityCountAfterFirst);
  });

  test("rolls back a new receipt when its transactional audit cannot be written", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    const oversizedActor = `${"a".repeat(101)}@test.local`;
    const oversizedActorToken = await encryptAccess({
      sub: TEST_STAFF_ID,
      role: "staff",
      perms: ["purchase:po:local:receive"],
      is_system: false,
      email: oversizedActor,
    });
    const receiptCountBefore = await prisma.purchaseReceipt.count({ where: { po_id: fixture.po_id } });
    const activityCountBefore = await prisma.loggingActivity.count({ where: { email: oversizedActor } });

    const response = await app.request(`/api/app/purchase/po/${fixture.po_slug}/receipts`, {
      method: "POST",
      headers: json(oversizedActorToken),
      body: JSON.stringify({
        expected_version: fixture.version,
        idempotency_key: crypto.randomUUID(),
        warehouse_slug: fixture.warehouse_slug,
        receipt_date: new Date().toISOString(),
        items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 5 }],
        notes: null,
      }),
    });

    expect(response.status).toBe(500);
    expect(await prisma.purchaseReceipt.count({ where: { po_id: fixture.po_id } })).toBe(receiptCountBefore);
    expect(await prisma.loggingActivity.count({ where: { email: oversizedActor } })).toBe(activityCountBefore);
  });

  test("receipt rejects a stale PO version with 409", async () => {
    const fixture = await seedOrderedPo({ version: 2, ordered_quantities: [20] });
    const beforePo = await prisma.purchaseOrder.findUniqueOrThrow({
      where: { id: fixture.po_id },
      include: {
        items: { orderBy: { created_at: "asc" } },
        charges: { orderBy: { sort_order: "asc" } },
        payment_terms: { orderBy: { sort_order: "asc" } },
      },
    });
    const beforeReceiptCount = await prisma.purchaseReceipt.count({ where: { po_id: fixture.po_id } });
    const beforeChangeCount = await prisma.purchaseOrderChange.count({ where: { po_id: fixture.po_id } });
    const activityCountBefore = await prisma.loggingActivity.count({ where: { email: ACTOR } });
    const beforeMovementCount = await prisma.stockMovement.count({
      where: { entity_id: fixture.rm_ids[0]!, location_id: fixture.warehouse_id },
    });
    const beforeStock = await prisma.rMStock.findMany({
      where: { rm_id: fixture.rm_ids[0]!, location_id: fixture.warehouse_id },
      orderBy: { period_month: "asc" },
    });
    const response = await app.request(`/api/app/purchase/po/${fixture.po_slug}/receipts`, {
      method: "POST",
      headers: json(receiptCreateToken),
      body: JSON.stringify({
        expected_version: 1,
        idempotency_key: crypto.randomUUID(),
        warehouse_slug: fixture.warehouse_slug,
        receipt_date: new Date().toISOString(),
        items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 5 }],
        notes: null,
      }),
    });

    expect(response.status).toBe(409);
    expect(await response.clone().json()).toMatchObject({
      code: "STALE_PURCHASE_ORDER_VERSION",
      message: "Versi Purchase Order sudah berubah; muat ulang data",
    });
    const afterPo = await prisma.purchaseOrder.findUniqueOrThrow({
      where: { id: fixture.po_id },
      include: {
        items: { orderBy: { created_at: "asc" } },
        charges: { orderBy: { sort_order: "asc" } },
        payment_terms: { orderBy: { sort_order: "asc" } },
      },
    });
    expect(afterPo).toEqual(beforePo);
    expect(await prisma.purchaseReceipt.count({ where: { po_id: fixture.po_id } })).toBe(beforeReceiptCount);
    expect(await prisma.purchaseOrderChange.count({ where: { po_id: fixture.po_id } })).toBe(beforeChangeCount);
    expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(activityCountBefore);
    expect(await prisma.stockMovement.count({
      where: { entity_id: fixture.rm_ids[0]!, location_id: fixture.warehouse_id },
    })).toBe(beforeMovementCount);
    expect(await prisma.rMStock.findMany({
      where: { rm_id: fixture.rm_ids[0]!, location_id: fixture.warehouse_id },
      orderBy: { period_month: "asc" },
    })).toEqual(beforeStock);
  });
});
