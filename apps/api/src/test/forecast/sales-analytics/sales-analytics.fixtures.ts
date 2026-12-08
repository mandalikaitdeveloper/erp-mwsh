import prisma from "../../../config/prisma.js";
import { itemForecastFixture } from "../fixtures/item-forecast.fixture.js";

// Fixtures of the forecast/sales-analytics tests (S8: FG items, docs/modules/forecast/fg-items).
// Every row carries the FSA prefix, so cleanup stays scoped. The shared item fixture owns the channel and the issuance rows.
export const PREFIX = "FSA";
export const ACTOR = "fsa.test@test.local";
/** Fixed clock: the latest closed period is 2026-10 (Asia/Jakarta). */
export const NOW = new Date("2026-11-16T05:00:00.000Z");

const PARFUM_SLUG = "fsa-parfum";
const HAMPERS_SLUG = "hampers-fsa-lebaran";
const UNIT_SLUG = "fsa-unit";
const itemFixture = itemForecastFixture({ prefix: `${PREFIX}-` });

export async function cleanupSalesAnalytics(): Promise<void> {
  // Issuance rows and channels first (the item fixture cleanup), then the master rows of this suite.
  await itemFixture.cleanup();
  await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: `${PREFIX}_` } } });
  await prisma.itemCategory.deleteMany({ where: { slug: { in: [PARFUM_SLUG, HAMPERS_SLUG] } } });
  await prisma.unit.deleteMany({ where: { slug: UNIT_SLUG } });
  await prisma.loggingActivity.deleteMany({ where: { email: { startsWith: "fsa." } } });
}

export async function createChannel(key: string, options: { is_active?: boolean } = {}) {
  const channel = await prisma.issuanceChannel.create({
    data: { code: `${PREFIX}_${key}`, name: `${PREFIX} Channel ${key}`, is_active: options.is_active ?? true, created_by: ACTOR },
  });
  return channel;
}

const categoryOf = async (kind: "parfum" | "hampers") =>
  kind === "hampers"
    ? prisma.itemCategory.upsert({ where: { slug: HAMPERS_SLUG }, create: { slug: HAMPERS_SLUG, name: "Hampers Lebaran" }, update: {} })
    : prisma.itemCategory.upsert({ where: { slug: PARFUM_SLUG }, create: { slug: PARFUM_SLUG, name: "Parfum" }, update: {} });

const DEFAULT_SIZE = 9901;
const sizeOf = async (value: number) => prisma.finishGoodSize.upsert({ where: { size: value }, create: { size: value }, update: {} });

const unitOf = async () => prisma.unit.upsert({ where: { slug: UNIT_SLUG }, create: { slug: UNIT_SLUG, name: "PCS" }, update: {} });

/** One FG item with sku `FSA-<key>`. Item category and unit are required on an item; the category defaults to parfum. */
export async function createFg(
  key: string,
  options: {
    status?: "ACTIVE" | "DISCONTINUE" | "NEW_LAUNCHING";
    is_others?: boolean;
    deleted?: boolean;
    name?: string;
    category?: "parfum" | "hampers";
    size?: number;
    type?: "FG" | "RM";
  } = {},
) {
  const category = await categoryOf(options.category ?? "parfum");
  const unit = await unitOf();
  const type = options.type ?? "FG";
  // CHECK items_type_fields_check: an FG item has a size and a gender; an RM item has neither.
  const size = type === "RM" ? null : await sizeOf(options.size ?? DEFAULT_SIZE);
  return prisma.item.create({
    data: {
      sku: `${PREFIX}-${key}`,
      type,
      name: options.name ?? `${PREFIX} FG ${key}`,
      status: options.status ?? "ACTIVE",
      is_others: options.is_others ?? false,
      deleted_at: options.deleted ? new Date() : null,
      updated_by: ACTOR,
      category_id: category.id,
      unit_id: unit.id,
      ...(size ? { size_id: size.id, gender: "WOMEN" as const } : {}),
    },
  });
}

export async function setIssuance(itemId: string, channelId: number, year: number, month: number, qty: number, itemType: "FG" | "RM" = "FG") {
  await prisma.itemIssuance.create({ data: { item_id: itemId, item_type: itemType, channel_id: channelId, year, month, qty, created_by: ACTOR } });
}

/** Insert `count` plain FG items in one statement (report cap tests). SKUs are `FSA-BULK-<n>`. */
export async function insertBulkFg(count: number): Promise<void> {
  const category = await categoryOf("parfum");
  const unit = await unitOf();
  const size = await sizeOf(DEFAULT_SIZE);
  await prisma.$executeRaw`
    INSERT INTO items (id, sku, type, name, category_id, unit_id, size_id, gender, updated_at)
    SELECT gen_random_uuid()::text, 'FSA-BULK-' || g, 'FG', 'FSA Bulk ' || g, ${category.id}::int, ${unit.id}::int, ${size.id}::int, 'WOMEN', now()
    FROM generate_series(1, ${count}::int) AS g`;
  // BR2 measured: no ANALYZE here. The two cap tests assert the 400 before any row is read, and the
  // count plan is a sequential scan with or without statistics. ANALYZE on 50,001 rows cost about
  // 1.2 s per call (3.76 s and 3.79 s with it, 3.02 s and 2.38 s without; 2026-11-24).
}
