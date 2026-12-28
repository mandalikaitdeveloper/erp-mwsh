import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../../config/prisma.js";
import { addToDraft, listCandidates, listSuppliers } from "../../../../modules/application/purchase/po/candidates/candidates.service.js";
import { replaceDraft } from "../../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../../types/index.js";
import { cleanupUnitFixtures } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import { poItemFixture } from "../po-item.fixture.js";

// S4-1 (BR8, BR18): the draft currency is the link currency of (supplier, item) in `item_suppliers`.
const actorEmail = "candidates-currency@test.local";
const systemActor: RequestUser = { id: "item-cand-cur-actor", role: "staff", perms: [], email: actorEmail, is_system: true };
const fixture = poItemFixture("CCUR-");

let supplierSlug = "";
let usdItem = { id: "" };
let idrItem = { id: "" };

const clean = async (): Promise<void> => {
  await prisma.purchaseCandidateDraftRequest.deleteMany({ where: { po: { supplier: { code: { startsWith: "CCUR-S-" } } } } });
  await cleanupUnitFixtures();
  await fixture.cleanup();
};

// T48: the totals read answers 503 before the release (N9).
useApprovalRelease();
beforeEach(async () => {
  await clean();
  // An IDR supplier quotes one item in USD and another in IDR.
  const supplier = await fixture.createSupplier("S");
  supplierSlug = supplier.slug;
  usdItem = await fixture.createItem("CCUR-USD");
  idrItem = await fixture.createItem("CCUR-IDR");
  await fixture.linkSupplier(usdItem.id, supplier.id, 12.5, "USD");
  await fixture.linkSupplier(idrItem.id, supplier.id, 185000, "IDR");
  for (const item of [usdItem, idrItem]) await fixture.createWorkOrder(item.id, 8, 2026, 10);
});
afterEach(clean);

const draftAction = async (itemId: string, currency: "IDR" | "USD") => {
  const workOrder = await prisma.rMWorkOrder.findFirstOrThrow({ where: { item_id: itemId, month: 8, year: 2026 } });
  const base = { supplier_slug: supplierSlug, qty: 1, unit_price: 1, work_order_id: workOrder.id, expected_work_order_version: workOrder.version, month: 8, year: 2026, idempotency_key: randomUUID() };
  return currency === "IDR" ? { ...base, currency } : { ...base, currency, exchange_rate: 16000, exchange_rate_date: new Date() };
};
const drafts = () => prisma.purchaseOrder.findMany({
  where: { supplier: { slug: supplierSlug }, status: "DRAFT" },
  select: { slug: true, currency: true, items: { select: { item_id: true } } },
  orderBy: { currency: "asc" },
});

describe("BR8: Add To PO picks the draft by link currency", () => {
  test("AC10, AB4: an IDR item and a USD item of one supplier go to two drafts, and the IDR draft stays IDR only", async () => {
    await addToDraft("LOCAL", idrItem.id, await draftAction(idrItem.id, "IDR"), systemActor, actorEmail);
    await addToDraft("LOCAL", usdItem.id, await draftAction(usdItem.id, "USD"), systemActor, actorEmail);

    const rows = await drafts();
    expect(rows.map((row) => [row.currency, row.items.map((item) => item.item_id)])).toEqual([["IDR", [idrItem.id]], ["USD", [usdItem.id]]]);
  });

  test("AC10a: the supplier compare shows the USD draft as merge_draft and Add To PO merges into it", async () => {
    const { data: created } = await addToDraft("LOCAL", usdItem.id, await draftAction(usdItem.id, "USD"), systemActor, actorEmail);

    const compare = await listSuppliers("LOCAL", usdItem.id, systemActor);
    const row = compare.suppliers.find((supplier) => supplier.supplier_slug === supplierSlug);
    expect([row?.currency, row?.merge_draft?.slug]).toEqual(["USD", created.slug]);

    const { data: merged } = await addToDraft("LOCAL", usdItem.id, await draftAction(usdItem.id, "USD"), systemActor, actorEmail);
    expect(merged.slug).toBe(created.slug);
    expect((await drafts()).map((draft) => draft.slug)).toEqual([created.slug]);
  });

  test("a request in a currency other than the link currency is refused as stale and writes nothing", async () => {
    await expect(addToDraft("LOCAL", usdItem.id, await draftAction(usdItem.id, "IDR"), systemActor, actorEmail))
      .rejects.toMatchObject({ statusCode: 409 });

    expect(await drafts()).toEqual([]);
  });
});

describe("BR13, ASSUMPTION-3 (T20): the history rows of Add To PO", () => {
  test("a new draft writes DRAFT_CREATED and a merge into it writes DRAFT_UPDATED, both with the actor and no reason", async () => {
    const { data: created } = await addToDraft("LOCAL", usdItem.id, await draftAction(usdItem.id, "USD"), systemActor, actorEmail);
    const rowsAfterCreate = await prisma.purchaseOrderChange.findMany({ where: { po: { slug: created.slug } }, orderBy: { created_at: "asc" } });
    expect(rowsAfterCreate.map((row) => row.type)).toEqual(["DRAFT_CREATED"]);

    // The merge raises the quantity of the line of the same WO.
    await addToDraft("LOCAL", usdItem.id, await draftAction(usdItem.id, "USD"), systemActor, actorEmail);

    const rows = await prisma.purchaseOrderChange.findMany({ where: { po: { slug: created.slug } }, orderBy: { created_at: "asc" } });
    expect(rows.map((row) => row.type)).toEqual(["DRAFT_CREATED", "DRAFT_UPDATED"]);
    for (const row of rows) expect(row).toMatchObject({ created_by: actorEmail, reason: null, po_item_id: null });
  });
});

describe("BR19 (T20): a manual line keeps its Priority through the Add To PO merge", () => {
  test("a PRIORITY manual line stays PRIORITY after a merge", async () => {
    const { data: created } = await addToDraft("LOCAL", usdItem.id, await draftAction(usdItem.id, "USD"), systemActor, actorEmail);
    const draft = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: created.slug }, include: { items: { include: { allocations: true } } } });
    const own = draft.items[0]!;
    await replaceDraft(created.slug, {
      supplier_slug: supplierSlug, currency: "USD", exchange_rate: 16000, exchange_rate_date: new Date(), expected_version: draft.version,
      items: [
        { item_id: own.item_id as string, unit_id: own.unit_id as number, ordered_qty: 1, manual_qty: 0, unit_price: 1, allocations: own.allocations.map((a) => ({ work_order_id: a.work_order_id, allocated_qty: 1 })) },
        { item_id: idrItem.id, unit_id: (await prisma.item.findUniqueOrThrow({ where: { id: idrItem.id }, select: { unit_id: true } })).unit_id, ordered_qty: 3, manual_qty: 3, manual_reason: "Stok", unit_price: 1, priority: "PRIORITY" },
      ],
    } as never, systemActor, undefined, actorEmail);

    await addToDraft("LOCAL", usdItem.id, await draftAction(usdItem.id, "USD"), systemActor, actorEmail);

    const manual = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po: { slug: created.slug }, item_id: idrItem.id } });
    expect(manual.manual_priority).toBe("PRIORITY");
  });
});

describe("AC11: the candidate bucket uses the link currency", () => {
  test("a USD link of an IDR supplier shows USD in the LOCAL bucket", async () => {
    const rows = await listCandidates("LOCAL", { month: 8, year: 2026 }, systemActor);

    const byItem = Object.fromEntries(rows.map((row) => [row.item?.id, row.currency]));
    expect(byItem).toEqual({ [usdItem.id]: "USD", [idrItem.id]: "IDR" });
  });
});
