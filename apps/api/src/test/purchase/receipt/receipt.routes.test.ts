import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import prisma from "../../../config/prisma.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { ResponsePurchaseReceiptSchema } from "@erp/shared/purchase/receipt/receipt.schema";
import {
  cleanupReceiptFixtures,
  legacyReceiptRequestHash,
  seedLegacyReceipt,
  seedReceivedPo,
  seedOrderedPo,
} from "./receipt.fixtures.js";
import * as receiptServiceModule from "../../../modules/application/purchase/po/receipt/receipt.service.js";
import { cleanupQcIncoming, fakeS3Storage } from "../../qc/incoming/incoming.fixture.js";
import { cleanupQcItemFixture, receiveAtQc, seedItemQcContext, shipToQc } from "../../qc/qc-item.fixture.js";
import { seedOldRowIssue } from "../../qc/qc-old-row.fixture.js";
import { cleanupTracking } from "../tracking/tracking.fixture.js";
import { cleanupShipping } from "../tracking/tracking.shipping.fixture.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";

fakeS3Storage();

let receiptCreateToken: string;
let receiptReverseToken: string;
let noPermToken: string;
let superToken: string;

const ACTOR = "receipt-route@test.local";
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({ ...auth(t), "content-type": "application/json" });

afterEach(async () => {
  await cleanupQcIncoming();
  await cleanupTracking();
  await cleanupShipping();
  await cleanupQcItemFixture();
  await ensureQcWarehouse();
  await cleanupReceiptFixtures();
  await prisma.loggingActivity.deleteMany({ where: { email: "receipt-route-other@test.local" } });
  await prisma.account.deleteMany({ where: { email: "receipt-route-other@test.local" } });
});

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

  // QC cutover (Q05): the system position passes the permission check, then the direct receipt is refused.
  test("system position bypasses permission checks and reaches the QC cutover guard", async () => {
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
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: "QC_RECEIPT_REQUIRED" });
  });
});

