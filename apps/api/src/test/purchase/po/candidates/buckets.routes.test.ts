import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { Prisma } from "@prisma/client";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID, LEGACY_CHARGE_CATEGORY_SLUG } from "../../../setup.js";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { markTermsPaidFixture } from "../payment/payment.fixture.js";
import { ResponsePurchaseRmCandidateBucketSchema } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { ResponsePurchaseRmSupplierCompareSchema } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { ResponsePurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import { cleanupUnitFixtures, releaseUnitsOf, submitUnitsOf } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import { poItemFixture } from "../po-item.fixture.js";

// S4-1 (T12): the candidate routes on item Work Orders. The paths take `:item_id` (BR4, BR18); the items of this file have
// fixed ids, so the paths read like the old slugs did. Supplier slugs keep the prefix.
const prefix = "rm-buckets-route-";
const actor = "candidate-buckets-route@test.local";
const fixture = poItemFixture("BKT-");
const ITEM_ID = {
  fragrance: "b0c4e7a1-0000-4000-8000-000000000001",
  local: "b0c4e7a1-0000-4000-8000-000000000002",
  import: "b0c4e7a1-0000-4000-8000-000000000003",
  fragranceSecond: "b0c4e7a1-0000-4000-8000-000000000004",
  fragranceCurrency: "b0c4e7a1-0000-4000-8000-000000000005",
} as const;
let unitIdOf = 0;
let fragranceToken = "";
let generalToken = "";
let emptyToken = "";
let fragranceCreateToken = "";
let fragranceReadOnlyToken = "";
let fragranceCreateOnlyToken = "";
let localToken = "";
let importToken = "";
let localCreateToken = "";
let importCreateToken = "";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const BucketEnvelopeSchema = z.object({
  status: z.literal("success"),
  data: ResponsePurchaseRmCandidateBucketSchema.array(),
});
const SupplierEnvelopeSchema = z.object({ status: z.literal("success"), data: ResponsePurchaseRmSupplierCompareSchema });
const PoEnvelopeSchema = z.object({ status: z.literal("success"), data: ResponsePurchaseOrderSchema });
const forbiddenMessage = "Anda tidak memiliki akses ke Kebutuhan dari WO ini";
const workOrderFields = async (itemId: string) => {
  const workOrder = await prisma.rMWorkOrder.findFirstOrThrow({ where: { item_id: itemId, month: 8, year: 2026 } });
  // A fresh key per request; replay tests reuse a key on purpose.
  return { work_order_id: workOrder.id, expected_work_order_version: workOrder.version, month: 8, year: 2026, idempotency_key: randomUUID() };
};
/** An RM item with a fixed id (the route validates a GUID), in the item unit KG. */
const createItemWithId = async (id: string, key: string): Promise<void> => {
  const item = await fixture.createItem(`BKT-${key}`);
  unitIdOf = item.unitId;
  await prisma.item.update({ where: { id: item.id }, data: { id } });
};
/** The PO line of an item: the item form of the old `rm_id` line. */
const poLine = async (slug: string, itemId: string) => {
  const item = await prisma.item.findUniqueOrThrow({ where: { id: itemId }, select: { name: true, unit_id: true } });
  return { slug, item_id: itemId, item_type: "RM" as const, unit_id: item.unit_id, item_unit_ratio_n: 1, item_unit_ratio_d: 1, rm_name_snapshot: item.name, ordered_qty: 1, manual_qty: 1, unit_price: 1 };
};
const clean = async () => {
  await cleanupUnitFixtures();
  await prisma.loggingActivity.deleteMany({ where: { email: actor } });
  await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: { supplier: { slug: { startsWith: prefix } } } } } });
  await prisma.purchaseOrderChange.deleteMany({ where: { po: { supplier: { slug: { startsWith: prefix } } } } });
  await prisma.purchaseOrderItem.deleteMany({ where: { po: { supplier: { slug: { startsWith: prefix } } } } });
  await prisma.purchaseOrder.deleteMany({ where: { supplier: { slug: { startsWith: prefix } } } });
  await prisma.rMWorkOrderChange.deleteMany({ where: { item_id: { in: Object.values(ITEM_ID) } } });
  await prisma.rMRecommendationCorrection.deleteMany({ where: { item_id: { in: Object.values(ITEM_ID) } } });
  await prisma.rMWorkOrder.deleteMany({ where: { item_id: { in: Object.values(ITEM_ID) } } });
  await prisma.itemSupplier.deleteMany({ where: { item_id: { in: Object.values(ITEM_ID) } } });
  await prisma.supplier.deleteMany({ where: { slug: { startsWith: prefix } } });
  await fixture.cleanup();
};
beforeAll(async () => {
  // T48 (AC28b): `GET candidates/<category>` needs a candidate key of the category or a forecast key; the read key alone is 403.
  // These list tokens hold the read key and the candidate-approve key of their categories, as a legacy Purchase reader does.
  fragranceToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:fragrance:read", "purchase:po:fragrance:candidate-approve"], is_system: false, email: actor });
  generalToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:import:read", "purchase:po:local:candidate-approve", "purchase:po:import:candidate-approve"], is_system: false, email: actor });
  emptyToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: actor });
  fragranceCreateToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:fragrance:read", "purchase:po:fragrance:write"], is_system: false, email: actor });
  fragranceReadOnlyToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:fragrance:read"], is_system: false, email: actor });
  fragranceCreateOnlyToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:fragrance:write"], is_system: false, email: actor });
  localToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:local:candidate-approve"], is_system: false, email: actor });
  importToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:import:read", "purchase:po:import:candidate-approve"], is_system: false, email: actor });
  localCreateToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:local:write"], is_system: false, email: actor });
  importCreateToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:import:read", "purchase:po:import:write"], is_system: false, email: actor });
});

/** A second item of the fragrance supplier with its own APPROVED Work Order of the period (DIRILIS). */
const addFragranceItem = async (id: string, key: string, supplierSlug: string, preferred = true): Promise<void> => {
  const supplier = await prisma.supplier.findUniqueOrThrow({ where: { slug: supplierSlug } });
  await createItemWithId(id, key);
  await prisma.itemSupplier.create({ data: { item_id: id, supplier_id: supplier.id, currency: supplier.currency, unit_price: 1, min_buy: 1, lead_time: 1, is_preferred: preferred } });
  await releaseUnitsOf([(await prisma.rMWorkOrder.create({ data: { item_id: id, item_type: "RM", month: 8, year: 2026, quantity: 100, status: "APPROVED", approved_by: actor, approved_at: new Date(), created_by: actor } })).id]);
};

