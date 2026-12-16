import type { FGStatus, ForecastRole } from "@prisma/client";
import prisma from "../../config/prisma.js";

// Every Prodev fixture carries "PRDV" in its code, slug, or name key so cleanup stays scoped to these tests.
export const PRDV = "PRDV";
export const ACTOR = "prodev.test@test.local";

export const fgCode = (suffix: string): string => `${suffix}-${PRDV}`;
/** S9a: the SKU of an item fixture; the key keeps the cleanup scoped (`cleanupProdev` removes every SKU that holds "PRDV"). */
export const itemSku = fgCode;

const ITEM_CATEGORY_SLUG = "prdv-item-cat";
const ITEM_UNIT_SLUG = "prdv-item-unit";

export async function cleanupProdev(): Promise<void> {
  // Work Orders restrict their Projection and RM: they go first.
  await prisma.rMWorkOrderChange.deleteMany({ where: { rm: { slug: { startsWith: "prdv-" } } } });
  await prisma.rMWorkOrder.deleteMany({ where: { rm: { slug: { startsWith: "prdv-" } } } });
  // S3b-1: item Work Orders (General, no Projection) restrict their item (L290); they go before it.
  await prisma.rMWorkOrderChange.deleteMany({ where: { item: { sku: { contains: PRDV } } } });
  await prisma.rMWorkOrder.deleteMany({ where: { item: { sku: { contains: PRDV } } } });
  // S9a (L290): a Projection row restricts its item, so the Projections go before the items. A member and its copies cascade.
  await prisma.prodevProjection.deleteMany({ where: { forecast_group: { name_key: { startsWith: PRDV } } } });
  await prisma.prodevProjection.deleteMany({ where: { reference_group: { name_key: { startsWith: PRDV } } } });
  // Item issuance and recipe lines restrict their item (the lines restrict a component too): they go first.
  await prisma.itemIssuance.deleteMany({ where: { item: { sku: { contains: PRDV } } } });
  const fixtureItems = await prisma.item.findMany({ where: { sku: { contains: PRDV } }, select: { id: true } });
  const fixtureItemIds = fixtureItems.map((item) => item.id);
  await prisma.productionRecipeLine.deleteMany({
    where: { OR: [{ recipe_item_id: { in: fixtureItemIds } }, { component_item_id: { in: fixtureItemIds } }] },
  });
  await prisma.productionRecipe.deleteMany({ where: { item: { sku: { contains: PRDV } } } });
  await prisma.item.deleteMany({ where: { sku: { contains: PRDV } } });
  // A conversion restricts its items and its units: it goes after the items and before the units. Its levels cascade.
  await prisma.unitConversion.deleteMany({ where: { name: { startsWith: PRDV } } });
  await prisma.itemCategory.deleteMany({ where: { name: { startsWith: `${PRDV}-CAT` } } });
  await prisma.itemCategory.deleteMany({ where: { slug: ITEM_CATEGORY_SLUG } });
  await prisma.unit.deleteMany({ where: { name: { startsWith: `${PRDV}-UNIT` } } });
  await prisma.unit.deleteMany({ where: { slug: ITEM_UNIT_SLUG } });
  await prisma.finishGood.deleteMany({ where: { code: { contains: PRDV } } });
  await prisma.forecastGroup.deleteMany({ where: { name_key: { startsWith: PRDV } } });
  await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: "prdv-" } } });
  await prisma.rawMatCategories.deleteMany({ where: { slug: "prdv-rm-cat" } });
  await prisma.unit.deleteMany({ where: { slug: { in: ["prdv-unit-rm", "prdv-unit-fg"] } } });
  await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: PRDV } } });
}

type PinnedSetting = { sales_history_months?: number; use_lead_time?: boolean };

/** Pins forecast settings for one test file or test and restores the previous row afterwards. */
export async function pinForecastSetting(values: PinnedSetting): Promise<() => Promise<void>> {
  const previous = await prisma.forecastSetting.findUnique({ where: { id: 1 } });
  await prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1, ...values }, update: values });
  return async () => {
    if (previous) {
      await prisma.forecastSetting.update({
        where: { id: 1 },
        data: { sales_history_months: previous.sales_history_months, use_lead_time: previous.use_lead_time },
      });
    } else {
      await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
    }
  };
}

export const pinSalesHistoryMonths = (months: number): Promise<() => Promise<void>> => pinForecastSetting({ sales_history_months: months });

export type FgFixture = {
  code: string;
  name: string;
  status?: FGStatus;
  is_others?: boolean;
  deleted?: boolean;
  category_slug?: string;
  size?: number;
  group_id?: string;
  role?: ForecastRole | null;
  z_value?: number;
  lead_time?: number;
};

