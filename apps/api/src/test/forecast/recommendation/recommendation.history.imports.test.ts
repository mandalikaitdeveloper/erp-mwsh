import { afterAll, afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import type { Job } from "bullmq";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import { ImportCacheService } from "../../../lib/utils/import.cache.js";
import { ResponseRecommendationHistoryListSchema, ResponseRecommendationUnitSchema } from "@erp/shared/forecast/recommendation/recommendation.schema";
import type { ResponseRecommendationHistoryListDTO, ResponseRecommendationUnitDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { bulkUpsertItemBatch } from "../../../modules/application/item/import/bulk/bulk.upsert.js";
import type { ItemImportRecord } from "../../../modules/application/item/import/import.schema.js";
import type { SupplierImportJobPayload, SupplierImportPreviewRow } from "../../../modules/application/suppliers/import/import.schema.js";
import { processSupplierImportJob } from "../../../modules/application/suppliers/import/queue/supplier-import.worker.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { setRecommendationStage } from "../../fixtures/recommendation-units.js";
import { SUPPLIER_PREFIX } from "../../purchase/po/candidates/prodev-source.fixture.js";
import { OTHER_MONTH, PERIOD, createItemRm, createWorkOrder } from "../sign-off/sign-off.fixtures.js";
import { cleanupRecommendationFlow } from "../sign-off/recommendation-flow.fixtures.js";
import { BASE, KEY, dataOf, get, tokenWith, unitUrl } from "./recommendation.fixtures.js";

// T28 (be-core), AC48 after a real supplier import and a real item import of T26 (PM4, P2-R10-F2): a WO moves between two
// planning groups through the import, and the history reads of both units show the move rows and, in the CONFIRMED_EMPTY
// case, the end of the confirmation. The imports write the rows; the reads under test are the history and the unit read.
// The units sit in PERIOD (2037) and OTHER_MONTH, the periods of the two import test files of T26.
const ACTOR = "history.imports.t28@wosg.test";

type Group = "FFO" | "FP_LOCAL" | "FP_IMPORT";
const unitOf = (group: Group, period: { month: number; year: number } = PERIOD): SignOffUnit => ({ scope: "RM_GROUP", group, ...period });

async function cleanup() {
  const mine = { supplier: { slug: { startsWith: SUPPLIER_PREFIX } } };
  await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: mine } } });
  await prisma.purchaseOrderItem.deleteMany({ where: { po: mine } });
  await prisma.purchaseOrder.deleteMany({ where: mine });
  await prisma.recommendationUnitEvent.deleteMany({ where: { year: PERIOD.year } });
  await cleanupRecommendationFlow();
}
// "fragrance-oil" is the category slug that makes the fallback group of an RM item without a supplier FFO.
let fragranceOilExisted = true;
beforeEach(async () => {
  await cleanup();
  fragranceOilExisted = (await prisma.itemCategory.findUnique({ where: { slug: "fragrance-oil" } })) !== null;
});
afterEach(() => { mock.restore(); });
afterAll(async () => {
  await cleanup();
  if (!fragranceOilExisted) await prisma.itemCategory.deleteMany({ where: { slug: "fragrance-oil" } });
});

useApprovalRelease();

let counter = 0;
const nextKey = () => { counter += 1; return `${counter}`; };

const readHistory = async (unit: SignOffUnit): Promise<ResponseRecommendationHistoryListDTO> => {
  const key = unit.scope === "RM_GROUP" ? unit.group : "DISCONTINUE";
  const url = `${BASE}/unit/history?${new URLSearchParams({ kind: unit.scope, key, month: String(unit.month), year: String(unit.year), take: "100" }).toString()}`;
  const res = await get(url, await tokenWith([KEY.read]));
  expect(res.status).toBe(200);
  return ResponseRecommendationHistoryListSchema.parse(await dataOf(res));
};
const readUnit = async (unit: SignOffUnit): Promise<ResponseRecommendationUnitDTO> => {
  const res = await get(unitUrl(unit), await tokenWith([KEY.read]));
  expect(res.status).toBe(200);
  return ResponseRecommendationUnitSchema.parse(await dataOf(res));
};
const eventsOf = (data: ResponseRecommendationHistoryListDTO): string[] => data.items.map((row) => row.event);