describe("fragrance candidate scoped workflow", () => {
  const fragranceRm = ITEM_ID.fragrance;
  const fragranceSupplier = `${prefix}supplier-fragrance`;
  const generalRm = ITEM_ID.local;
  const generalSupplier = `${prefix}supplier-local`;
  const comparePath = (itemId: string) => `/api/app/purchase/po/candidates/fragrance/${itemId}/suppliers`;
  const addPath = (itemId: string) => `/api/app/purchase/po/candidates/fragrance/${itemId}/add-to-draft`;
  const body = (supplier_slug: string, qty = 2) => ({ supplier_slug, qty, unit_price: 1, currency: "IDR" as const });
  const add = async (itemId: string, requestBody: object) => app.request(addPath(itemId), {
    method: "POST",
    headers: { ...auth(fragranceCreateToken), "Content-Type": "application/json" },
    body: JSON.stringify({ ...(await workOrderFields(itemId)), ...requestBody }),
  });

  test("fragrance token compares suppliers without a Local or Import read grant", async () => {
    const response = await app.request(comparePath(fragranceRm), { headers: auth(fragranceCreateToken) });
    expect(response.status).toBe(200);
    const data = SupplierEnvelopeSchema.parse(await response.json()).data;
    expect(data.item?.id).toBe(fragranceRm);
    expect(data).not.toHaveProperty("rm_slug");
  });

  test("scoped comparison hides classification and enforces authentication/read", async () => {
    expect((await app.request(comparePath(generalRm), { headers: auth(fragranceCreateToken) })).status).toBe(403);
    expect((await app.request(comparePath(fragranceRm))).status).toBe(401);
    expect((await app.request(comparePath(fragranceRm), { headers: auth(fragranceCreateOnlyToken) })).status).toBe(403);
  });

  test("add-to-draft creates then merges into one fragrance draft with exact category grants", async () => {
    const created = await add(fragranceRm, body(fragranceSupplier, 2));
    expect(created.status).toBe(201);
    const first = PoEnvelopeSchema.parse(await created.json()).data;
    expect(first.items?.[0]?.ordered_qty).toBe(2);

    const merged = await add(fragranceRm, body(fragranceSupplier, 3));
    expect(merged.status).toBe(201);
    const second = PoEnvelopeSchema.parse(await merged.json()).data;
    expect(second.slug).toBe(first.slug);
    expect(second.items?.[0]?.ordered_qty).toBe(5);
    expect(await prisma.purchaseOrder.count({ where: { supplier: { slug: fragranceSupplier }, status: "DRAFT" } })).toBe(1);
    expect(await prisma.loggingActivity.count({ where: { email: actor, activity: "CREATE", description: { contains: fragranceRm } } })).toBe(2);
  });

  test("review r2 F2: add to draft goes into the supplier draft that already holds the item, not a newer empty draft", async () => {
    expect((await add(fragranceRm, body(fragranceSupplier, 2))).status).toBe(201);
    const holder = await prisma.purchaseOrder.findFirstOrThrow({ where: { supplier: { slug: fragranceSupplier }, status: "DRAFT" } });
    const supplier = await prisma.supplier.findUniqueOrThrow({ where: { slug: fragranceSupplier } });
    // A newer draft of the same supplier without this item.
    await prisma.purchaseOrder.create({
      data: {
        slug: `${prefix}newer-empty-draft`, supplier_id: supplier.id, status: "DRAFT", source: "MANUAL", currency: holder.currency,
        exchange_rate: holder.exchange_rate, exchange_rate_date: holder.exchange_rate_date, po_date: holder.po_date,
        total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
        created_by: actor, updated_by: actor, created_at: new Date(Date.now() + 60_000),
      },
    });

    const second = await add(fragranceRm, body(fragranceSupplier, 3));

    expect(second.status).toBe(201);
    const items = await prisma.purchaseOrderItem.findMany({ where: { item_id: fragranceRm, po: { status: "DRAFT" } }, select: { po_id: true, ordered_qty: true } });
    expect(items).toHaveLength(1);
    expect(items[0]!.po_id).toBe(holder.id);
    expect(items[0]!.ordered_qty.toNumber()).toBe(5);
  });

  test("concurrent additions create one supplier draft containing both fragrance items", async () => {
    const supplier = await prisma.supplier.findUniqueOrThrow({ where: { slug: fragranceSupplier } });
    await addFragranceItem(ITEM_ID.fragranceSecond, "fragrance-second", fragranceSupplier);

    const responses = await Promise.all([
      add(fragranceRm, body(fragranceSupplier, 2)),
      add(ITEM_ID.fragranceSecond, body(fragranceSupplier, 3)),
    ]);

    expect(responses.map((response) => response.status)).toEqual([201, 201]);
    const drafts = await prisma.purchaseOrder.findMany({
      where: { supplier_id: supplier.id, status: "DRAFT" },
      include: { items: true },
    });
    expect(drafts).toHaveLength(1);
    expect(drafts[0]?.items.map((item) => [item.item_id, item.ordered_qty.toNumber()]).sort()).toEqual([
      [fragranceRm, 2],
      [ITEM_ID.fragranceSecond, 3],
    ]);
  });

  test("concurrent additions to an existing draft preserve both quantities", async () => {
    expect((await add(fragranceRm, body(fragranceSupplier, 2))).status).toBe(201);

    const responses = await Promise.all([
      add(fragranceRm, body(fragranceSupplier, 3)),
      add(fragranceRm, body(fragranceSupplier, 4)),
    ]);

    expect(responses.map((response) => response.status)).toEqual([201, 201]);
    const draft = await prisma.purchaseOrder.findFirstOrThrow({
      where: { supplier: { slug: fragranceSupplier }, status: "DRAFT" },
      include: { items: true },
    });
    expect(draft.items).toHaveLength(1);
    expect(draft.items[0]?.ordered_qty.toNumber()).toBe(9);
  });

  test("add-to-draft preserves charges and payment terms on an existing draft", async () => {
    const created = await add(fragranceRm, body(fragranceSupplier, 2));
    expect(created.status).toBe(201);
    const first = PoEnvelopeSchema.parse(await created.json()).data;
    const dueDate = "2026-09-30T00:00:00.000Z";

    const financials = await app.request(`/api/app/purchase/po/${first.slug}/financials`, {
      method: "PATCH",
      headers: { ...auth(fragranceCreateToken), "Content-Type": "application/json" },
      body: JSON.stringify({
        expected_version: first.version,
        charges: [
          { label: "Handling", charge_type: "FIXED", fixed_amount: 7.5, category_slug: LEGACY_CHARGE_CATEGORY_SLUG },
          { label: "Insurance", charge_type: "PERCENT", percent_value: 10, category_slug: LEGACY_CHARGE_CATEGORY_SLUG },
        ],
        payment_terms: [
          { percent_of_total: 50, due_date: dueDate },
          { percent_of_total: 50, due_date: "2026-10-30T00:00:00.000Z" },
        ],
      }),
    });
    expect(financials.status).toBe(200);
    const financialDraft = PoEnvelopeSchema.parse(await financials.json()).data;
    expect(financialDraft.charges).toHaveLength(2);
    expect(financialDraft.payment_terms).toHaveLength(2);
    expect(financialDraft.total_amount).toBe(9.7);

    const merged = await add(fragranceRm, body(fragranceSupplier, 3));
    expect(merged.status).toBe(201);
    const result = PoEnvelopeSchema.parse(await merged.json()).data;
    expect(result.items?.[0]?.ordered_qty).toBe(5);
    expect(result.total_amount).toBe(13);
    expect(result.charges?.map(({ label, charge_type, percent_value, amount }) => ({ label, charge_type, percent_value, amount }))).toEqual([
      { label: "Handling", charge_type: "FIXED", percent_value: null, amount: 7.5 },
      { label: "Insurance", charge_type: "PERCENT", percent_value: 10, amount: 0.5 },
    ]);
    expect(result.payment_terms?.map(({ percent_of_total, due_date, amount }) => ({ percent_of_total, due_date, amount }))).toEqual([
      { percent_of_total: 50, due_date: new Date(dueDate), amount: 6.5 },
      { percent_of_total: 50, due_date: new Date("2026-10-30T00:00:00.000Z"), amount: 6.5 },
    ]);
  });

  test("compare names the merge draft, and a merge keeps its rate while a new draft takes the entered rate (D4)", async () => {
    const supplier = await prisma.supplier.findUniqueOrThrow({ where: { slug: fragranceSupplier } });
    await prisma.supplier.update({ where: { id: supplier.id }, data: { currency: "USD" } });
    // BR4: a supplier currency change keeps the links; the USD price lives on the link (BR8).
    await prisma.itemSupplier.updateMany({ where: { supplier_id: supplier.id }, data: { currency: "USD" } });
    const usd = (supplier_slug: string, qty: number, exchange_rate: number) => ({ supplier_slug, qty, unit_price: 1, currency: "USD" as const, exchange_rate, exchange_rate_date: "2026-10-23" });
    const compareBefore = SupplierEnvelopeSchema.parse(await (await app.request(comparePath(fragranceRm), { headers: auth(fragranceCreateToken) })).json()).data;
    expect(compareBefore.suppliers.find((row) => row.supplier_slug === fragranceSupplier)?.merge_draft).toBeNull();

    const created = await add(fragranceRm, usd(fragranceSupplier, 2, 15800));
    expect(created.status).toBe(201);
    const first = PoEnvelopeSchema.parse(await created.json()).data;
    expect(first.exchange_rate).toBe(15800);

    const compareAfter = SupplierEnvelopeSchema.parse(await (await app.request(comparePath(fragranceRm), { headers: auth(fragranceCreateToken) })).json()).data;
    expect(compareAfter.suppliers.find((row) => row.supplier_slug === fragranceSupplier)?.merge_draft).toEqual({ slug: first.slug, exchange_rate: 15800 });

    const merged = await add(fragranceRm, usd(fragranceSupplier, 3, 16500));
    expect(merged.status).toBe(201);
    const second = PoEnvelopeSchema.parse(await merged.json()).data;
    expect([second.slug, second.exchange_rate, second.items?.[0]?.ordered_qty]).toEqual([first.slug, 15800, 5]);
  });

  test("add-to-draft replay with the same key and payload returns the same draft without adding qty again (Codex r1 A-F3)", async () => {
    const fields = await workOrderFields(fragranceRm);
    const send = (requestBody: object) => app.request(addPath(fragranceRm), {
      method: "POST", headers: { ...auth(fragranceCreateToken), "Content-Type": "application/json" }, body: JSON.stringify({ ...fields, ...requestBody }),
    });
    const first = await send(body(fragranceSupplier, 4));
    expect(first.status).toBe(201);
    const created = PoEnvelopeSchema.parse(await first.json()).data;
    const replay = await send(body(fragranceSupplier, 4));
    expect(replay.status).toBe(201);
    const replayed = PoEnvelopeSchema.parse(await replay.json()).data;
    expect([replayed.slug, replayed.items?.[0]?.ordered_qty, replayed.version]).toEqual([created.slug, 4, created.version]);
    expect(await prisma.loggingActivity.count({ where: { email: actor, activity: "CREATE", description: { contains: fragranceRm } } })).toBe(1);

    const conflict = await send(body(fragranceSupplier, 5));
    expect(conflict.status).toBe(409);
    expect((await conflict.json()).code).toBe("IDEMPOTENCY_CONFLICT");
  });

  test("a replay is refused without PO detail once the draft's supplier left the route category (Codex r2 A-F1)", async () => {
    const fields = await workOrderFields(fragranceRm);
    const send = () => app.request(addPath(fragranceRm), {
      method: "POST", headers: { ...auth(fragranceCreateToken), "Content-Type": "application/json" }, body: JSON.stringify({ ...fields, ...body(fragranceSupplier, 2) }),
    });
    expect((await send()).status).toBe(201);
    await prisma.supplier.update({ where: { slug: fragranceSupplier }, data: { is_fragrance: false, source: "IMPORT" } });
    const replay = await send();
    expect(replay.status).toBe(403);
    expect(JSON.stringify(await replay.json())).not.toContain("po_number");
  });

  test("the same key sent to two suppliers at once gives one draft and one 409 (Codex r2 A-F2)", async () => {
    const fields = await workOrderFields(fragranceRm);
    const supplier = await prisma.supplier.findUniqueOrThrow({ where: { slug: fragranceSupplier } });
    const otherSlug = `${prefix}supplier-fragrance-b`;
    const other = await prisma.supplier.create({ data: { code: "BKT-FRAG-B", slug: otherSlug, name: "fragrance b", source: supplier.source, currency: supplier.currency, is_fragrance: true, updated_by: actor } });
    await prisma.itemSupplier.create({ data: { item_id: fragranceRm, supplier_id: other.id, currency: other.currency, unit_price: 1, min_buy: 1, lead_time: 1, is_preferred: false } });
    const send = (supplierSlug: string) => app.request(addPath(fragranceRm), {
      method: "POST", headers: { ...auth(fragranceCreateToken), "Content-Type": "application/json" }, body: JSON.stringify({ ...fields, ...body(supplierSlug, 2) }),
    });
    // Barrier (Codex r3 F1): hold the item row lock so both requests are in flight together. With the key lock, the
    // second waits on the key; without it, both would pass the key check and the loser would fail BR-1 (422).
    const waiting = async (): Promise<number> => {
      const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
        SELECT COUNT(*)::int AS waiting FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`;
      return row?.waiting ?? 0;
    };
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
    const holder = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM items WHERE id = ${fragranceRm} FOR UPDATE`;
      taken();
      await released;
    }, { timeout: 20_000 });
    let results: Response[] = [];
    try {
      await lockTaken;
      const baseline = await waiting();
      const pending = Promise.all([send(fragranceSupplier), send(otherSlug)]);
      for (let attempt = 0; attempt < 250 && await waiting() < baseline + 2; attempt += 1) await Bun.sleep(20);
      expect(await waiting()).toBeGreaterThanOrEqual(baseline + 2);
      release();
      results = await pending;
    } finally {
      release();
      await holder;
    }
    expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
    const conflict = results.find((result) => result.status === 409);
    expect((await conflict?.json())?.code).toBe("IDEMPOTENCY_CONFLICT");
    expect(await prisma.purchaseOrderItem.count({ where: { item_id: fragranceRm, po: { status: "DRAFT" } } })).toBe(1);
  });

  test("parallel identical add-to-draft requests with one key apply the qty once", async () => {
    const fields = await workOrderFields(fragranceRm);
    const send = () => app.request(addPath(fragranceRm), {
      method: "POST", headers: { ...auth(fragranceCreateToken), "Content-Type": "application/json" }, body: JSON.stringify({ ...fields, ...body(fragranceSupplier, 3) }),
    });
    const results = await Promise.all([send(), send(), send()]);
    expect(results.map((result) => result.status)).toEqual([201, 201, 201]);
    const item = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po: { supplier: { slug: fragranceSupplier }, status: "DRAFT" } } });
    expect(item.ordered_qty.toNumber()).toBe(3);
  });

  test("add-to-draft never merges into a draft whose currency differs from the supplier", async () => {
    const created = await add(fragranceRm, body(fragranceSupplier, 2));
    expect(created.status).toBe(201);
    const first = PoEnvelopeSchema.parse(await created.json()).data;
    const supplier = await prisma.supplier.findUniqueOrThrow({ where: { slug: fragranceSupplier } });
    const otherCurrency = supplier.currency === "USD" ? "EUR" : "USD";
    await prisma.purchaseOrder.update({ where: { slug: first.slug }, data: { currency: otherCurrency, exchange_rate: 16000 } });
    const before = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: first.slug }, include: { items: true } });

    // Same item: BR-1 rejects a second active PO and points at the existing draft; nothing is re-denominated.
    const sameRm = await add(fragranceRm, body(fragranceSupplier, 3));
    expect(sameRm.status).toBe(422);
    expect((await sameRm.json()).message).toContain(first.slug);

    // Another item: a new draft in the supplier currency is created instead of merging.
    await addFragranceItem(ITEM_ID.fragranceCurrency, "fragrance-currency", fragranceSupplier);
    const otherRm = await add(ITEM_ID.fragranceCurrency, body(fragranceSupplier, 3));
    expect(otherRm.status).toBe(201);
    const second = PoEnvelopeSchema.parse(await otherRm.json()).data;
    expect(second.slug).not.toBe(first.slug);
    expect(second.currency).toBe(supplier.currency);

    expect(await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: first.slug }, include: { items: true } })).toEqual(before);
  });

  test("add-to-draft rejects a legacy PAID Draft without changing its snapshot", async () => {
    const created = await add(fragranceRm, body(fragranceSupplier, 2));
    expect(created.status).toBe(201);
    const first = PoEnvelopeSchema.parse(await created.json()).data;
    const financials = await app.request(`/api/app/purchase/po/${first.slug}/financials`, {
      method: "PATCH",
      headers: { ...auth(fragranceCreateToken), "Content-Type": "application/json" },
      body: JSON.stringify({ expected_version: first.version, payment_terms: [{ percent_of_total: 100, due_date: "2026-09-30T00:00:00.000Z" }] }),
    });
    expect(financials.status).toBe(200);
    const term = await prisma.purchaseOrderPaymentTerm.findFirstOrThrow({ where: { po: { slug: first.slug } } });
    await markTermsPaidFixture(term.po_id, actor);
    const before = await prisma.purchaseOrder.findUniqueOrThrow({
      where: { slug: first.slug },
      include: { items: { include: { allocations: true } }, charges: true, payment_terms: true, changes: true },
    });

    const merged = await add(fragranceRm, body(fragranceSupplier, 3));
    expect(merged.status).toBe(422);
    const after = await prisma.purchaseOrder.findUniqueOrThrow({
      where: { slug: first.slug },
      include: { items: { include: { allocations: true } }, charges: true, payment_terms: true, changes: true },
    });
    expect(JSON.parse(JSON.stringify(after))).toEqual(JSON.parse(JSON.stringify(before)));
  });

  test("cross-bucket item targeting a supplier with a legacy PAID Draft returns stable 403 without mutation", async () => {
    const supplier = await prisma.supplier.findUniqueOrThrow({ where: { slug: generalSupplier } });
    const draft = await prisma.purchaseOrder.create({
      data: {
        slug: `${prefix}cross-bucket-paid`, supplier_id: supplier.id, source: "MANUAL", status: "DRAFT",
        currency: "IDR", exchange_rate: 1, version: 1, po_date: new Date("2026-08-01"),
        total_amount: 1, total_amount_idr: 1, supplier_payable_amount: 1, supplier_payable_amount_idr: 1, created_by: actor, updated_by: actor,
        items: { create: await poLine(`${prefix}cross-bucket-paid-item`, generalRm) },
        payment_terms: { create: { slug: `${prefix}cross-bucket-paid-term`, percent_of_total: 100, due_date: new Date("2026-08-31"), amount: 1, amount_idr: 1, status: "PAID", paid_at: new Date(), paid_by: actor, paid_amount: 1, paid_amount_idr: 1, sort_order: 0 } },
      },
    });
    const snapshot = () => prisma.purchaseOrder.findUniqueOrThrow({
      where: { id: draft.id },
      include: { items: { include: { allocations: true } }, charges: true, payment_terms: true, changes: true },
    });
    const before = await snapshot();

    const response = await add(generalRm, body(generalSupplier));

    expect(response.status).toBe(403);
    expect((await response.json()).message).toBe(forbiddenMessage);
    expect(JSON.parse(JSON.stringify(await snapshot()))).toEqual(JSON.parse(JSON.stringify(before)));
  });

  test("add-to-draft rejects general item, general supplier, and missing create permission", async () => {
    for (const [itemId, supplierSlug, token, message] of [
      [generalRm, generalSupplier, fragranceCreateToken, "Anda tidak memiliki akses ke Kebutuhan dari WO ini"],
      [fragranceRm, generalSupplier, fragranceCreateToken, forbiddenMessage],
      [fragranceRm, fragranceSupplier, fragranceReadOnlyToken, null],
    ] as const) {
      const response = await app.request(addPath(itemId), {
        method: "POST",
        headers: { ...auth(token), "Content-Type": "application/json" },
        body: JSON.stringify({ ...(await workOrderFields(itemId)), ...body(supplierSlug) }),
      });
      expect(response.status).toBe(403);
      if (message) expect((await response.json()).message).toBe(message);
    }
  });

  test("add-to-draft rejects malformed and non-strict JSON bodies", async () => {
    const malformed = await app.request(addPath(fragranceRm), {
      method: "POST",
      headers: { ...auth(fragranceCreateToken), "Content-Type": "application/json" },
      body: "{",
    });
    const nonStrict = await add(fragranceRm, { ...body(fragranceSupplier), unexpected: true });

    expect(malformed.status).toBe(400);
    expect(nonStrict.status).toBe(400);
  });

  test("add-to-draft authorizes the selected Supplier even when a draft has mixed item history", async () => {
    const fragranceSupplierRow = await prisma.supplier.findUniqueOrThrow({ where: { slug: fragranceSupplier } });
    await prisma.purchaseOrder.create({
      data: {
        id: `${prefix}mixed-po`, slug: `${prefix}mixed-po`, supplier_id: fragranceSupplierRow.id,
        status: "DRAFT", source: "MANUAL", currency: "IDR", exchange_rate: 1, version: 1,
        // BR2 (T7): the merge target must sit in the WO month of the line that joins it.
        po_date: new Date(Date.UTC(2026, 7, 31)), total_amount: 1, total_amount_idr: 1, supplier_payable_amount: 1, supplier_payable_amount_idr: 1, created_by: actor, updated_by: actor,
        items: { create: { id: `${prefix}mixed-item`, ...(await poLine(`${prefix}mixed-item`, generalRm)) } },
      },
    });

    const response = await app.request(addPath(fragranceRm), {
      method: "POST",
      headers: { ...auth(fragranceCreateToken), "Content-Type": "application/json" },
      body: JSON.stringify({ ...(await workOrderFields(fragranceRm)), ...body(fragranceSupplier) }),
    });
    // Hotfix 2026-11-04: the mixed line no longer fails on a missing override_reason; authorization still passes.
    expect(response.status).toBe(201);
  });
});
// T48: the totals read answers 503 before the release (N9).
useApprovalRelease();
beforeEach(async () => {
  await clean();
  const workOrderIds: number[] = [];
  for (const [key, isFragrance, source] of [["fragrance", true, "LOCAL"], ["local", false, "LOCAL"], ["import", false, "IMPORT"]] as const) {
    await createItemWithId(ITEM_ID[key], key);
    const supplier = await prisma.supplier.create({ data: { code: `BKT-${key}`, slug: `${prefix}supplier-${key}`, name: key, source, currency: source === "IMPORT" ? "USD" : "IDR", is_fragrance: isFragrance, updated_by: actor } });
    await prisma.itemSupplier.create({ data: { item_id: ITEM_ID[key], supplier_id: supplier.id, currency: supplier.currency, unit_price: 1, min_buy: 1, lead_time: 1, is_preferred: true } });
    workOrderIds.push((await prisma.rMWorkOrder.create({ data: { item_id: ITEM_ID[key], item_type: "RM", month: 8, year: 2026, quantity: 100, status: "APPROVED", approved_by: actor, approved_at: new Date(), created_by: actor } })).id);
  }
  // Workflow change: the units are DIRILIS, so the WOs are listed and can go into a PO (BR24, BR28).
  await releaseUnitsOf(workOrderIds);
});
afterEach(clean);

