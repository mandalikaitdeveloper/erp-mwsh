import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Runs on the real migrated tables (L021). Each test seeds in one transaction and rolls it back,
// except the held-lock race, which needs committed rows for two connections and cleans up after.
const MIGRATION = new URL("../../../prisma/migrations/20261112090000_fg_rm_pair_invariant/migration.sql", import.meta.url);
const PRECHECK_START = "-- P15:";
const PRECHECK_END = "-- P14:";
const CONSTRAINT = "fg_rm_pair_invariant";

const client = new Client({ connectionString: env.DATABASE_URL });
const holder = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  await client.connect();
  await holder.connect();
});

afterAll(async () => {
  await holder.end();
  await client.end();
});

async function inRolledBackTransaction(run: () => Promise<void>): Promise<void> {
  await client.query("BEGIN");
  try {
    await run();
  } finally {
    await client.query("ROLLBACK");
  }
}

// A failed statement aborts the transaction; a savepoint keeps the later statements usable.
async function expectRefused(sql: string, params: unknown[]): Promise<void> {
  await client.query("SAVEPOINT refused");
  let refusedWith: string | undefined;
  let violated: string | undefined;
  try {
    await client.query(sql, params);
  } catch (error) {
    refusedWith = (error as { code?: string }).code;
    violated = (error as { constraint?: string }).constraint;
  }
  await client.query("ROLLBACK TO SAVEPOINT refused");
  expect(refusedWith).toBe("23514");
  expect(violated).toBe(CONSTRAINT);
}

async function seedUnit(db: Client, slug: string): Promise<number> {
  const { rows } = await db.query<{ id: number }>(`INSERT INTO "units" (slug, name) VALUES ($1, $1) RETURNING id`, [slug]);
  return rows[0]!.id;
}

async function seedFinishGood(db: Client, id: string, unitId: number | null): Promise<void> {
  await db.query(
    `INSERT INTO "finish_goods" (id, code, slug, name, unit_id, updated_at) VALUES ($1::text, $1::text, $1::text, $1::text, $2, now())`,
    [id, unitId],
  );
}

const INSERT_RM = `INSERT INTO "raw_materials" (id, slug, name, unit_id, paired_fg_id, is_others) VALUES ($1::text, $1::text, $1::text, $2, $3, $4)`;

async function seedPair(db: Client, prefix: string): Promise<{ pcs: number; kg: number; fg: string; rm: string }> {
  const pcs = await seedUnit(db, `${prefix}-pcs`);
  const kg = await seedUnit(db, `${prefix}-kg`);
  await seedFinishGood(db, `${prefix}-fg`, pcs);
  await db.query(INSERT_RM, [`${prefix}-rm`, pcs, `${prefix}-fg`, false]);
  return { pcs, kg, fg: `${prefix}-fg`, rm: `${prefix}-rm` };
}