export async function createFg(fixture: FgFixture) {
  const category = fixture.category_slug
    ? await prisma.finishGoodCategory.upsert({
        where: { slug: fixture.category_slug },
        create: { slug: fixture.category_slug, name: fixture.category_slug.toUpperCase() },
        update: {},
      })
    : null;
  const size = fixture.size !== undefined
    ? await prisma.finishGoodSize.upsert({ where: { size: fixture.size }, create: { size: fixture.size }, update: {} })
    : null;
  return prisma.finishGood.create({
    data: {
      code: fixture.code,
      slug: fixture.code.toLowerCase(),
      name: fixture.name,
      status: fixture.status ?? "NEW_LAUNCHING",
      is_others: fixture.is_others ?? false,
      deleted_at: fixture.deleted ? new Date() : null,
      updated_by: ACTOR,
      ...(category ? { category_id: category.id } : {}),
      ...(size ? { size_id: size.id } : {}),
      ...(fixture.group_id !== undefined || fixture.z_value !== undefined || fixture.lead_time !== undefined
        ? {
            forecast_param: {
              create: {
                forecast_group_id: fixture.group_id ?? null,
                forecast_role: fixture.role ?? null,
                ...(fixture.z_value !== undefined ? { z_value: fixture.z_value } : {}),
                ...(fixture.lead_time !== undefined ? { lead_time: fixture.lead_time } : {}),
              },
            },
          }
        : {}),
    },
  });
}

export async function createGroup(name: string) {
  return prisma.forecastGroup.create({ data: { name, name_key: name.toUpperCase(), created_by: ACTOR } });
}

export async function createChannel() {
  return prisma.issuanceChannel.upsert({
    where: { code: `${PRDV}-CH` },
    create: { code: `${PRDV}-CH`, name: "Prodev test channel", created_by: ACTOR },
    update: {},
  });
}

export async function addIssuance(fgId: string, channelId: number, period: { year: number; month: number }, qty: number) {
  return prisma.fGIssuance.create({
    data: { fg_id: fgId, channel_id: channelId, year: period.year, month: period.month, qty, created_by: ACTOR },
  });
}

export async function createRm(suffix: string, options: { is_others?: boolean; deleted?: boolean; barcode?: string } = {}) {
  const unit = await prisma.unit.upsert({
    where: { slug: "prdv-unit-rm" },
    create: { name: "PRDV Unit RM", slug: "prdv-unit-rm" },
    update: {},
  });
  const category = await prisma.rawMatCategories.upsert({
    where: { slug: "prdv-rm-cat" },
    create: { name: "PRDV RM Cat", slug: "prdv-rm-cat" },
    update: {},
  });
  return prisma.rawMaterial.create({
    data: {
      name: `PRDV RM ${suffix}`,
      slug: `prdv-${suffix}`.toLowerCase(),
      barcode: options.barcode ?? null,
      unit_id: unit.id,
      raw_mat_categories_id: category.id,
      is_others: options.is_others ?? false,
      deleted_at: options.deleted ? new Date() : null,
      updated_by: ACTOR,
    },
  });
}

export async function setRecipe(fgId: string, items: Array<{ rm_id: string; quantity: number; use_size_calc?: boolean }>) {
  await prisma.fGRecipe.create({
    data: {
      fg_id: fgId,
      updated_by: ACTOR,
      items: { create: items.map((item) => ({ rm_id: item.rm_id, quantity: item.quantity, use_size_calc: item.use_size_calc ?? false })) },
    },
  });
}

/** The month `offset` months from `base` (offset may be negative). */
export const shiftPeriod = (base: { year: number; month: number }, offset: number): { year: number; month: number } => {
  const index = base.year * 12 + (base.month - 1) + offset;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
};

export const currentPeriod = (): { year: number; month: number } => {
  const now = new Date();
  return { year: now.getUTCFullYear(), month: now.getUTCMonth() + 1 };
};

// ---- S9a item fixtures: Prodev reads and writes items, not `finish_goods` ----

const itemUnit = () =>
  prisma.unit.upsert({ where: { slug: ITEM_UNIT_SLUG }, create: { name: `${PRDV}-UNIT`, slug: ITEM_UNIT_SLUG }, update: {} });

const itemCategory = (slug: string) =>
  prisma.itemCategory.upsert({
    where: { slug },
    create: { slug, name: slug === ITEM_CATEGORY_SLUG ? `${PRDV}-CAT` : slug.toUpperCase() },
    update: {},
  });

const DEFAULT_ITEM_SIZE = 100;
const itemSize = (size: number) =>
  prisma.finishGoodSize.upsert({ where: { size }, create: { size }, update: {} });

export type FgItemFixture = {
  sku: string;
  name: string;
  status?: "ACTIVE" | "NEW_LAUNCHING" | "DISCONTINUE";
  is_others?: boolean;
  deleted?: boolean;
  /** A category slug that the role suggestion reads (for example "atomizer"). */
  category_slug?: string;
  size?: number;
  gender?: "MEN" | "WOMEN" | "UNISEX";
  plan_purchase?: boolean;
  group_id?: string;
  role?: ForecastRole | null;
  description?: string;
  unit_conversion_id?: number;
  /** Forecast parameters that a Projection copies (S9a BR3). */
  params?: {
    z_value?: number;
    lead_time?: number;
    reference_distribution_percentage?: number;
    distribution_percentage?: number;
    safety_percentage?: number;
  };
};