describe("candidate bucket permissions", () => {
  test("fragrance permission returns only fragrance rows", async () => {
    const response = await app.request("/api/app/purchase/po/candidates/fragrance?month=8&year=2026", { headers: auth(fragranceToken) });
    expect(response.status).toBe(200);
    expect(BucketEnvelopeSchema.parse(await response.json()).data).toMatchObject([{
      item: { id: ITEM_ID.fragrance },
      supplier_slug: `${prefix}supplier-fragrance`,
      supplier_name: "fragrance",
      source: "LOCAL",
    }]);
  });

  test("manual PO does not hide an approved candidate; a Work Order-backed PO hides it only once it covers the whole Work Order", async () => {
    const supplier = await prisma.supplier.findUniqueOrThrow({ where: { slug: `${prefix}supplier-fragrance` } });
    const po = await prisma.purchaseOrder.create({
      data: {
        id: `${prefix}candidate-visibility-po`, slug: `${prefix}candidate-visibility-po`,
        supplier_id: supplier.id, status: "DRAFT", source: "MANUAL", currency: "IDR",
        exchange_rate: 1, po_date: new Date("2026-08-01"), total_amount: 1, total_amount_idr: 1, supplier_payable_amount: 1, supplier_payable_amount_idr: 1,
        created_by: actor, updated_by: actor,
        items: { create: { id: `${prefix}candidate-visibility-item`, ...(await poLine(`${prefix}candidate-visibility-item`, ITEM_ID.fragrance)) } },
      },
    });
    const path = "/api/app/purchase/po/candidates/fragrance?month=8&year=2026";

    const manualResponse = await app.request(path, { headers: auth(fragranceToken) });
    expect(manualResponse.status).toBe(200);
    expect(BucketEnvelopeSchema.parse(await manualResponse.json()).data.map((row) => row.item?.id)).toContain(ITEM_ID.fragrance);

    await prisma.purchaseOrder.update({ where: { id: po.id }, data: { source: "FORECAST_WORK_ORDER" } });
    const unallocated = await app.request(path, { headers: auth(fragranceToken) });
    expect(BucketEnvelopeSchema.parse(await unallocated.json()).data.map((row) => row.item?.id)).toContain(ITEM_ID.fragrance);

    const workOrder = await prisma.rMWorkOrder.findFirstOrThrow({ where: { item_id: ITEM_ID.fragrance, month: 8, year: 2026 } });
    await prisma.pOWorkOrderAllocation.create({
      data: { work_order_id: workOrder.id, po_item_id: `${prefix}candidate-visibility-item`, allocated_qty: workOrder.quantity, created_by: actor },
    });
    // T48 (AC28d): the allocation finishes the only legacy unit of the category, so the candidate key gets 403 and a forecast key
    // reads the list, where the fully allocated legacy Work Order keeps its old drop.
    expect((await app.request(path, { headers: auth(fragranceToken) })).status).toBe(403);
    const forecastToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:submit"], is_system: false, email: actor });
    const workOrderResponse = await app.request(path, { headers: auth(forecastToken) });
    expect(workOrderResponse.status).toBe(200);
    expect(BucketEnvelopeSchema.parse(await workOrderResponse.json()).data.map((row) => row.item?.id)).not.toContain(ITEM_ID.fragrance);
  });

  test("general permission returns the local and import rows", async () => {
    const local = await app.request("/api/app/purchase/po/candidates/general/local?month=8&year=2026", { headers: auth(generalToken) });
    const imported = await app.request("/api/app/purchase/po/candidates/general/import?month=8&year=2026", { headers: auth(generalToken) });
    expect(local.status).toBe(200);
    expect(imported.status).toBe(200);
    const localBody = BucketEnvelopeSchema.parse(await local.json());
    const importedBody = BucketEnvelopeSchema.parse(await imported.json());
    expect(localBody.data).toMatchObject([{
      item: { id: ITEM_ID.local },
      supplier_slug: `${prefix}supplier-local`,
      supplier_name: "local",
      source: "LOCAL",
    }]);
    expect(importedBody.data).toMatchObject([{
      item: { id: ITEM_ID.import },
      supplier_slug: `${prefix}supplier-import`,
      supplier_name: "import",
      source: "IMPORT",
    }]);
  });
  for (const path of [
    "/api/app/purchase/po/candidates/fragrance",
    "/api/app/purchase/po/candidates/general/local",
    "/api/app/purchase/po/candidates/general/import",
  ]) {
    test(`${path}: returns 401 without a token`, async () => {
      expect((await app.request(path)).status).toBe(401);
    });
  }
  test("returns 403 for missing permission and for general access to fragrance", async () => {
    expect((await app.request("/api/app/purchase/po/candidates/fragrance", { headers: auth(emptyToken) })).status).toBe(403);
    expect((await app.request("/api/app/purchase/po/candidates/fragrance", { headers: auth(generalToken) })).status).toBe(403);
    expect((await app.request("/api/app/purchase/po/candidates/general/local", { headers: auth(fragranceToken) })).status).toBe(403);
  });
  test("each category read key is isolated from both other candidate buckets", async () => {
    // The period of the fixture: a category with no unfinished legacy unit answers 403 to a candidate key (AC28d).
    expect((await app.request("/api/app/purchase/po/candidates/general/local?month=8&year=2026", { headers: auth(localToken) })).status).toBe(200);
    expect((await app.request("/api/app/purchase/po/candidates/general/import", { headers: auth(localToken) })).status).toBe(403);
    expect((await app.request("/api/app/purchase/po/candidates/fragrance", { headers: auth(localToken) })).status).toBe(403);
    expect((await app.request("/api/app/purchase/po/candidates/general/import?month=8&year=2026", { headers: auth(importToken) })).status).toBe(200);
    expect((await app.request("/api/app/purchase/po/candidates/general/local", { headers: auth(importToken) })).status).toBe(403);
    expect((await app.request("/api/app/purchase/po/candidates/fragrance", { headers: auth(importToken) })).status).toBe(403);
  });
  test("supplier comparisons reject an item from the other general scope", async () => {
    expect((await app.request(`/api/app/purchase/po/candidates/general/local/${ITEM_ID.local}/suppliers`, { headers: auth(localToken) })).status).toBe(200);
    expect((await app.request(`/api/app/purchase/po/candidates/general/import/${ITEM_ID.import}/suppliers`, { headers: auth(importToken) })).status).toBe(200);
    expect((await app.request(`/api/app/purchase/po/candidates/general/local/${ITEM_ID.import}/suppliers`, { headers: auth(localToken) })).status).toBe(403);
    expect((await app.request(`/api/app/purchase/po/candidates/general/import/${ITEM_ID.local}/suppliers`, { headers: auth(importToken) })).status).toBe(403);
  });
  test("direct general add-to-draft enforces matching item scope", async () => {
    const localBody = { supplier_slug: `${prefix}supplier-local`, qty: 1, unit_price: 1, currency: "IDR" };
    // Each call below needs its own key; workOrderFields already returns a fresh one.
    const localWorkOrder = await workOrderFields(ITEM_ID.local);
    const importWorkOrder = await workOrderFields(ITEM_ID.import);
    const localMatch = await app.request(`/api/app/purchase/po/candidates/general/local/${ITEM_ID.local}/add-to-draft`, {
      method: "POST", headers: { ...auth(localCreateToken), "Content-Type": "application/json" }, body: JSON.stringify({ ...localBody, ...localWorkOrder }),
    });
    const importMatch = await app.request(`/api/app/purchase/po/candidates/general/import/${ITEM_ID.import}/add-to-draft`, {
      method: "POST", headers: { ...auth(importCreateToken), "Content-Type": "application/json" },
      body: JSON.stringify({ ...localBody, ...importWorkOrder, supplier_slug: `${prefix}supplier-import`, currency: "USD", exchange_rate: 1, exchange_rate_date: "2026-09-04" }),
    });
    const localCross = await app.request(`/api/app/purchase/po/candidates/general/local/${ITEM_ID.import}/add-to-draft`, {
      method: "POST", headers: { ...auth(localCreateToken), "Content-Type": "application/json" }, body: JSON.stringify({ ...localBody, ...importWorkOrder }),
    });
    const importCross = await app.request(`/api/app/purchase/po/candidates/general/import/${ITEM_ID.local}/add-to-draft`, {
      method: "POST", headers: { ...auth(importCreateToken), "Content-Type": "application/json" }, body: JSON.stringify({ ...localBody, ...localWorkOrder }),
    });
    expect(localMatch.status).toBe(201);
    expect(importMatch.status).toBe(201);
    expect(localCross.status).toBe(403);
    expect(importCross.status).toBe(403);
  });
});

