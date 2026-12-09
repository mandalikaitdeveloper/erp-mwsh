import type { FGStatus, ForecastRole } from "@prisma/client";
import prisma from "../../config/prisma.js";

// Every Prodev fixture carries "PRDV" in its code, slug, or name key so cleanup stays scoped to these tests.
export const PRDV = "PRDV";
export const ACTOR = "prodev.test@test.local";

export const fgCode = (suffix: string): string => `${suffix}-${PRDV}`;

export async function cleanupProdev(): Promise<void> {
  // Work Orders restrict their Projection and RM: they go first.
  await prisma.rMWorkOrderChange.deleteMany({ where: { rm: { slug: { startsWith: "prdv-" } } } });
  await prisma.rMWorkOrder.deleteMany({ where: { rm: { slug: { startsWith: "prdv-" } } } });
  // S3b-1: item Work Orders (General, no Projection) restrict their item (L290); they go before it.
  await prisma.rMWorkOrderChange.deleteMany({ where: { item: { sku: { startsWith: `${PRDV}-` } } } });
  await prisma.rMWorkOrder.deleteMany({ where: { item: { sku: { startsWith: `${PRDV}-` } } } });
  await prisma.item.deleteMany({ where: { sku: { startsWith: `${PRDV}-` } } });
  await prisma.itemCategory.deleteMany({ where: { name: { startsWith: `${PRDV}-CAT` } } });
  await prisma.unit.deleteMany({ where: { name: { startsWith: `${PRDV}-UNIT` } } });
  await prisma.prodevProjection.deleteMany({ where: { forecast_group: { name_key: { startsWith: PRDV } } } });
  await prisma.prodevProjection.deleteMany({ where: { reference_group: { name_key: { startsWith: PRDV } } } });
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
