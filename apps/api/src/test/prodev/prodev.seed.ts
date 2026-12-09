import prisma from "../../config/prisma.js";
import { createItem } from "../../modules/application/item/item.service.js";
import * as projectionService from "../../modules/application/prodev/projection/projection.service.js";
import { ACTOR, PRDV, createFg, createGroup, createRm, fgCode } from "./prodev.fixtures.js";

export const LAUNCH = { year: 2031, month: 6 };
export const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";

export type MemberSpec = {
  /** Unique per test file; becomes part of the FG code. */
  key: string;
  size?: number;
  bom: Array<{ rm: { slug: string }; quantity: number; use_size_calc?: boolean }>;
};

/**
 * Creates an OPEN Projection of NEW_LAUNCHING members, each with a reference FG and a BOM, through the service.
 * The members sit in a fixture group that the Projection adopts (plan N7), so every caller keeps its FG.
 */
export async function seedProjection(group: string, specs: MemberSpec[], horizon = 3) {
  const referenceGroup = await createGroup(`${PRDV} ${group} Ref`);
  const adoptedGroup = await createGroup(`${PRDV} ${group}`);
  const members = [];
  for (const spec of specs) {
    const reference = await createFg({
      code: fgCode(`${spec.key}REF`), name: `${PRDV} ${spec.key} REF`, status: "ACTIVE", group_id: referenceGroup.id, role: "SINGLE",
    });
    const fg = await createFg({
      code: fgCode(spec.key), name: `${PRDV} ${spec.key}`, group_id: adoptedGroup.id, role: "SINGLE", ...(spec.size ? { size: spec.size } : {}),
    });
    members.push({ spec, reference, fg });
  }
  const projection = await projectionService.create({
    group: { mode: "ADOPT", group_id: adoptedGroup.id, gender: "UNISEX" },
    reference_group_id: referenceGroup.id,
    launch_month: LAUNCH.month,
    launch_year: LAUNCH.year,
    horizon,
    members: members.map(({ spec, reference, fg }) => ({
      fg_slug: fg.slug,
      reference_fg_slug: reference.slug,
      bom: spec.bom.map((line) => ({ rm_slug: line.rm.slug, quantity: line.quantity, use_size_calc: line.use_size_calc ?? false })),
    })),
  }, ACTOR);
  return { projection, members: members.map((member) => member.fg) };
}

/** Writes Prodev forecast rows from the launch month on, with the safety on every month (the run repeats it). */
export async function setForecast(projectionId: string, fgId: string, finals: number[], safety: number) {
  await prisma.prodevForecast.createMany({
    data: finals.map((final, index) => {
      const index0 = LAUNCH.year * 12 + (LAUNCH.month - 1) + index;
      return {
        projection_id: projectionId,
        fg_id: fgId,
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

export async function createProdevWorkOrder(options: {
  rmId: string;
  projectionId: string;
  quantity: number;
  status?: "DRAFT" | "APPROVED";
  month?: number;
  year?: number;
}) {
  return prisma.rMWorkOrder.create({
    data: {
      rm_id: options.rmId,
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

export { createRm };

/**
 * An RM item with a General Work Order in the launch month (S3b-1, BR21): `rm_id` is NULL, `item_id` is set. A Prodev
 * Work Order never has an item key (CHECK), so a Prodev reader must not read this row. `cleanupProdev` removes it by SKU.
 */
export async function createItemWorkOrder(suffix: string, quantity: number, period: { month: number; year: number } = LAUNCH) {
  const item = await createItem(
    { type: "RM", data: { sku: `${PRDV}-ITEM-${suffix}`, name: `${PRDV} item ${suffix}`, category: `${PRDV}-CAT`, unit: `${PRDV}-UNIT` } },
    ACTOR,
  );
  const order = await prisma.rMWorkOrder.create({ data: { item_id: item.id, item_type: "RM", ...period, quantity, created_by: ACTOR } });
  return { item, order };
}