describe("candidate Work Order approval and correction", () => {
  const WorkOrderEnvelopeSchema = z.object({ status: z.literal("success"), data: z.object({
    id: z.number().int(), version: z.number().int(), status: z.enum(["DRAFT", "APPROVED"]), quantity: z.number(),
    approved_by: z.string().nullable(), approved_at: z.string().nullable(),
  }) });
  let fragranceApproveToken = "";
  let fragranceCorrectionToken = "";
  let localApproveToken = "";
  const draftFields = async (itemId: string) => {
    const current = await prisma.rMWorkOrder.findFirstOrThrow({ where: { item_id: itemId, month: 8, year: 2026 } });
    const workOrder = await prisma.rMWorkOrder.update({
      where: { id: current.id },
      data: { status: "DRAFT", approved_by: null, approved_at: null },
    });
    await submitUnitsOf([workOrder.id]); // BR25: only a DIAJUKAN unit approves
    return { rm: { id: itemId }, workOrder, body: { work_order_id: workOrder.id, expected_version: workOrder.version, month: 8, year: 2026 } };
  };
  const post = (path: string, token: string, body: object, method = "POST") => app.request(path, {
    method, headers: { ...auth(token), "Content-Type": "application/json" }, body: JSON.stringify(body),
  });

  beforeAll(async () => {
    fragranceApproveToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:fragrance:candidate-approve"], is_system: false, email: actor });
    fragranceCorrectionToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:fragrance:candidate-correction"], is_system: false, email: actor });
    localApproveToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:candidate-approve"], is_system: false, email: actor });
  });

  test("approve requires authentication and the category approve key", async () => {
    const { body } = await draftFields(ITEM_ID.fragrance);
    const path = `/api/app/purchase/po/candidates/fragrance/${ITEM_ID.fragrance}/work-order/approve`;
    expect((await app.request(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).status).toBe(401);
    expect((await post(path, fragranceCreateToken, body)).status).toBe(403);
    expect((await post(path, fragranceCorrectionToken, body)).status).toBe(403);
    expect((await post(path, localApproveToken, body)).status).toBe(403);
  });

  test("approve rejects an item outside the bucket before touching the Work Order", async () => {
    const { body, workOrder } = await draftFields(ITEM_ID.local);
    const res = await post(`/api/app/purchase/po/candidates/fragrance/${ITEM_ID.local}/work-order/approve`, fragranceApproveToken, body);
    expect(res.status).toBe(403);
    expect((await res.json()).message).toBe(forbiddenMessage);
    expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: workOrder.id } })).status).toBe("DRAFT");
  });

  test("approve moves a DRAFT Work Order to APPROVED, records history, locks the rate, and lists it as approved", async () => {
    const { body, rm } = await draftFields(ITEM_ID.fragrance);
    const snapshot = await prisma.exchangeRateHistory.create({ data: { usd_sell: 16000, cny_sell: 2200, eur_sell: 17500, jpy_sell: 108, fetched_at: new Date("2090-07-01T01:00:00Z") } });
    try {
      const res = await post(`/api/app/purchase/po/candidates/fragrance/${ITEM_ID.fragrance}/work-order/approve`, fragranceApproveToken, body);
      expect(res.status).toBe(200);
      const approved = WorkOrderEnvelopeSchema.parse(await res.json()).data;
      expect(approved).toMatchObject({ id: body.work_order_id, status: "APPROVED", version: body.expected_version + 1, approved_by: actor });
      expect(await prisma.rMWorkOrderChange.count({ where: { item_id: rm.id, type: "APPROVED", work_order_id: body.work_order_id } })).toBe(1);

      const stale = await post(`/api/app/purchase/po/candidates/fragrance/${ITEM_ID.fragrance}/work-order/approve`, fragranceApproveToken, body);
      expect(stale.status).toBe(409);

      const list = await app.request("/api/app/purchase/po/candidates/fragrance?month=8&year=2026", { headers: auth(fragranceToken) });
      const rows = BucketEnvelopeSchema.parse(await list.json()).data;
      expect(rows.find((row) => row.item?.id === ITEM_ID.fragrance)).toMatchObject({
        work_order_status: "APPROVED", work_order_version: approved.version, correction: null,
        locked_rate: { rates: { USD: 16000, CNY: 2200, EUR: 17500, JPY: 108 } },
      });
    } finally {
      await prisma.rMWorkOrder.updateMany({ where: { item_id: rm.id }, data: { exchange_rate_history_id: null } });
      await prisma.exchangeRateHistory.delete({ where: { id: snapshot.id } });
    }
  });

  test("approve returns 404 for a Work Order that does not exist in the period", async () => {
    const { body } = await draftFields(ITEM_ID.fragrance);
    const res = await post(`/api/app/purchase/po/candidates/fragrance/${ITEM_ID.fragrance}/work-order/approve`, fragranceApproveToken, { ...body, month: 9 });
    expect(res.status).toBe(404);
  });

  test("correction is category-gated, keeps the Work Order untouched, and surfaces in the bucket list", async () => {
    const { rm, workOrder } = await draftFields(ITEM_ID.fragrance);
    const path = `/api/app/purchase/po/candidates/fragrance/${ITEM_ID.fragrance}/correction`;
    const payload = { month: 8, year: 2026, quantity: 140, reason: "Checked", expected_version: 0 };
    expect((await post(path, fragranceApproveToken, payload, "PUT")).status).toBe(403);
    expect((await post(`/api/app/purchase/po/candidates/fragrance/${ITEM_ID.local}/correction`, fragranceCorrectionToken, payload, "PUT")).status).toBe(403);

    const res = await post(path, fragranceCorrectionToken, payload, "PUT");
    expect(res.status).toBe(200);
    expect((await res.json()).data).toMatchObject({ quantity: 140, reason: "Checked", version: 1, updated_by: actor });
    expect((await post(path, fragranceCorrectionToken, payload, "PUT")).status).toBe(409);

    const current = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: workOrder.id } });
    expect(current).toMatchObject({ status: "DRAFT", version: workOrder.version });
    expect(current.quantity.toNumber()).toBe(workOrder.quantity.toNumber());
    expect(await prisma.rMWorkOrderChange.count({ where: { item_id: rm.id, type: "CORRECTION_UPDATED" } })).toBe(1);

    const list = await app.request("/api/app/purchase/po/candidates/fragrance?month=8&year=2026", { headers: auth(fragranceToken) });
    const row = BucketEnvelopeSchema.parse(await list.json()).data.find((item) => item.item?.id === ITEM_ID.fragrance);
    expect(row?.correction).toMatchObject({ quantity: 140, reason: "Checked", version: 1, updated_by: actor });
  });

  test("delete correction is category-gated, versioned, removes the row, and records CORRECTION_CLEARED", async () => {
    const { rm, workOrder } = await draftFields(ITEM_ID.fragrance);
    const path = `/api/app/purchase/po/candidates/fragrance/${ITEM_ID.fragrance}/correction`;
    const payload = { month: 8, year: 2026, expected_version: 1 };
    expect((await app.request(path, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })).status).toBe(401);
    expect((await post(path, fragranceApproveToken, payload, "DELETE")).status).toBe(403);
    expect((await post(`/api/app/purchase/po/candidates/fragrance/${ITEM_ID.local}/correction`, fragranceCorrectionToken, payload, "DELETE")).status).toBe(403);
    expect((await post(path, fragranceCorrectionToken, payload, "DELETE")).status).toBe(404);

    expect((await post(path, fragranceCorrectionToken, { month: 8, year: 2026, quantity: 140, reason: "Checked", expected_version: 0 }, "PUT")).status).toBe(200);
    expect((await post(path, fragranceCorrectionToken, { ...payload, expected_version: 2 }, "DELETE")).status).toBe(409);
    expect(await prisma.rMRecommendationCorrection.count({ where: { item_id: rm.id, month: 8, year: 2026 } })).toBe(1);

    const res = await post(path, fragranceCorrectionToken, payload, "DELETE");
    expect(res.status).toBe(200);
    expect((await res.json()).data).toMatchObject({ message: expect.any(String) });
    expect(await prisma.rMRecommendationCorrection.count({ where: { item_id: rm.id, month: 8, year: 2026 } })).toBe(0);
    const cleared = await prisma.rMWorkOrderChange.findFirst({ where: { item_id: rm.id, type: "CORRECTION_CLEARED" }, orderBy: { created_at: "desc" } });
    expect(cleared).toMatchObject({ created_by: actor, before: { quantity: 140, reason: "Checked", version: 1 }, after: { deleted: true } });

    const current = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: workOrder.id } });
    expect(current).toMatchObject({ status: "DRAFT", version: workOrder.version });
    const list = await app.request("/api/app/purchase/po/candidates/fragrance?month=8&year=2026", { headers: auth(fragranceToken) });
    expect(BucketEnvelopeSchema.parse(await list.json()).data.find((item) => item.item?.id === ITEM_ID.fragrance)?.correction).toBeNull();

    // A stale tab that still holds version 1 cannot act on the gap left by the delete.
    expect((await post(path, fragranceCorrectionToken, payload, "DELETE")).status).toBe(404);
    expect((await post(path, fragranceCorrectionToken, { month: 8, year: 2026, quantity: 70, reason: null, expected_version: 1 }, "PUT")).status).toBe(409);

    // A fresh proposal continues the version sequence so the stale tab stays rejected after recreation.
    const recreated = await post(path, fragranceCorrectionToken, { month: 8, year: 2026, quantity: 90, reason: null, expected_version: 0 }, "PUT");
    expect(recreated.status).toBe(200);
    expect((await recreated.json()).data).toMatchObject({ quantity: 90, version: 2 });
    expect((await post(path, fragranceCorrectionToken, payload, "DELETE")).status).toBe(409);
    expect((await post(path, fragranceCorrectionToken, { month: 8, year: 2026, quantity: 70, reason: null, expected_version: 1 }, "PUT")).status).toBe(409);
    expect(await prisma.rMRecommendationCorrection.count({ where: { item_id: rm.id, month: 8, year: 2026 } })).toBe(1);
    expect((await post(path, fragranceCorrectionToken, { ...payload, expected_version: 2 }, "DELETE")).status).toBe(200);
    expect(await prisma.rMRecommendationCorrection.count({ where: { item_id: rm.id, month: 8, year: 2026 } })).toBe(0);
  });

  const lockWaiters = async (): Promise<number> => {
    const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
      SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    return row?.waiting ?? 0;
  };
  const waitUntil = async (done: () => Promise<boolean>): Promise<void> => {
    for (let attempt = 0; attempt < 250; attempt += 1) {
      if (await done()) return;
      await Bun.sleep(20);
    }
    throw new Error("race setup timed out");
  };
  /**
   * Holds the item row lock that every Work Order writer takes, runs `inside` under it, starts `call`,
   * waits until Postgres shows a lock waiter, then commits. The lock is always released and the call
   * always settles before the test continues, also when the setup fails, so no lock or row leaks.
   */
  const raceBehindItemLock = async <T>(itemId: string, inside: (tx: Prisma.TransactionClient) => Promise<void>, call: () => Promise<T>): Promise<T> => {
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    let failed!: (error: unknown) => void;
    const lockTaken = new Promise<void>((resolve, reject) => { taken = resolve; failed = reject; });
    const holder = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM items WHERE id = ${itemId} FOR UPDATE`;
      await inside(tx);
      taken();
      await released;
    }, { timeout: 20_000 });
    holder.catch((error) => failed(error));
    let started: Promise<T> | undefined;
    try {
      await lockTaken;
      const baseline = await lockWaiters();
      started = call();
      started.catch(() => undefined);
      await waitUntil(async () => (await lockWaiters()) > baseline);
    } finally {
      release();
      await holder.catch(() => undefined);
      if (started) await started.catch(() => undefined);
    }
    await holder;
    return started;
  };

  test("race: a correction waits for a Work Order approved under the item lock, then is rejected without history", async () => {
    const { rm, workOrder } = await draftFields(ITEM_ID.fragrance);
    const path = `/api/app/purchase/po/candidates/fragrance/${ITEM_ID.fragrance}/correction`;
    const historyBefore = await prisma.rMWorkOrderChange.count({ where: { item_id: rm.id, month: 8, year: 2026 } });
    const correction = await raceBehindItemLock(rm.id, async (tx) => {
      await tx.rMWorkOrder.update({
        where: { id: workOrder.id },
        data: { status: "APPROVED", approved_by: actor, approved_at: new Date(), version: { increment: 1 } },
      });
    }, async () => post(path, fragranceCorrectionToken, { month: 8, year: 2026, quantity: 140, reason: null, expected_version: 0 }, "PUT"));
    expect(correction.status).toBe(400);
    expect(await prisma.rMRecommendationCorrection.count({ where: { item_id: rm.id, month: 8, year: 2026 } })).toBe(0);
    expect(await prisma.rMWorkOrderChange.count({ where: { item_id: rm.id, month: 8, year: 2026 } })).toBe(historyBefore);
  });

  test("race: a correction in a unit of the new flow waits while a Work Order is created, then answers 409 RECOMMENDATION_FLOW_UNIT, with or without that Work Order (BR21)", async () => {
    const { rm } = await draftFields(ITEM_ID.fragrance);
    const path = `/api/app/purchase/po/candidates/fragrance/${ITEM_ID.fragrance}/correction`;
    const cleanMonth9 = async () => {
      await prisma.rMRecommendationCorrection.deleteMany({ where: { item_id: rm.id, month: 9, year: 2026 } });
      await prisma.rMWorkOrderChange.deleteMany({ where: { item_id: rm.id, month: 9, year: 2026 } });
      await prisma.rMWorkOrder.deleteMany({ where: { item_id: rm.id, month: 9, year: 2026 } });
    };
    await cleanMonth9();
    try {
      const correction = await raceBehindItemLock(rm.id, async (tx) => {
        await tx.rMWorkOrder.create({ data: { item_id: rm.id, item_type: "RM", month: 9, year: 2026, quantity: new Prisma.Decimal(50), created_by: actor } });
      }, async () => post(path, fragranceCorrectionToken, { month: 9, year: 2026, quantity: 70, reason: null, expected_version: 0 }, "PUT"));
      // T47: the unit of 9/2026 has no legacy row, so it is a unit of the new flow: 409 RECOMMENDATION_FLOW_UNIT (BR21), not the old 422.
      expect(correction.status).toBe(409);
      expect(((await correction.json()) as { code: string }).code).toBe("RECOMMENDATION_FLOW_UNIT");
      expect(await prisma.rMRecommendationCorrection.count({ where: { item_id: rm.id, month: 9, year: 2026 } })).toBe(0);
      expect((await prisma.rMWorkOrder.findFirstOrThrow({ where: { item_id: rm.id, month: 9, year: 2026 } })).status).toBe("DRAFT");
    } finally {
      await cleanMonth9();
    }
  });

  // L1-R1-F8 (T07): the unit is a legacy unit at DIAJUKAN, so the decision depends on the stage that the request reads after the item
  // lock. The Work Order of the unit changes under that lock (its quantity, so the fingerprint of the MAKER row no longer matches).
  // Before the commit the stage is DIAJUKAN and the call works (the control); after it the stage is DRAFT and the call is 422.
  test("race: a correction in a DIAJUKAN legacy unit waits while its Work Order changes under the item lock, then is refused as DRAFT (BR29); without the change it works", async () => {
    const { rm } = await draftFields(ITEM_ID.fragrance);
    const path = `/api/app/purchase/po/candidates/fragrance/${ITEM_ID.fragrance}/correction`;
    const cleanMonth9 = async () => {
      await prisma.rMRecommendationCorrection.deleteMany({ where: { item_id: rm.id, month: 9, year: 2026 } });
      await prisma.rMWorkOrderChange.deleteMany({ where: { item_id: rm.id, month: 9, year: 2026 } });
      await prisma.rMWorkOrder.deleteMany({ where: { item_id: rm.id, month: 9, year: 2026 } });
    };
    await cleanMonth9();
    try {
      const workOrder = await prisma.rMWorkOrder.create({ data: { item_id: rm.id, item_type: "RM", month: 9, year: 2026, quantity: new Prisma.Decimal(50), created_by: actor } });
      await submitUnitsOf([workOrder.id]); // a legacy unit, MAKER row signed against the content now (DIAJUKAN)

      // Control: with no change in between, the correction of a DIAJUKAN legacy unit is saved and deleted.
      expect((await post(path, fragranceCorrectionToken, { month: 9, year: 2026, quantity: 70, reason: null, expected_version: 0 }, "PUT")).status).toBe(200);
      expect((await post(path, fragranceCorrectionToken, { month: 9, year: 2026, expected_version: 1 }, "DELETE")).status).toBe(200);

      const correction = await raceBehindItemLock(rm.id, async (tx) => {
        await tx.rMWorkOrder.update({ where: { id: workOrder.id }, data: { quantity: new Prisma.Decimal(60), version: { increment: 1 } } });
      }, async () => post(path, fragranceCorrectionToken, { month: 9, year: 2026, quantity: 80, reason: null, expected_version: 0 }, "PUT"));

      expect(correction.status).toBe(422);
      expect(((await correction.json()) as { code: string }).code).toBe("RECOMMENDATION_NOT_SUBMITTED");
      expect(await prisma.rMRecommendationCorrection.count({ where: { item_id: rm.id, month: 9, year: 2026 } })).toBe(0);
    } finally {
      await cleanMonth9();
    }
  });

  test("correction save and delete work with a DRAFT Work Order in a DIAJUKAN unit, stop once it is APPROVED, and a DRAFT unit refuses them (BR29)", async () => {
    const { body, rm } = await draftFields(ITEM_ID.fragrance);
    const path = `/api/app/purchase/po/candidates/fragrance/${ITEM_ID.fragrance}/correction`;
    // Period 9/2026 has no legacy row: the unit is a unit of the new flow, so the old correction is refused with 409 (T47, BR21).
    expect((await post(path, fragranceCorrectionToken, { month: 9, year: 2026, quantity: 140, reason: null, expected_version: 0 }, "PUT")).status).toBe(409);
    expect((await post(path, fragranceCorrectionToken, { month: 9, year: 2026, expected_version: 1 }, "DELETE")).status).toBe(409);
    expect((await post(path, fragranceCorrectionToken, { month: 8, year: 2026, quantity: 140, reason: null, expected_version: 0 }, "PUT")).status).toBe(200);

    expect((await post(`/api/app/purchase/po/candidates/fragrance/${ITEM_ID.fragrance}/work-order/approve`, fragranceApproveToken, body)).status).toBe(200);
    expect((await post(path, fragranceCorrectionToken, { month: 8, year: 2026, quantity: 150, reason: null, expected_version: 1 }, "PUT")).status).toBe(400);
    expect((await post(path, fragranceCorrectionToken, { month: 8, year: 2026, expected_version: 1 }, "DELETE")).status).toBe(400);
    expect(await prisma.rMRecommendationCorrection.findUniqueOrThrow({ where: { item_id_month_year: { item_id: rm.id, month: 8, year: 2026 } } })).toMatchObject({ version: 1 });
    expect(await prisma.rMWorkOrderChange.count({ where: { item_id: rm.id, month: 8, year: 2026, type: { in: ["CORRECTION_UPDATED", "CORRECTION_CLEARED"] } } })).toBe(1);
  });
});
