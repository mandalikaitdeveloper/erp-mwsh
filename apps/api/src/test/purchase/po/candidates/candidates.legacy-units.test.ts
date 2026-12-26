import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { listApprovers } from "../../../../modules/application/purchase/po/candidates/candidates.approvers.service.js";
import { listCandidates } from "../../../../modules/application/purchase/po/candidates/candidates.service.js";
import type { RequestUser } from "../../../../types/index.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import { cleanupLegacyUnits, markLegacyUnits } from "../../../fixtures/recommendation-units.js";
import {
  cleanupSignOff, createExcludedItem, createItemRm, createWorkOrder, markLegacyUnitsOf, setPreferred, submitUnitsOf,
} from "../../../forecast/sign-off/sign-off.fixtures.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { traceStatements } from "../../../fixtures/statements.js";
import { bulkWorkOrders, countUnitReads, vacuumBulkTables } from "./candidates.bulk.fixture.js";
import { createPoLine } from "./prodev-source.fixture.js";

// T51 r3 (BR27, AC27e, AC28d, D09): the unit entries of the approvers read, the 403 of the list, and the cost of the scan come from
// the units, not from the rows that one page shows. The periods of this file are in 2042.
const EMAIL = "wosg.legunits@wosg.test";
const actor = (category: "local" | "fragrance"): RequestUser => ({
  id: TEST_STAFF_ID, role: "staff", perms: [`purchase:po:${category}:candidate-approve`, `purchase:po:${category}:read`], email: EMAIL, is_system: false,
});

async function cleanup() {
  await cleanupLegacyUnits();
  await cleanupSignOff();
}
beforeEach(cleanup);
afterAll(cleanup);

describe("R3-F1: the approvers read keeps every unfinished legacy unit of the category, not only the units of the first page", () => {
  useApprovalRelease();
  const PERIOD = { month: 1, year: 2042 };

  test("Given 500 rows of unit A before one open WO of unit B, then the unit entry of B is present", async () => {
    // Unit A: Discontinue, 500 WOs, DIAJUKAN (visible). Unit B: the FP Local General unit, a legacy unit with one open DRAFT WO that sorts last.
    const ids = await bulkWorkOrders({ count: 500, prefix: "LUA", period: PERIOD, source: "DISCONTINUE", email: EMAIL });
    await submitUnitsOf([ids[0]!]);
    const itemB = await createItemRm("LUB", "FP_LOCAL");
    await prisma.item.update({ where: { id: itemB.id }, data: { name: "ZZZ unit B item" } });
    const woB = await createWorkOrder(itemB.id, 10, { period: PERIOD });
    await markLegacyUnitsOf([woB.id]);

    const approvers = await listApprovers("LOCAL", PERIOD, actor("local"));
    const rows = await listCandidates("LOCAL", PERIOD, actor("local"));

    expect(approvers.units.map((unit) => unit.key).sort()).toEqual(["DISCONTINUE", "FP_LOCAL"]);
    expect(approvers.units.find((unit) => unit.key === "FP_LOCAL")).toMatchObject({ kind: "RM_GROUP", stage: "DRAFT", wo_count: 1 });
    expect(rows).toHaveLength(500); // the cap of the shown rows stays
    await cleanup();
    await vacuumBulkTables();
  }, 180_000);
});

describe("R3-F2: the closed state of a unit is the state of its content, not of the candidate filter", () => {
  useApprovalRelease();
  const PERIOD = { month: 2, year: 2042 };

  test("Given a legacy FFO unit whose only counted WO is fully allocated and a historical FO-ALK WO with quantity left, then a token with only the candidate key gets 403", async () => {
    const regular = await createItemRm("LUF1", "FFO");
    const regularWo = await createWorkOrder(regular.id, 10, { period: PERIOD });
    const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: regular.id, is_preferred: true } });
    await createPoLine({ key: "luf1", supplierId: link.supplier_id, currency: "IDR", itemId: regular.id, allocations: [{ workOrderId: regularWo.id, qty: 10 }] });
    // The excluded SKU (BR17) is not in the content of the unit, so its open quantity never reopens the unit. It has a fragrance supplier.
    const excluded = await createExcludedItem();
    await setPreferred(excluded.id, "FFO");
    await createWorkOrder(excluded.id, 5, { period: PERIOD });
    await markLegacyUnitsOf([regularWo.id]);

    await expect(listCandidates("FRAGRANCE", PERIOD, actor("fragrance"))).rejects.toMatchObject({ statusCode: 403 });
    const approvers = await listApprovers("FRAGRANCE", PERIOD, actor("fragrance"));
    expect(approvers.units).toEqual([]);
  });
});