describe("AC48 after a real item import (PM4, P2-R10-F2)", () => {
  async function seedItem(quantity = 10, period = PERIOD) {
    const rm = await createItemRm(`HI${nextKey()}`, "NONE");
    const wo = await createWorkOrder(rm.id, quantity, { period });
    return { rm, wo };
  }
  async function recordOf(itemId: string, extra: Partial<ItemImportRecord> = {}): Promise<ItemImportRecord> {
    const row = await prisma.item.findUniqueOrThrow({ where: { id: itemId }, include: { category: true, unit: true } });
    return { sku: row.sku, name: row.name, category: row.category.name, unit: row.unit.name, status: "ACTIVE", size: null, gender: null, min_stock: 5, is_others: false, ...extra };
  }
  const toFragranceOil = (itemId: string) => recordOf(itemId, { category: "Fragrance Oil" });
  const importBatch = (records: ItemImportRecord[]) => prisma.$transaction(
    (tx) => bulkUpsertItemBatch(tx, "RM", records.map((record, index) => ({ row: index + 2, record })), ACTOR, "update", { general: true, fragrance: true }),
    { timeout: 60_000, maxWait: 10_000 },
  );

  test("AC48 Given an import row that moves a WO from FP_IMPORT to FFO, then the history of FP_IMPORT shows WO_MOVED_OUT and the history of FFO shows WO_MOVED_IN, each with the WO and its item", async () => {
    const { rm, wo } = await seedItem();
    await importBatch([await toFragranceOil(rm.id)]);

    const origin = await readHistory(unitOf("FP_IMPORT"));
    const destination = await readHistory(unitOf("FFO"));

    expect(origin.items.filter((row) => row.event === "WO_MOVED_OUT")).toHaveLength(1);
    expect(origin.items.find((row) => row.event === "WO_MOVED_OUT")).toMatchObject({ work_order_id: wo.id, item: { item_id: rm.id, sku: rm.sku }, actor_email: ACTOR });
    expect(eventsOf(origin)).not.toContain("WO_MOVED_IN");
    expect(destination.items.find((row) => row.event === "WO_MOVED_IN")).toMatchObject({ work_order_id: wo.id, item: { item_id: rm.id }, actor_email: ACTOR });
    expect(eventsOf(destination)).not.toContain("WO_MOVED_OUT");
  });

  test("AC48 Given two CONFIRMED_EMPTY destinations, then the one that received a WO above 0 shows EMPTY_ENDED and reads DRAFT, and the one that received only a WO of 0 shows no EMPTY_ENDED and stays CONFIRMED_EMPTY", async () => {
    const above = await seedItem(10, PERIOD);
    const zero = await seedItem(0, OTHER_MONTH);
    await setRecommendationStage(unitOf("FFO"), "CONFIRMED_EMPTY");
    await setRecommendationStage(unitOf("FFO", OTHER_MONTH), "CONFIRMED_EMPTY");

    await importBatch([await toFragranceOil(above.rm.id), await toFragranceOil(zero.rm.id)]);

    const ended = await readHistory(unitOf("FFO"));
    const kept = await readHistory(unitOf("FFO", OTHER_MONTH));
    expect(eventsOf(ended)).toEqual(expect.arrayContaining(["WO_MOVED_IN", "EMPTY_ENDED", "EMPTY_CONFIRMED"]));
    expect(ended.items.find((row) => row.event === "EMPTY_ENDED")).toMatchObject({ actor_email: ACTOR });
    expect((await readUnit(unitOf("FFO"))).stage).toBe("DRAFT");
    expect(eventsOf(kept)).not.toContain("EMPTY_ENDED");
    expect(eventsOf(kept)).toContain("WO_MOVED_IN");
    expect((await readUnit(unitOf("FFO", OTHER_MONTH))).stage).toBe("CONFIRMED_EMPTY");
  });
});

