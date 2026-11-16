import type { ForecastRole, GENDER, ItemStatus, Prisma } from "@prisma/client";
import prisma from "../../config/prisma.js";
import { deleteItems } from "../inventory/fg/fg-item.fixture.js";

// Every Prodev fixture carries "PRDV" in its code, slug, or name key so cleanup stays scoped to these tests.
export const PRDV = "PRDV";
export const ACTOR = "prodev.test@test.local";

export const fgCode = (suffix: string): string => `${suffix}-${PRDV}`;

export async function cleanupProdev(): Promise<void> {
  // Work Orders restrict their Projection and RM: they go first.
  const prodevOrders = { prodev_projection: { forecast_group: { name_key: { startsWith: PRDV } } } };
  await prisma.pOWorkOrderAllocation.deleteMany({ where: { work_order: prodevOrders } });
  await prisma.rMWorkOrderChange.deleteMany({ where: { work_order_id: { in: (await prisma.rMWorkOrder.findMany({ where: prodevOrders, select: { id: true } })).map((order) => order.id) } } });
  await prisma.rMWorkOrder.deleteMany({ where: prodevOrders });
  await prisma.rMWorkOrderChange.deleteMany({ where: { rm: { item: { slug: { startsWith: "prdv-" } } } } });
  await prisma.rMWorkOrder.deleteMany({ where: { rm: { item: { slug: { startsWith: "prdv-" } } } } });
  await prisma.prodevProjection.deleteMany({ where: { forecast_group: { name_key: { startsWith: PRDV } } } });
  await prisma.prodevProjection.deleteMany({ where: { reference_group: { name_key: { startsWith: PRDV } } } });
  const where: Prisma.ItemWhereInput = { OR: [{ sku: { contains: PRDV } }, { slug: { startsWith: "prdv-" } }] };
  const ids = (await prisma.item.findMany({ where, select: { id: true } })).map((row) => row.id);
  if (ids.length > 0) {
    // Rows that restrict an RM item and that a Prodev test never needs to keep (RM planning tests share this cleanup).
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { work_order: { rm_id: { in: ids } } } });
    await prisma.rMWorkOrderChange.deleteMany({ where: { rm_id: { in: ids } } });
    await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { in: ids } } });
    await prisma.rMForecast.deleteMany({ where: { rm_id: { in: ids } } });
    await prisma.rMSafetyStock.deleteMany({ where: { rm_id: { in: ids } } });
    await prisma.rMNeedOverride.deleteMany({ where: { rm_id: { in: ids } } });
    await prisma.rMPlanningVisibility.deleteMany({ where: { rm_id: { in: ids } } });
    await prisma.rMRecommendationCorrection.deleteMany({ where: { rm_id: { in: ids } } });
    await prisma.rmPlanningNoteRevision.deleteMany({ where: { rm_id: { in: ids } } });
    await prisma.rmPlanningNote.deleteMany({ where: { rm_id: { in: ids } } });
    await prisma.fGRecipeItem.deleteMany({ where: { OR: [{ fg_id: { in: ids } }, { rm_id: { in: ids } }] } });
    await prisma.fGRecipe.deleteMany({ where: { fg_id: { in: ids } } });
    await prisma.fGSafetyStock.deleteMany({ where: { fg_id: { in: ids } } });
  }
  await deleteItems(where);
  await prisma.forecastGroup.deleteMany({ where: { name_key: { startsWith: PRDV } } });
  await prisma.itemCategory.deleteMany({ where: { slug: "prdv-rm-cat" } });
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
  status?: ItemStatus;
  is_others?: boolean;
  deleted?: boolean;
  category_slug?: string;
  size?: number;
  group_id?: string;
  role?: ForecastRole | null;
  z_value?: number;
  lead_time?: number;
  /** Also gives the item the RM role (a dual-role item, IM2). */
  rm_role?: boolean;
};

/** An item with the FG role (item master). `code` on the result is the SKU. */
export async function createFg(fixture: FgFixture) {
  const category = fixture.category_slug
    ? await prisma.itemCategory.upsert({
        where: { slug: fixture.category_slug },
        create: { slug: fixture.category_slug, name: fixture.category_slug.toUpperCase() },
        update: {},
      })
    : null;
  const size = fixture.size !== undefined
    ? await prisma.finishGoodSize.upsert({ where: { size: fixture.size }, create: { size: fixture.size }, update: {} })
    : null;
  const item = await prisma.item.create({
    data: {
      sku: fixture.code,
      slug: fixture.code.toLowerCase(),
      name: fixture.name,
      status: fixture.status ?? "NEW_LAUNCHING",
      is_others: fixture.is_others ?? false,
      deleted_at: fixture.deleted ? new Date() : null,
      updated_by: ACTOR,
      ...(category ? { category_id: category.id } : {}),
    },
  });
  await prisma.itemSkuRegistry.create({ data: { sku: item.sku, item_id: item.id } });
  await prisma.finishGoodDetail.create({ data: { item_id: item.id, ...(size ? { size_id: size.id } : {}) } });
  if (fixture.group_id !== undefined || fixture.z_value !== undefined || fixture.lead_time !== undefined) {
    await prisma.finishGoodForecastParam.create({
      data: {
        fg_id: item.id,
        forecast_group_id: fixture.group_id ?? null,
        forecast_role: fixture.role ?? null,
        ...(fixture.z_value !== undefined ? { z_value: fixture.z_value } : {}),
        ...(fixture.lead_time !== undefined ? { lead_time: fixture.lead_time } : {}),
      },
    });
  }
  if (fixture.rm_role) await prisma.rawMaterialDetail.create({ data: { item_id: item.id } });
  return { ...item, code: item.sku };
}