describe("R4-F1: the units of the category come from the unit identity and content, not from the candidate row filter", () => {
  useApprovalRelease();
  const PERIOD = { month: 4, year: 2042 };

  test("Given a legacy FFO unit with a WO fully allocated and a WO of 5 kg of an item with no preferred supplier (FFO by its category), then the unit stays open: 200 for a token with only the candidate key, and its box shows", async () => {
    const regular = await createItemRm("LUG1", "FFO");
    const regularWo = await createWorkOrder(regular.id, 10, { period: PERIOD });
    const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: regular.id, is_preferred: true } });
    await createPoLine({ key: "lug1", supplierId: link.supplier_id, currency: "IDR", itemId: regular.id, allocations: [{ workOrderId: regularWo.id, qty: 10 }] });
    // No preferred supplier: the category "fragrance-oil" puts the item in FFO (`resolveFallbackPlanningGroup`), so the sign-off content counts its 5 kg.
    const loose = await createItemRm("LUG2", "NONE");
    const category = await prisma.itemCategory.upsert({ where: { slug: "fragrance-oil" }, create: { slug: "fragrance-oil", name: "Fragrance Oil" }, update: {} });
    await prisma.item.update({ where: { id: loose.id }, data: { category_id: category.id } });
    await createWorkOrder(loose.id, 5, { period: PERIOD });
    await markLegacyUnitsOf([regularWo.id]);

    const rows = await listCandidates("FRAGRANCE", PERIOD, actor("fragrance"));
    const approvers = await listApprovers("FRAGRANCE", PERIOD, actor("fragrance"));

    expect(rows).toEqual([]); // the loose WO has no supplier of the category, so it gives no row
    expect(approvers.units.map((unit) => unit.key)).toEqual(["FFO"]);
    expect(approvers.units[0]).toMatchObject({ kind: "RM_GROUP", stage: "DRAFT", wo_count: 2 });
  });
});

describe("R5-F1: a unit that spans categories belongs to every category that has a WO in it, open or not", () => {
  useApprovalRelease();
  const PERIOD = { month: 5, year: 2042 };

  test("Given a legacy Discontinue unit with a fully allocated Local WO and an open Import WO, then the Local read keeps the unit: its box shows and a token with only the candidate key gets 200", async () => {
    const local = await createItemRm("LUH1", "FP_LOCAL");
    const imported = await createItemRm("LUH2", "FP_IMPORT");
    const localWo = await createWorkOrder(local.id, 10, { period: PERIOD, source: "DISCONTINUE" });
    await createWorkOrder(imported.id, 5, { period: PERIOD, source: "DISCONTINUE" });
    const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: local.id, is_preferred: true } });
    await createPoLine({ key: "luh1", supplierId: link.supplier_id, currency: "IDR", itemId: local.id, allocations: [{ workOrderId: localWo.id, qty: 10 }] });
    await markLegacyUnitsOf([localWo.id]);

    const rows = await listCandidates("LOCAL", PERIOD, actor("local"));
    const approvers = await listApprovers("LOCAL", PERIOD, actor("local"));
    const importApprovers = await listApprovers("IMPORT", PERIOD, { ...actor("local"), perms: ["purchase:po:import:read", "purchase:po:import:candidate-approve"] });

    expect(rows).toEqual([]); // the Local WO has nothing left, so it gives no row
    expect(approvers.units.map((unit) => unit.key)).toEqual(["DISCONTINUE"]);
    expect(importApprovers.units.map((unit) => unit.key)).toEqual(["DISCONTINUE"]);
  });
});

describe("R3-F3: the stage and the closing of a unit are read once per read, not once per page", () => {
  useApprovalRelease();
  const PERIOD = { month: 3, year: 2042 };

  test("Given 1200 hidden WOs of one legacy DRAFT unit (three pages), then the unit state and the unit flow are each read once", async () => {
    await bulkWorkOrders({ count: 1200, prefix: "LUH", period: PERIOD, source: "DISCONTINUE", email: EMAIL });
    await markLegacyUnits([{ scope: "DISCONTINUE", ...PERIOD }]);
    const { result: rows, statements } = await traceStatements(() => listCandidates("LOCAL", PERIOD, actor("local")));

    expect(rows).toEqual([]); // a DRAFT unit gives no row (BR24)
    expect(countUnitReads(statements)).toEqual({ stages: 1, closings: 1 });
    await cleanup();
    await vacuumBulkTables();
  }, 180_000);
});
