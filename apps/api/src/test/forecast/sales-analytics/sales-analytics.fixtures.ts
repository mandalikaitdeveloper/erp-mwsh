import prisma from "../../../config/prisma.js";

// Fixtures of the forecast/sales-analytics tests. Every row carries the FSA prefix, so cleanup stays scoped.
export const PREFIX = "FSA";
export const ACTOR = "fsa.test@test.local";
/** Fixed clock: the latest closed period is 2026-10 (Asia/Jakarta). */
export const NOW = new Date("2026-11-16T05:00:00.000Z");

const PARFUM_SLUG = "fsa-parfum";
const HAMPERS_SLUG = "hampers-fsa-lebaran";

export async function cleanupSalesAnalytics(): Promise<void> {
  // fg_issuances rows go with their FG (ON DELETE CASCADE); the channel FK restricts, so FG first.
  await prisma.finishGood.deleteMany({ where: { code: { startsWith: `${PREFIX}-` } } });
  await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: `${PREFIX}_` } } });
  await prisma.finishGoodCategory.deleteMany({ where: { slug: { in: [PARFUM_SLUG, HAMPERS_SLUG] } } });
  await prisma.unit.deleteMany({ where: { slug: "fsa-unit" } });
  await prisma.loggingActivity.deleteMany({ where: { email: { startsWith: "fsa." } } });
}

export async function createChannel(key: string, options: { is_active?: boolean } = {}) {
  return prisma.issuanceChannel.create({
    data: { code: `${PREFIX}_${key}`, name: `${PREFIX} Channel ${key}`, is_active: options.is_active ?? true, created_by: ACTOR },
  });
}

export async function createFg(
  key: string,
  options: {
    status?: "ACTIVE" | "FAVOURITE" | "DISCONTINUE" | "PENDING" | "NEW_LAUNCHING";
    is_others?: boolean;
    deleted?: boolean;
    name?: string;
    category?: "parfum" | "hampers" | null;
    size?: number | null;
    unit?: boolean;
  } = {},
) {
  const category = options.category === null
    ? null
    : options.category === "hampers"
      ? await prisma.finishGoodCategory.upsert({ where: { slug: HAMPERS_SLUG }, create: { slug: HAMPERS_SLUG, name: "Hampers Lebaran" }, update: {} })
      : await prisma.finishGoodCategory.upsert({ where: { slug: PARFUM_SLUG }, create: { slug: PARFUM_SLUG, name: "Parfum" }, update: {} });
  const size = options.size == null
    ? null
    : await prisma.finishGoodSize.upsert({ where: { size: options.size }, create: { size: options.size }, update: {} });
  const unit = options.unit ? await prisma.unit.upsert({ where: { slug: "fsa-unit" }, create: { slug: "fsa-unit", name: "PCS" }, update: {} }) : null;
  return prisma.finishGood.create({
    data: {
      code: `${PREFIX}-${key}`,
      slug: `${PREFIX}-${key}`.toLowerCase(),
      name: options.name ?? `${PREFIX} FG ${key}`,
      status: options.status ?? "ACTIVE",
      is_others: options.is_others ?? false,
      deleted_at: options.deleted ? new Date() : null,
      updated_by: ACTOR,
      ...(category ? { category_id: category.id } : {}),
      ...(size ? { size_id: size.id } : {}),
      ...(unit ? { unit_id: unit.id } : {}),
    },
  });
}

export async function setIssuance(fgId: string, channelId: number, year: number, month: number, qty: number) {
  await prisma.fGIssuance.create({ data: { fg_id: fgId, channel_id: channelId, year, month, qty, created_by: ACTOR } });
}

/** Insert `count` plain FG in one statement (report cap tests). Codes are `FSA-BULK-<n>`. */
export async function insertBulkFg(count: number): Promise<void> {
  await prisma.$executeRaw`
    INSERT INTO finish_goods (id, code, slug, name, updated_at)
    SELECT gen_random_uuid()::text, 'FSA-BULK-' || g, 'fsa-bulk-' || g, 'FSA Bulk ' || g, now()
    FROM generate_series(1, ${count}::int) AS g`;
  // BR2 measured: no ANALYZE here. The two cap tests assert the 400 before any row is read, and the
  // count plan is a sequential scan with or without statistics. ANALYZE on 50,001 rows cost about
  // 1.2 s per call (3.76 s and 3.79 s with it, 3.02 s and 2.38 s without; 2026-11-24).
}
