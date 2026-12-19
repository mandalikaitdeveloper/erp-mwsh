import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { legacyRm } from "../../../fixtures/legacy-rows.js";

const prefix = "rm-rate-lock-mig-";
const actor = "rate-lock-migration@test.local";
const ROLLBACK_SENTINEL = new Error("rollback");
// The exact UPDATE from the migration; the "statement present" test keeps it in sync.
const BACKFILL_SQL = `UPDATE "rm_work_orders" wo
SET "exchange_rate_history_id" = (
  SELECT h."id" FROM "exchange_rate_history" h
  WHERE h."usd_sell" > 0 AND h."cny_sell" > 0 AND h."eur_sell" > 0 AND h."jpy_sell" > 0
    AND h."fetched_at" <= wo."approved_at"
  ORDER BY h."fetched_at" DESC
  LIMIT 1
)
WHERE wo."status" = 'APPROVED' AND wo."approved_at" IS NOT NULL AND wo."exchange_rate_history_id" IS NULL;`;

const historyIds: string[] = [];
const snapshot = (data: { usd: number; cny: number; eur: number; jpy: number | null; at: string }) =>
  prisma.exchangeRateHistory.create({ data: { usd_sell: data.usd, cny_sell: data.cny, eur_sell: data.eur, jpy_sell: data.jpy, fetched_at: new Date(data.at) } })
    .then((row) => { historyIds.push(row.id); return row; });

const clean = async (): Promise<void> => {
  await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { startsWith: prefix } } });
  await legacyRm.deleteMany({ where: { slug: { startsWith: prefix } } });
  if (historyIds.length > 0) await prisma.exchangeRateHistory.deleteMany({ where: { id: { in: historyIds.splice(0) } } });
};

beforeEach(clean);
afterEach(clean);

describe("rm_work_orders exchange-rate lock backfill", () => {
  test("migration file contains the backfill statement", async () => {
    const sql = await Bun.file(new URL("../../../../../prisma/migrations/20261011220000_rm_work_order_rate_lock/migration.sql", import.meta.url)).text();
    expect(sql.replace(/\s+/g, " ")).toContain(BACKFILL_SQL.replace(/\s+/g, " "));
  });

  test("approved rows get the latest valid snapshot at approved_at; invalid snapshots are skipped; rows with no earlier snapshot stay null", async () => {
    // fetched_at values in 2090 sit after every real snapshot; approved_at 1990 sits before any possible snapshot.
    const early = await snapshot({ usd: 16000, cny: 2200, eur: 17500, jpy: 108, at: "2090-03-01T01:00:00Z" });
    const later = await snapshot({ usd: 16500, cny: 2300, eur: 18000, jpy: 110, at: "2090-03-05T01:00:00Z" });
    await snapshot({ usd: 0, cny: 2300, eur: 18000, jpy: 110, at: "2090-03-07T01:00:00Z" }); // invalid: USD 0
    await snapshot({ usd: 16600, cny: 2300, eur: 18000, jpy: null, at: "2090-03-08T01:00:00Z" }); // invalid: no JPY
    const cases = [
      { key: "before-any", approved_at: new Date("1990-01-01T00:00:00Z"), expected: null },
      { key: "between", approved_at: new Date("2090-03-03T00:00:00Z"), expected: early.id },
      { key: "after-invalid", approved_at: new Date("2090-03-09T00:00:00Z"), expected: later.id },
    ];
    for (const c of cases) {
      // OLD-ROW guard (legacy-rows.ts): the backfill ran over old `rm_id` Work Orders of the frozen tables.
      const rm = await legacyRm.create({ data: { id: `${prefix}${c.key}`, slug: `${prefix}${c.key}`, name: c.key, is_others: false, updated_by: actor } });
      await prisma.rMWorkOrder.create({ data: { rm_id: rm.id, month: 3, year: 2090, quantity: 1, status: "APPROVED", approved_by: actor, approved_at: c.approved_at, created_by: actor } });
    }
    const seen = new Map<string, string | null>();
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(BACKFILL_SQL);
      for (const c of cases) {
        const wo = await tx.rMWorkOrder.findFirstOrThrow({ where: { rm_id: `${prefix}${c.key}` } });
        seen.set(c.key, wo.exchange_rate_history_id);
      }
      throw ROLLBACK_SENTINEL; // never persist the global UPDATE
    }).catch((error: unknown) => { if (error !== ROLLBACK_SENTINEL) throw error; });
    for (const c of cases) expect(seen.get(c.key)).toBe(c.expected);
    // Rolled back: nothing persisted on the fixtures.
    expect((await prisma.rMWorkOrder.findFirstOrThrow({ where: { rm_id: `${prefix}between` } })).exchange_rate_history_id).toBeNull();
  });
});