describe("receipt route lifecycle", () => {
  test("400 QC_RECEIPT_REQUIRED: a new direct receipt goes through QC Incoming and changes nothing", async () => {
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
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "QC_RECEIPT_REQUIRED" });
    expect(await prisma.purchaseReceipt.count({ where: { po_id: fixture.po_id } })).toBe(0);
    expect(await prisma.rMStock.count({ where: { rm_id: fixture.rm_ids[0]! } })).toBe(0);
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: fixture.po_id } });
    expect(po).toMatchObject({ status: "ORDERED", version: 1 });
  });

  test("400 QC_RECEIPT_REQUIRED: the legacy reversal cannot reverse a receipt item of a QC lot", async () => {
    // S4-2b T19 (N5): the lot of an OLD row (rm_id) is inserted directly; the LEGACY `incomingService.create` is gone.
    const old = await seedOldRowIssue();
    const lot = await prisma.qCLot.findUniqueOrThrow({
      where: { slug: old.lot_slug },
      select: { receipt_item: { select: { slug: true, receipt: { select: { slug: true, po: { select: { id: true, version: true } } } } } } },
    });
    const response = await app.request(
      `/api/app/purchase/po/receipts/${lot.receipt_item!.receipt.slug}/reverse`,
      {
        method: "POST",
        headers: json(superToken),
        body: JSON.stringify({
          expected_version: lot.receipt_item!.receipt.po.version,
          idempotency_key: crypto.randomUUID(),
          receipt_item_slug: lot.receipt_item!.slug,
          reason: "Coba reversal langsung",
        }),
      },
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "QC_RECEIPT_REQUIRED" });
    expect(await prisma.purchaseReceipt.count({ where: { po_id: lot.receipt_item!.receipt.po.id } })).toBe(1);
  });

  // Old receipt endpoints keep their old-row schema (S4-2b non-goal): a receipt item of an ITEM lot is not an old row (BR3, BR29).
  test("404 PURCHASE_RECEIPT_ITEM_NOT_FOUND: the legacy reversal does not see a receipt item of an item lot at Q", async () => {
    const ctx = await seedItemQcContext({ ordered: [10] });
    const created = await shipToQc(ctx, 10);
    await receiveAtQc(ctx, created.slug, [{ qty: 10 }]);
    const item = await prisma.purchaseReceiptItem.findFirstOrThrow({
      where: { po_item_id: ctx.po.po_item_ids[0]! },
      select: { slug: true, receipt: { select: { slug: true, po: { select: { version: true } } } } },
    });

    const response = await app.request(`/api/app/purchase/po/receipts/${item.receipt.slug}/reverse`, {
      method: "POST",
      headers: json(superToken),
      body: JSON.stringify({ expected_version: item.receipt.po.version, idempotency_key: crypto.randomUUID(), receipt_item_slug: item.slug, reason: "Coba reversal item" }),
    });

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: "PURCHASE_RECEIPT_ITEM_NOT_FOUND" });
    expect(await prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } })).toBe(1);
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

  // #178 (FU2): the key is scoped per PO, not per actor (decision 2026-10-27). Another actor with the
  // same key and body replays the first result only while it holds the category key itself.
  test("a reversal key replays across actors only with the reverse key and the same body", async () => {
    const fixture = await seedReceivedPo();
    const otherActor = "receipt-route-other@test.local";
    const staffRole = await prisma.role.findUniqueOrThrow({ where: { slug: "staff" } });
    // A second ACTIVE account: requireActive reads the account by token sub, so the actor id differs too.
    const other = await prisma.account.create({
      data: { email: otherActor, password: "dummy-not-used-in-token-tests", status: "ACTIVE", role_id: staffRole.id },
    });
    expect(other.id).not.toBe(TEST_STAFF_ID);
    const otherToken = await encryptAccess({ sub: other.id, role: "staff", perms: ["purchase:po:local:reverse"], is_system: false, email: otherActor });
    const otherNoKeyToken = await encryptAccess({ sub: other.id, role: "staff", perms: ["purchase:po:local:receive"], is_system: false, email: otherActor });
    const body = {
      expected_version: fixture.po_version,
      idempotency_key: crypto.randomUUID(),
      receipt_item_slug: fixture.receipt_item_slug,
      reason: "Koreksi lintas aktor",
    };
    const reverse = (token: string, payload: object) => app.request(
      `/api/app/purchase/po/receipts/${fixture.receipt_slug}/reverse`,
      { method: "POST", headers: json(token), body: JSON.stringify(payload) },
    );

    const first = await reverse(receiptReverseToken, body);
    expect(first.status).toBe(201);
    const firstData = ResponsePurchaseReceiptSchema.parse((await first.json() as { data: unknown }).data);

    expect((await reverse(otherNoKeyToken, body)).status).toBe(403);
    const changed = await reverse(otherToken, { ...body, reason: "Alasan lain" });
    expect(changed.status).toBe(409);
    expect((await changed.json() as { code: string }).code).toBe("PURCHASE_RECEIPT_IDEMPOTENCY_CONFLICT");

    const replay = await reverse(otherToken, body);
    expect(replay.status).toBe(201);
    expect(ResponsePurchaseReceiptSchema.parse((await replay.json() as { data: unknown }).data)).toEqual(firstData);
    expect(firstData.created_by).toBe(ACTOR);
    expect(await prisma.purchaseReceipt.count({ where: { po_id: fixture.po_id } })).toBe(2);
    expect(await prisma.loggingActivity.count({ where: { email: otherActor } })).toBe(0);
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

  // A receipt posted before the cutover stays replayable with its original key and payload.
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

    await seedLegacyReceipt(fixture, [{ item_index: 0, qty: 5 }], {
      actor: ACTOR, idempotency_key: idempotencyKey, request_hash: legacyReceiptRequestHash(fixture.po_slug, body),
    });
    const firstData = ResponsePurchaseReceiptSchema.parse((await receiptServiceModule.createReceiptWithReplayInfo(fixture.po_slug, {
      ...body, receipt_date: new Date(body.receipt_date),
    }, ACTOR, { id: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:receive"], is_system: false, email: ACTOR })).data);
    const activityCountAfterFirst = await prisma.loggingActivity.count({ where: { email: ACTOR } });

    const retry = await app.request(`/api/app/purchase/po/${fixture.po_slug}/receipts`, {
      method: "POST",
      headers: json(receiptCreateToken),
      body: JSON.stringify(body),
    });
    const retryBody = await retry.json() as { data: unknown };
    const retryData = ResponsePurchaseReceiptSchema.parse(retryBody.data);
    const activityCountAfterRetry = await prisma.loggingActivity.count({ where: { email: ACTOR } });

    expect(retry.status).toBe(201);
    expect(retryData).toEqual(firstData);
    expect(await prisma.purchaseReceipt.count({ where: { po_id: fixture.po_id } })).toBe(1);
    // The seeded receipt writes no activity; neither replay writes one.
    expect(activityCountAfterFirst).toBe(activityCountBefore);
    expect(activityCountAfterRetry).toBe(activityCountAfterFirst);
  });

  // CODE r2 F4: a replay returns the stored po_version, not the current PO version.
  test("an exact receipt retry after a later PO change returns the stored po_version and changes nothing", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    const idempotencyKey = crypto.randomUUID();
    const body = {
      expected_version: fixture.version,
      idempotency_key: idempotencyKey,
      receipt_date: new Date().toISOString(),
      items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 4 }],
      notes: null,
    };
    const seeded = await seedLegacyReceipt(fixture, [{ item_index: 0, qty: 4 }], {
      actor: ACTOR, idempotency_key: idempotencyKey, request_hash: legacyReceiptRequestHash(fixture.po_slug, body),
    });
    expect(seeded.po_version).toBe(2);
    await prisma.purchaseOrder.update({ where: { id: fixture.po_id }, data: { version: { increment: 1 } } });
    const state = async () => ({
      po: await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: fixture.po_id }, select: { status: true, version: true } }),
      receipts: await prisma.purchaseReceipt.count({ where: { po_id: fixture.po_id } }),
      movements: await prisma.stockMovement.count({ where: { entity_id: fixture.rm_ids[0]!, location_id: fixture.warehouse_id } }),
      stocks: (await prisma.rMStock.findMany({ where: { rm_id: fixture.rm_ids[0]!, location_id: fixture.warehouse_id }, orderBy: { period_month: "asc" } }))
        .map((row) => [row.period_month.toISOString(), Number(row.qty)]),
      activity: await prisma.loggingActivity.count({ where: { email: ACTOR } }),
    });
    const before = await state();
    expect(before.po.version).toBe(3);

    const retry = await app.request(`/api/app/purchase/po/${fixture.po_slug}/receipts`, {
      method: "POST", headers: json(receiptCreateToken), body: JSON.stringify(body),
    });
    expect(retry.status).toBe(201);
    const data = ResponsePurchaseReceiptSchema.parse((await retry.json() as { data: unknown }).data);
    expect(data.slug).toBe(seeded.receipt_slug);
    expect(data.po_version).toBe(2);
    expect(await state()).toEqual(before);
  });

  // A pre-cutover key with another body is a conflict, not a new receipt and not QC_RECEIPT_REQUIRED.
  test("a receipt key reused with a changed quantity or version returns 409 and changes nothing", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    const idempotencyKey = crypto.randomUUID();
    const body = {
      expected_version: fixture.version,
      idempotency_key: idempotencyKey,
      receipt_date: new Date().toISOString(),
      items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 5 }],
      notes: null,
    };
    await seedLegacyReceipt(fixture, [{ item_index: 0, qty: 5 }], {
      actor: ACTOR, idempotency_key: idempotencyKey, request_hash: legacyReceiptRequestHash(fixture.po_slug, body),
    });
    const before = {
      po: await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: fixture.po_id }, select: { status: true, version: true } }),
      receipts: await prisma.purchaseReceipt.count({ where: { po_id: fixture.po_id } }),
      activity: await prisma.loggingActivity.count({ where: { email: ACTOR } }),
    };
    const post = (payload: object) => app.request(`/api/app/purchase/po/${fixture.po_slug}/receipts`, {
      method: "POST", headers: json(receiptCreateToken), body: JSON.stringify(payload),
    });

    for (const changed of [
      { ...body, items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 6 }] },
      { ...body, expected_version: fixture.version + 1 },
    ]) {
      const response = await post(changed);
      expect(response.status).toBe(409);
      expect((await response.json() as { code: string }).code).toBe("PURCHASE_RECEIPT_IDEMPOTENCY_CONFLICT");
    }
    expect({
      po: await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: fixture.po_id }, select: { status: true, version: true } }),
      receipts: await prisma.purchaseReceipt.count({ where: { po_id: fixture.po_id } }),
      activity: await prisma.loggingActivity.count({ where: { email: ACTOR } }),
    }).toEqual(before);
  });

});