/** One FG item, with its forecast parameter row when a group, a role, or parameters are given (S8 BR6). */
export async function createFgItem(fixture: FgItemFixture) {
  const [category, unit] = await Promise.all([itemCategory(fixture.category_slug ?? ITEM_CATEGORY_SLUG), itemUnit()]);
  // The CHECK items_type_fields_check: an FG item always has a size and a gender.
  const size = await itemSize(fixture.size ?? DEFAULT_ITEM_SIZE);
  const item = await prisma.item.create({
    data: {
      sku: fixture.sku,
      type: "FG",
      name: fixture.name,
      category_id: category.id,
      unit_id: unit.id,
      status: fixture.status ?? "ACTIVE",
      is_others: fixture.is_others ?? false,
      plan_purchase: fixture.plan_purchase ?? false,
      gender: fixture.gender ?? "UNISEX",
      deleted_at: fixture.deleted ? new Date() : null,
      updated_by: ACTOR,
      size_id: size.id,
      ...(fixture.description !== undefined ? { description: fixture.description } : {}),
      ...(fixture.unit_conversion_id !== undefined ? { unit_conversion_id: fixture.unit_conversion_id } : {}),
    },
  });
  if (fixture.group_id !== undefined || fixture.role !== undefined || fixture.params !== undefined) {
    await prisma.finishGoodForecastParam.create({
      data: {
        item_id: item.id,
        item_type: "FG",
        forecast_group_id: fixture.group_id ?? null,
        forecast_role: fixture.role ?? null,
        ...fixture.params,
      },
    });
  }
  return item;
}

/** A conversion on the item unit with one child unit: 1 item unit = `perBase` packs (F1). `cleanupProdev` removes both. */
export async function createItemUnitConversion(perBase = 10) {
  const unit = await itemUnit();
  const pack = await prisma.unit.upsert({
    where: { slug: "prdv-item-unit-pack" },
    create: { name: `${PRDV}-UNIT-PACK`, slug: "prdv-item-unit-pack" },
    update: {},
  });
  const conversion = await prisma.unitConversion.create({
    data: {
      name: `${PRDV}-CONV`,
      base_unit_id: unit.id,
      levels: { create: [{ parent_unit_id: unit.id, child_unit_id: pack.id, parent_quantity: 1, child_quantity: perBase }] },
    },
  });
  return { conversion, unit, pack };
}

/** An RM item, a valid recipe component. `plan_purchase` and `is_others` only change what the lookup shows. */
export async function createRmItem(suffix: string, options: { is_others?: boolean; deleted?: boolean; unit_conversion_id?: number } = {}) {
  const [category, unit] = await Promise.all([itemCategory(ITEM_CATEGORY_SLUG), itemUnit()]);
  return prisma.item.create({
    data: {
      sku: `${PRDV}-RM-${suffix}`,
      type: "RM",
      name: `${PRDV} RM item ${suffix}`,
      category_id: category.id,
      unit_id: unit.id,
      ...(options.unit_conversion_id !== undefined ? { unit_conversion_id: options.unit_conversion_id } : {}),
      is_others: options.is_others ?? false,
      deleted_at: options.deleted ? new Date() : null,
      updated_by: ACTOR,
    },
  });
}

/** Writes `count` FG items in one statement, each with a parameter row in `groupId` (the limit tests). */
export async function bulkFgItems(
  count: number,
  status: "ACTIVE" | "NEW_LAUNCHING",
  label: string,
  groupId: string,
): Promise<Array<{ id: string }>> {
  const [category, unit, size] = await Promise.all([itemCategory(ITEM_CATEGORY_SLUG), itemUnit(), itemSize(DEFAULT_ITEM_SIZE)]);
  const items = await prisma.item.createManyAndReturn({
    data: Array.from({ length: count }, (_, index) => ({
      sku: `${label}${index}-${PRDV}`, type: "FG" as const, name: `${PRDV} ${label} ${index}`, status,
      category_id: category.id, unit_id: unit.id, size_id: size.id, gender: "UNISEX" as const, updated_by: ACTOR,
    })),
    select: { id: true },
  });
  await prisma.finishGoodForecastParam.createMany({
    data: items.map((item) => ({ item_id: item.id, item_type: "FG" as const, forecast_group_id: groupId, forecast_role: "SINGLE" as const })),
  });
  return items;
}

export async function addItemIssuance(itemId: string, channelId: number, period: { year: number; month: number }, qty: number) {
  return prisma.itemIssuance.create({
    data: { item_id: itemId, item_type: "FG", channel_id: channelId, year: period.year, month: period.month, qty, created_by: ACTOR },
  });
}

/** Writes the recipe of an FG item straight to the tables (no save rules): the fixtures of the read paths. */
export async function setItemRecipe(
  itemId: string,
  lines: Array<{ component_item_id: string; quantity: number; use_size_calc?: boolean; unit_id?: number | null }>,
) {
  await prisma.productionRecipe.create({
    data: {
      item_id: itemId,
      item_type: "FG",
      created_by: ACTOR,
      lines: {
        create: lines.map((line) => ({
          component_item_id: line.component_item_id,
          quantity: line.quantity,
          use_size_calc: line.use_size_calc ?? false,
          unit_id: line.unit_id ?? null,
        })),
      },
    },
  });
}
