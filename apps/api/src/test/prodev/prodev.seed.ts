import prisma from "../../config/prisma.js";
import { createItem } from "../../modules/application/item/item.service.js";
import * as projectionService from "../../modules/application/prodev/projection/projection.service.js";
import { ACTOR, PRDV, createFgItem, createGroup, createRmItem, itemSku } from "./prodev.fixtures.js";

export const LAUNCH = { year: 2031, month: 6 };
export const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";

export type MemberSpec = {
  /** Unique per test file; becomes part of the member SKU. */
  key: string;
  size?: number;
  bom: Array<{ component: { id: string }; quantity: number; use_size_calc?: boolean; unit_id?: number | null }>;
};

/**
 * Creates an OPEN Projection of NEW_LAUNCHING member items, each with a reference FG item and a BOM, through the service
 * (S9a). The members sit in a fixture group that the Projection adopts, so every caller keeps its items.
 */
export async function seedProjection(group: string, specs: MemberSpec[], horizon = 3) {
  const referenceGroup = await createGroup(`${PRDV} ${group} Ref`);
  const adoptedGroup = await createGroup(`${PRDV} ${group}`);
  const members = [];
  for (const spec of specs) {
    const reference = await createFgItem({
      sku: itemSku(`${spec.key}REF`), name: `${PRDV} ${spec.key} REF`, status: "ACTIVE", group_id: referenceGroup.id, role: "SINGLE",
    });
    const item = await createFgItem({
      sku: itemSku(spec.key), name: `${PRDV} ${spec.key}`, status: "NEW_LAUNCHING", group_id: adoptedGroup.id, role: "SINGLE",
      ...(spec.size ? { size: spec.size } : {}),
    });
    members.push({ spec, reference, item });
  }
  const projection = await projectionService.create({
    group: { mode: "ADOPT", group_id: adoptedGroup.id, gender: "UNISEX" },
    reference_group_id: referenceGroup.id,
    launch_month: LAUNCH.month,
    launch_year: LAUNCH.year,
    horizon,
    members: members.map(({ spec, reference, item }) => ({
      item_id: item.id,
      reference_item_id: reference.id,
      bom: spec.bom.map((line) => ({
        component_item_id: line.component.id, quantity: line.quantity, use_size_calc: line.use_size_calc ?? false,
        ...(line.unit_id === undefined ? {} : { unit_id: line.unit_id }),
      })),
    })),
  }, ACTOR);
  return { projection, members: members.map((member) => member.item) };
}

/** Writes Prodev forecast rows from the launch month on, with the safety on every month (the run repeats it). */
export async function setForecast(projectionId: string, itemId: string, finals: number[], safety: number) {
  await prisma.prodevForecast.createMany({
    data: finals.map((final, index) => {
      const index0 = LAUNCH.year * 12 + (LAUNCH.month - 1) + index;
      return {
        projection_id: projectionId,
        item_id: itemId,
        year: Math.floor(index0 / 12),
        month: (index0 % 12) + 1,
        model_used: "LINEAR_REGRESSION" as const,
        base_forecast: final,
        final_forecast: final,
        safety_quantity: safety,
        version: 1,
      };
    }),
  });
}

/**
 * A Prodev Work Order. With `itemId` it is an item row (S9a BR11): `item_id` is set and `rm_id` is NULL. With `rmId` it is an
 * old row, which Prodev and its readers must never show, count, or allocate (BR1, AB5); it stays for those tests.
 */
export async function createProdevWorkOrder(options: ({ itemId: string; itemType?: "RM" | "FG" } | { rmId: string }) & {
  projectionId: string;
  quantity: number;
  status?: "DRAFT" | "APPROVED";
  month?: number;
  year?: number;
}) {
  const owner = "rmId" in options
    ? { rm_id: options.rmId }
    : { item_id: options.itemId, item_type: options.itemType ?? "RM" };
  return prisma.rMWorkOrder.create({
    data: {
      ...owner,
      source: "PRODEV",
      prodev_projection_id: options.projectionId,
      month: options.month ?? LAUNCH.month,
      year: options.year ?? LAUNCH.year,
      quantity: options.quantity,
      status: options.status ?? "DRAFT",
      created_by: ACTOR,
      updated_by: ACTOR,
    },
  });
}

export { createRmItem };

/**
 * An RM item with a General Work Order in the launch month (S3b-1, BR21): `source` is GENERAL and it has no Projection. A
 * Prodev reader must not read this row as a Prodev Work Order. `cleanupProdev` removes it by SKU.
 */
export async function createItemWorkOrder(suffix: string, quantity: number, period: { month: number; year: number } = LAUNCH) {
  const item = await createItem(
    { type: "RM", data: { sku: `${PRDV}-ITEM-${suffix}`, name: `${PRDV} item ${suffix}`, category: `${PRDV}-CAT`, unit: `${PRDV}-UNIT` } },
    ACTOR,
  );
  const order = await prisma.rMWorkOrder.create({ data: { item_id: item.id, item_type: "RM", ...period, quantity, created_by: ACTOR } });
  return { item, order };
}
