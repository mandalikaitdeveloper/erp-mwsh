import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { ResponseDiscontinueMaterialSchema } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { listMaterials } from "../../../modules/application/forecast/discontinue/material/material.service.js";
import { traceStatements } from "../../fixtures/statements.js";
import { countByStatement } from "../recommendation/recommendation.fixtures.js";
import {
  PERIOD, cleanupDiscontinue, createItemDiscontinueOrder, createItemFg, createItemOpenPo, createItemRm, createSupplier, setItemAnchor, setItemRecipe,
} from "./discontinue.fixtures.js";

// T29 (be-core): `work_order_priority`, `has_allocation`, and the `priority` filter of the Discontinue material list (BR2, AC3,
// R22, D09, P2-R4-F9). The filter runs before the page. A row with no WO is in neither Priority result.
beforeEach(cleanupDiscontinue);
afterEach(cleanupDiscontinue);

const query = (extra: Record<string, unknown> = {}) => ({ ...PERIOD, page: 1, take: 20, order: "asc" as const, sortBy: "sku" as const, ...extra });

/** One anchored FG item whose recipe holds the given material keys; every material is a row with need 1. */
async function seedMaterials(keys: string[]) {
  const fg = await createItemFg("P1");
  const anchor = await createItemRm("panchor");
  const materials = [];
  for (const key of keys) materials.push(await createItemRm(`p${key}`));
  await setItemRecipe(fg.id, [{ componentId: anchor.id, quantity: 1 }, ...materials.map((material) => ({ componentId: material.id, quantity: 1 }))]);
  await setItemAnchor(fg, anchor, 1);
  return { anchor, materials };
}

/** An allocation row of the WO on an ordered PO line of the item (the line quantity is the allocated quantity). */
async function allocate(key: string, item: { id: string; sku: string; type: "FG" | "RM" }, workOrderId: number, allocated: number, cancelled: number) {
  const supplier = await createSupplier(`pr${key}`);
  const po = await createItemOpenPo(key, item, supplier.id, allocated);
  await prisma.pOWorkOrderAllocation.create({
    data: { work_order_id: workOrderId, po_item_id: po.items[0]!.id, allocated_qty: allocated, cancelled_qty: cancelled, created_by: "fdisc.test@test.local" },
  });
}

describe("work_order_priority, has_allocation, and the priority filter", () => {
  test("BR2: each row carries the Priority of its WO, null for a row with no WO", async () => {
    const { materials } = await seedMaterials(["a", "b", "c"]);
    await createItemDiscontinueOrder(materials[0]!, 5);
    const priorityOrder = await createItemDiscontinueOrder(materials[1]!, 5);
    await prisma.rMWorkOrder.update({ where: { id: priorityOrder.id }, data: { priority: "PRIORITY" } });

    const result = await listMaterials(query());

    const rows = new Map(result.items.map((row) => [row.item_id, row]));
    expect([materials[0]!, materials[1]!, materials[2]!].map((item) => rows.get(item.id)?.work_order_priority)).toEqual(["NON_PRIORITY", "PRIORITY", null]);
    expect(result.items.every((row) => ResponseDiscontinueMaterialSchema.safeParse(row).success)).toBe(true);
  });

  test("R22, AC52: has_allocation is true for any allocation row, also a fully cancelled one; false for a WO without one and for a row with no WO", async () => {
    const { materials } = await seedMaterials(["a", "b", "c", "d"]);
    await createItemDiscontinueOrder(materials[0]!, 5);
    const cancelled = await createItemDiscontinueOrder(materials[1]!, 5);
    const live = await createItemDiscontinueOrder(materials[2]!, 5);
    await allocate("b", materials[1]!, cancelled.id, 5, 5);
    await allocate("c", materials[2]!, live.id, 5, 0);

    const rows = new Map((await listMaterials(query())).items.map((row) => [row.item_id, row]));

    expect(materials.map((item) => rows.get(item.id)?.has_allocation)).toEqual([false, true, true, false]);
  });

  test("AC3, P2-R4-F9: the priority filter keeps the rows whose WO has that Priority; a row with no WO is in neither result; the filter runs before the page", async () => {
    const { materials } = await seedMaterials(["a", "b", "c"]);
    await createItemDiscontinueOrder(materials[0]!, 5);
    const priorityOrder = await createItemDiscontinueOrder(materials[1]!, 5);
    await prisma.rMWorkOrder.update({ where: { id: priorityOrder.id }, data: { priority: "PRIORITY" } });

    const priority = await listMaterials(query({ priority: "PRIORITY" }));
    const nonPriority = await listMaterials(query({ priority: "NON_PRIORITY" }));
    const paged = await listMaterials(query({ priority: "PRIORITY", take: 1 }));

    expect(priority.items.map((row) => row.item_id)).toEqual([materials[1]!.id]);
    expect(priority.total).toBe(1);
    expect(nonPriority.items.map((row) => row.item_id)).toEqual([materials[0]!.id]);
    expect(paged.items.map((row) => row.item_id)).toEqual([materials[1]!.id]);
    expect(paged.total).toBe(1);
  });

  test("D09: the list runs the same statements for one row and for many rows", async () => {
    const one = await seedMaterials(["a"]);
    await createItemDiscontinueOrder(one.materials[0]!, 5);
    const oneRun = await traceStatements(() => listMaterials(query()));
    await cleanupDiscontinue();
    const many = await seedMaterials(["a", "b", "c", "d"]);
    for (const material of many.materials) await createItemDiscontinueOrder(material, 5);
    const order = await prisma.rMWorkOrder.findFirstOrThrow({ where: { item_id: many.materials[0]!.id } });
    await allocate("a", many.materials[0]!, order.id, 5, 0);
    const manyRun = await traceStatements(() => listMaterials(query()));

    expect(oneRun.result.total).toBe(2);
    expect(manyRun.result.total).toBe(5);
    expect(countByStatement(manyRun.statements)).toEqual(countByStatement(oneRun.statements));
  });
});