const FG_INCLUDE = {
  fg_detail: { include: { size: true, forecast_param: true, prodev_member: true } },
  category: true,
  unit: true,
} satisfies Prisma.ItemInclude;

type FgRow = Prisma.ItemGetPayload<{ include: typeof FG_INCLUDE }>;

/** The old FinishGood row shape: item columns, FG role columns, `code`, and the relations the tests read. */
const asFgRow = (row: FgRow) => ({
  ...row,
  code: row.sku,
  gender: row.fg_detail?.gender as GENDER,
  description: row.fg_detail?.description ?? null,
  size_id: row.fg_detail?.size_id ?? null,
  size: row.fg_detail?.size ?? null,
  forecast_param: row.fg_detail?.forecast_param ?? null,
  prodev_member: row.fg_detail?.prodev_member ?? null,
});

const ITEM_KEYS = new Set(["slug", "name", "status", "is_others", "deleted_at", "unit_id", "category_id", "updated_by"]);

const toItemWhere = (where: Record<string, unknown>): Prisma.ItemWhereInput => {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(where)) out[key === "code" ? "sku" : key] = value;
  return out as Prisma.ItemWhereInput;
};

const splitData = (data: Record<string, unknown>) => {
  const item: Record<string, unknown> = {};
  const detail: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (key === "code") item.sku = value;
    else if (ITEM_KEYS.has(key)) item[key] = value;
    else detail[key] = value;
  }
  return { item: item as Prisma.ItemUncheckedUpdateManyInput, detail: detail as Prisma.FinishGoodDetailUncheckedUpdateManyInput };
};

type FgUnique = { id?: string; code?: string };

/** The finish good model of the old tests, on items: same call shapes, `code` is the SKU (IM1). */
export const fgx = {
  count: ({ where }: { where: Record<string, unknown> }) => prisma.item.count({ where: toItemWhere(where) }),
  async findUniqueOrThrow({ where }: { where: FgUnique; include?: unknown }) {
    return asFgRow(await prisma.item.findFirstOrThrow({ where: toItemWhere(where), include: FG_INCLUDE }));
  },
  async findMany({ where }: { where: Record<string, unknown>; select?: unknown }) {
    return (await prisma.item.findMany({ where: toItemWhere(where), include: FG_INCLUDE })).map(asFgRow);
  },
  async update({ where, data }: { where: FgUnique; data: Record<string, unknown> }) {
    const { item, detail } = splitData(data);
    const id = (await prisma.item.findFirstOrThrow({ where: toItemWhere(where), select: { id: true } })).id;
    if (Object.keys(item).length > 0) await prisma.item.update({ where: { id }, data: item });
    if (Object.keys(detail).length > 0) await prisma.finishGoodDetail.update({ where: { item_id: id }, data: detail });
    return asFgRow(await prisma.item.findUniqueOrThrow({ where: { id }, include: FG_INCLUDE }));
  },
  async updateMany({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) {
    const { item, detail } = splitData(data);
    const ids = (await prisma.item.findMany({ where: toItemWhere(where), select: { id: true } })).map((row) => row.id);
    if (Object.keys(item).length > 0) await prisma.item.updateMany({ where: { id: { in: ids } }, data: item });
    if (Object.keys(detail).length > 0) await prisma.finishGoodDetail.updateMany({ where: { item_id: { in: ids } }, data: detail });
    return { count: ids.length };
  },
  /** Items with the FG role and a registry row. */
  async createManyAndReturn({ data }: { data: Array<{ code: string; slug: string; name: string; status?: ItemStatus; updated_by?: string }>; select?: unknown }) {
    const created = await prisma.item.createManyAndReturn({
      data: data.map((row) => ({ sku: row.code, slug: row.slug, name: row.name, status: row.status ?? "ACTIVE", updated_by: row.updated_by ?? ACTOR })),
      select: { id: true, sku: true },
    });
    await prisma.itemSkuRegistry.createMany({ data: created.map((item) => ({ sku: item.sku, item_id: item.id })) });
    await prisma.finishGoodDetail.createMany({ data: created.map((item) => ({ item_id: item.id })) });
    return created;
  },
};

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
  return prisma.itemIssuance.create({
    data: { item_id: fgId, channel_id: channelId, year: period.year, month: period.month, qty, created_by: ACTOR },
  });
}

export async function createRm(suffix: string, options: { is_others?: boolean; deleted?: boolean; barcode?: string } = {}) {
  const unit = await prisma.unit.upsert({
    where: { slug: "prdv-unit-rm" },
    create: { name: "PRDV Unit RM", slug: "prdv-unit-rm" },
    update: {},
  });
  const category = await prisma.itemCategory.upsert({
    where: { slug: "prdv-rm-cat" },
    create: { name: "PRDV RM Cat", slug: "prdv-rm-cat" },
    update: {},
  });
  const slug = `prdv-${suffix}`.toLowerCase();
  const item = await prisma.item.create({
    data: {
      name: `PRDV RM ${suffix}`,
      slug,
      sku: options.barcode ?? slug,
      unit_id: unit.id,
      category_id: category.id,
      status: "ACTIVE",
      is_others: options.is_others ?? false,
      deleted_at: options.deleted ? new Date() : null,
      updated_by: ACTOR,
    },
  });
  await prisma.itemSkuRegistry.create({ data: { sku: item.sku, item_id: item.id } });
  await prisma.rawMaterialDetail.create({ data: { item_id: item.id } });
  return { ...item, barcode: item.sku };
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