describe("fg_rm_pair_invariant trigger (P11, P14)", () => {
  test("refuses an RM unit change, an FG unit change, and a paired RM set to Others", async () => {
    await inRolledBackTransaction(async () => {
      const pair = await seedPair(client, "fgrm-mig-a");

      await expectRefused(`UPDATE "raw_materials" SET unit_id = $2 WHERE id = $1`, [pair.rm, pair.kg]);
      await expectRefused(`UPDATE "finish_goods" SET unit_id = $2 WHERE id = $1`, [pair.fg, pair.kg]);
      await expectRefused(`UPDATE "finish_goods" SET unit_id = NULL WHERE id = $1`, [pair.fg]);
      await expectRefused(`UPDATE "raw_materials" SET is_others = true WHERE id = $1`, [pair.rm]);
    });
  });

  test("refuses an insert of a paired RM with another unit, an empty unit, or Others", async () => {
    await inRolledBackTransaction(async () => {
      const pcs = await seedUnit(client, "fgrm-mig-b-pcs");
      const kg = await seedUnit(client, "fgrm-mig-b-kg");
      await seedFinishGood(client, "fgrm-mig-b-fg", pcs);

      await expectRefused(INSERT_RM, ["fgrm-mig-b-rm1", kg, "fgrm-mig-b-fg", false]);
      await expectRefused(INSERT_RM, ["fgrm-mig-b-rm2", null, "fgrm-mig-b-fg", false]);
      await expectRefused(INSERT_RM, ["fgrm-mig-b-rm3", pcs, "fgrm-mig-b-fg", true]);
      await client.query(INSERT_RM, ["fgrm-mig-b-rm4", pcs, "fgrm-mig-b-fg", false]);
    });
  });

  test("accepts unit and Others changes on unpaired rows, and a pair that changes nothing", async () => {
    await inRolledBackTransaction(async () => {
      const pair = await seedPair(client, "fgrm-mig-c");
      await seedFinishGood(client, "fgrm-mig-c-lone-fg", pair.pcs);
      await client.query(INSERT_RM, ["fgrm-mig-c-lone-rm", null, null, false]);

      await client.query(`UPDATE "finish_goods" SET unit_id = $2 WHERE id = $1`, ["fgrm-mig-c-lone-fg", pair.kg]);
      await client.query(`UPDATE "raw_materials" SET unit_id = $2, is_others = true WHERE id = $1`, ["fgrm-mig-c-lone-rm", pair.kg]);
      await client.query(`UPDATE "raw_materials" SET name = 'renamed', unit_id = $2 WHERE id = $1`, [pair.rm, pair.pcs]);
    });
  });

  test("an RM unit change waits for a held FG row lock, then sees the committed FG unit and fails", async () => {
    const prefix = "fgrm-mig-d";
    const pair = await seedPair(holder, prefix);
    try {
      await holder.query("BEGIN");
      await holder.query(`SELECT id FROM "finish_goods" WHERE id = $1 FOR UPDATE`, [pair.fg]);

      let failure: { code?: string; constraint?: string } | undefined;
      const update = client.query(`UPDATE "raw_materials" SET unit_id = $2 WHERE id = $1`, [pair.rm, pair.kg])
        .catch((error: { code?: string; constraint?: string }) => { failure = error; });
      let waiting = 0;
      for (let attempt = 0; attempt < 250 && waiting === 0; attempt += 1) {
        const { rows } = await holder.query<{ waiting: number }>(
          `SELECT COUNT(*)::int AS waiting FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
        );
        waiting = rows[0]!.waiting;
        if (waiting === 0) await Bun.sleep(20);
      }
      await holder.query("COMMIT");
      await update;

      expect(waiting).toBeGreaterThan(0);
      expect(failure?.code).toBe("23514");
      expect(failure?.constraint).toBe(CONSTRAINT);
    } finally {
      await holder.query(`DELETE FROM "raw_materials" WHERE id = $1`, [pair.rm]);
      await holder.query(`DELETE FROM "finish_goods" WHERE id = $1`, [pair.fg]);
      await holder.query(`DELETE FROM "units" WHERE slug LIKE $1`, [`${prefix}-%`]);
    }
  });
});

describe("migration pre-check (P15)", () => {
  test("stops with the count when a pair breaks P11", async () => {
    const sql = await Bun.file(MIGRATION).text();
    const precheck = sql.slice(sql.indexOf(PRECHECK_START), sql.indexOf(PRECHECK_END));
    expect(precheck).toContain("DO $$");

    await inRolledBackTransaction(async () => {
      await client.query(precheck);
      const pair = await seedPair(client, "fgrm-mig-e");
      await client.query(`ALTER TABLE "raw_materials" DISABLE TRIGGER "fg_rm_pair_invariant_rm"`);
      await client.query(`UPDATE "raw_materials" SET unit_id = $2 WHERE id = $1`, [pair.rm, pair.kg]);
      await client.query(`ALTER TABLE "raw_materials" ENABLE TRIGGER "fg_rm_pair_invariant_rm"`);

      await client.query("SAVEPOINT precheck");
      let failure: { code?: string; message?: string } | undefined;
      try {
        await client.query(precheck);
      } catch (error) {
        failure = error as { code?: string; message?: string };
      }
      await client.query("ROLLBACK TO SAVEPOINT precheck");

      expect(failure?.code).toBe("23514");
      expect(failure?.message).toMatch(/^fg_rm_pair_invariant: \d+ FG\/RM pairs/);
    });
  });
});