describe("AC48 after a real supplier import (PM4, P2-R10-F2)", () => {
  function importJob(): Job<SupplierImportJobPayload> {
    return { data: { import_id: randomUUID(), mode: "update", actorEmail: ACTOR }, updateProgress: async () => {} } as unknown as Job<SupplierImportJobPayload>; // reason: BullMQ Job partial
  }
  function mockImportCache(rows: SupplierImportPreviewRow[]): void {
    spyOn(ImportCacheService, "get").mockResolvedValueOnce({ rows, total: rows.length, valid: rows.length, invalid: 0 });
    spyOn(ImportCacheService, "extendTTL").mockResolvedValueOnce(undefined);
    spyOn(ImportCacheService, "remove").mockResolvedValueOnce(undefined);
    spyOn(redisClient, "del").mockResolvedValueOnce(1);
  }
  const runImport = (supplier: { slug: string; code: string; name: string }, source: "LOCAL" | "IMPORT") => {
    mockImportCache([{ slug: supplier.slug, code: supplier.code, name: supplier.name, country: null, phone: null, currency: "IDR", source, addresses: null, errors: [], warnings: [] }]);
    return processSupplierImportJob(importJob());
  };
  /** An RM item whose preferred supplier is LOCAL (group FP_LOCAL), with a WO in the period. */
  async function seedSupplierItem(quantity = 10, period = PERIOD) {
    const rm = await createItemRm(`HS${nextKey()}`, "FP_LOCAL");
    const wo = await createWorkOrder(rm.id, quantity, { period });
    const supplier = await prisma.itemSupplier
      .findFirstOrThrow({ where: { item_id: rm.id, is_preferred: true }, select: { supplier: { select: { id: true, slug: true, code: true, name: true } } } })
      .then((row) => row.supplier);
    return { rm, wo, supplier };
  }

  test("AC48 Given a source change LOCAL to IMPORT that moves a WO from FP_LOCAL to FP_IMPORT, then the history of FP_LOCAL shows WO_MOVED_OUT and the history of FP_IMPORT shows WO_MOVED_IN", async () => {
    const { rm, wo, supplier } = await seedSupplierItem();

    await runImport(supplier, "IMPORT");

    const origin = await readHistory(unitOf("FP_LOCAL"));
    const destination = await readHistory(unitOf("FP_IMPORT"));
    // The supplier import writes the actor of the worker job, not the account of the person: the test reads the event, not the name.
    expect(origin.items.find((row) => row.event === "WO_MOVED_OUT")).toMatchObject({ work_order_id: wo.id, item: { item_id: rm.id, sku: rm.sku } });
    expect(eventsOf(origin)).not.toContain("WO_MOVED_IN");
    expect(destination.items.find((row) => row.event === "WO_MOVED_IN")).toMatchObject({ work_order_id: wo.id, item: { item_id: rm.id } });
    expect(eventsOf(destination)).not.toContain("WO_MOVED_OUT");
  });

  test("AC48 Given two CONFIRMED_EMPTY destinations, then the one that received a WO above 0 shows EMPTY_ENDED and reads DRAFT, and the one that received only a WO of 0 shows no EMPTY_ENDED and stays CONFIRMED_EMPTY", async () => {
    const above = await seedSupplierItem(10, PERIOD);
    const zeroItem = await createItemRm(`HS${nextKey()}`, "NONE");
    await prisma.itemSupplier.create({ data: { item_id: zeroItem.id, supplier_id: above.supplier.id, unit_price: 1, currency: "IDR", is_preferred: true } });
    await createWorkOrder(zeroItem.id, 0, { period: OTHER_MONTH });
    await setRecommendationStage(unitOf("FP_IMPORT"), "CONFIRMED_EMPTY");
    await setRecommendationStage(unitOf("FP_IMPORT", OTHER_MONTH), "CONFIRMED_EMPTY");

    await runImport(above.supplier, "IMPORT");

    const ended = await readHistory(unitOf("FP_IMPORT"));
    const kept = await readHistory(unitOf("FP_IMPORT", OTHER_MONTH));
    expect(eventsOf(ended)).toEqual(expect.arrayContaining(["WO_MOVED_IN", "EMPTY_ENDED", "EMPTY_CONFIRMED"]));
    expect((await readUnit(unitOf("FP_IMPORT"))).stage).toBe("DRAFT");
    expect(eventsOf(kept)).not.toContain("EMPTY_ENDED");
    expect(eventsOf(kept)).toContain("WO_MOVED_IN");
    expect((await readUnit(unitOf("FP_IMPORT", OTHER_MONTH))).stage).toBe("CONFIRMED_EMPTY");
  });
});
