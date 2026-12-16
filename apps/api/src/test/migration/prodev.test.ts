import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Runs on the real migrated tables. Every test works in one transaction and rolls it back (L021).
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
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
// Only a unique violation (23505) or a check violation (23514) counts as refused; any other error fails the test.
// When `constraint` is given, the violated constraint must have that name.
async function expectRefused(
  sql: string,
  code: "23505" | "23514",
  params: unknown[] = [],
  constraint?: string,
): Promise<void> {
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
  expect(refusedWith).toBe(code);
  if (constraint) expect(violated).toBe(constraint);
}

async function seedRawMaterial(id: string): Promise<void> {
  await client.query(`INSERT INTO "raw_materials" (id, slug, name) VALUES ($1::text, $1::text, $1::text)`, [id]);
}

async function seedGroup(id: string): Promise<void> {
  await client.query(
    `INSERT INTO "forecast_groups" (id, name, name_key, updated_at) VALUES ($1::text, $1::text, $1::text, now())`,
    [id],
  );
}

async function seedProjection(id: string, groupId: string, referenceGroupId: string): Promise<void> {
  await client.query(
    `INSERT INTO "prodev_projections"
       (id, forecast_group_id, reference_group_id, launch_month, launch_year, horizon, created_by, updated_at)
     VALUES ($1, $2, $3, 11, 2026, 6, 'actor@test.local', now())`,
    [id, groupId, referenceGroupId],
  );
}

// A row with a Projection is a Prodev Work Order: source = 'PRODEV' (forecast_discontinue D1 CHECK).
const INSERT_WORK_ORDER = `
  INSERT INTO "rm_work_orders" (rm_id, month, year, quantity, created_by, updated_at, source, prodev_projection_id)
  VALUES ($1, 11, 2026, 10, 'actor@test.local', now(),
    CASE WHEN $2::varchar IS NULL THEN 'GENERAL' ELSE 'PRODEV' END::"RMWorkOrderSource", $2)`;

describe("prodev_new_launching_tables migration", () => {
  test("allows one General and one Prodev Work Order for the same RM and month", async () => {
    await inRolledBackTransaction(async () => {
      await seedRawMaterial("rm-prodev-a");
      await seedGroup("grp-prodev-new");
      await seedGroup("grp-prodev-ref");
      await seedProjection("proj-a", "grp-prodev-new", "grp-prodev-ref");
      await client.query(INSERT_WORK_ORDER, ["rm-prodev-a", null]);
      await client.query(INSERT_WORK_ORDER, ["rm-prodev-a", "proj-a"]);
      const rows = await client.query(`SELECT 1 FROM "rm_work_orders" WHERE rm_id = 'rm-prodev-a'`);
      expect(rows.rowCount).toBe(2);
    });
  });

  test("refuses a second General Work Order for the same RM and month", async () => {
    await inRolledBackTransaction(async () => {
      await seedRawMaterial("rm-prodev-b");
      await client.query(INSERT_WORK_ORDER, ["rm-prodev-b", null]);
      await expectRefused(INSERT_WORK_ORDER, "23505", ["rm-prodev-b", null]);
    });
  });

  test("refuses a second Prodev Work Order for the same Projection, RM, and month", async () => {
    await inRolledBackTransaction(async () => {
      await seedRawMaterial("rm-prodev-c");
      await seedGroup("grp-prodev-new");
      await seedGroup("grp-prodev-ref");
      await seedProjection("proj-c", "grp-prodev-new", "grp-prodev-ref");
      await client.query(INSERT_WORK_ORDER, ["rm-prodev-c", "proj-c"]);
      await expectRefused(INSERT_WORK_ORDER, "23505", ["rm-prodev-c", "proj-c"]);
    });
  });

  test("keeps an existing Work Order row with a NULL prodev_projection_id", async () => {
    await inRolledBackTransaction(async () => {
      await seedRawMaterial("rm-prodev-d");
      await client.query(INSERT_WORK_ORDER, ["rm-prodev-d", null]);
      const rows = await client.query<{ quantity: string; status: string; prodev_projection_id: string | null }>(
        `SELECT quantity, status, prodev_projection_id FROM "rm_work_orders" WHERE rm_id = 'rm-prodev-d'`,
      );
      expect(rows.rows).toEqual([{ quantity: "10.00", status: "DRAFT", prodev_projection_id: null }]);
    });
  });

  test("refuses horizon 0 and 13", async () => {
    await inRolledBackTransaction(async () => {
      await seedGroup("grp-prodev-new");
      await seedGroup("grp-prodev-ref");
      const insertWithHorizon = `
        INSERT INTO "prodev_projections"
          (id, forecast_group_id, reference_group_id, launch_month, launch_year, horizon, created_by, updated_at)
        VALUES ('proj-h', 'grp-prodev-new', 'grp-prodev-ref', 11, 2026, $1, 'actor@test.local', now())`;
      await expectRefused(insertWithHorizon, "23514", [0]);
      await expectRefused(insertWithHorizon, "23514", [13]);
      await client.query(insertWithHorizon, [12]);
    });
  });

  test("refuses a launch month and launch year outside the range", async () => {
    await inRolledBackTransaction(async () => {
      await seedGroup("grp-prodev-new");
      await seedGroup("grp-prodev-ref");
      const insertLaunch = `
        INSERT INTO "prodev_projections"
          (id, forecast_group_id, reference_group_id, launch_month, launch_year, horizon, created_by, updated_at)
        VALUES ('proj-l', 'grp-prodev-new', 'grp-prodev-ref', $1, $2, 6, 'actor@test.local', now())`;
      await expectRefused(insertLaunch, "23514", [0, 2026]);
      await expectRefused(insertLaunch, "23514", [13, 2026]);
      await expectRefused(insertLaunch, "23514", [11, 1999]);
      await expectRefused(insertLaunch, "23514", [11, 2101]);
    });
  });

  test("names the three CHECK constraints and the two partial unique indexes", async () => {
    const checks = await client.query<{ conname: string }>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'prodev_projections'::regclass AND contype = 'c' ORDER BY conname`,
    );
    expect(checks.rows.map((row) => row.conname)).toEqual([
      "prodev_projections_horizon_check",
      "prodev_projections_launch_month_check",
      "prodev_projections_launch_year_check",
    ]);
    const indexes = await client.query<{ indexname: string; indexdef: string }>(
      `SELECT indexname, indexdef FROM pg_indexes
       WHERE schemaname = 'public' AND tablename = 'rm_work_orders'`,
    );
    const names = indexes.rows.map((row) => row.indexname);
    expect(names).not.toContain("rm_work_orders_rm_id_month_year_key");
    expect(indexes.rows.find((row) => row.indexname === "rm_work_orders_general_period_key")?.indexdef).toContain(
      "WHERE (source = 'GENERAL'",
    );
    expect(indexes.rows.find((row) => row.indexname === "rm_work_orders_prodev_period_key")?.indexdef).toContain(
      "WHERE (source = 'PRODEV'",
    );
  });

  test("keys the member table by id and keeps fg_id and item_id unique (S9 D01)", async () => {
    const pk = await client.query<{ attname: string }>(
      `SELECT a.attname FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
       WHERE i.indrelid = 'prodev_projection_members'::regclass AND i.indisprimary`,
    );
    expect(pk.rows.map((row) => row.attname)).toEqual(["id"]);
    const uniques = await client.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes
       WHERE schemaname = 'public' AND tablename = 'prodev_projection_members' AND indexname LIKE '%\\_key' ORDER BY indexname`,
    );
    expect(uniques.rows.map((row) => row.indexname)).toEqual([
      "prodev_projection_members_fg_id_key",
      "prodev_projection_members_item_id_key",
    ]);
  });

  test("refuses a Prodev Work Order with quantity 0 or -1, on insert and on update", async () => {
    await inRolledBackTransaction(async () => {
      await seedRawMaterial("rm-prodev-q");
      await seedGroup("grp-prodev-new");
      await seedGroup("grp-prodev-ref");
      await seedProjection("proj-q", "grp-prodev-new", "grp-prodev-ref");
      const insertWithQuantity = `
        INSERT INTO "rm_work_orders" (rm_id, month, year, quantity, created_by, updated_at, source, prodev_projection_id)
        VALUES ('rm-prodev-q', 11, 2026, $1, 'actor@test.local', now(), 'PRODEV', 'proj-q')`;
      await expectRefused(insertWithQuantity, "23514", [0], "rm_work_orders_prodev_quantity_positive");
      await expectRefused(insertWithQuantity, "23514", [-1], "rm_work_orders_prodev_quantity_positive");
      await client.query(insertWithQuantity, [5]);
      const updateQuantity = `UPDATE "rm_work_orders" SET quantity = $1 WHERE rm_id = 'rm-prodev-q'`;
      await expectRefused(updateQuantity, "23514", [0], "rm_work_orders_prodev_quantity_positive");
      await expectRefused(updateQuantity, "23514", [-1], "rm_work_orders_prodev_quantity_positive");
    });
  });

  test("keeps a General Work Order with quantity 0 unconstrained", async () => {
    await inRolledBackTransaction(async () => {
      await seedRawMaterial("rm-prodev-g");
      await client.query(
        `INSERT INTO "rm_work_orders" (rm_id, month, year, quantity, created_by, updated_at)
         VALUES ('rm-prodev-g', 11, 2026, 0, 'actor@test.local', now())`,
      );
      const rows = await client.query(`SELECT 1 FROM "rm_work_orders" WHERE rm_id = 'rm-prodev-g' AND quantity = 0`);
      expect(rows.rowCount).toBe(1);
    });
  });

  test("refuses a negative correction quantity and allows 0 and NULL", async () => {
    await inRolledBackTransaction(async () => {
      await seedRawMaterial("rm-prodev-k");
      await seedGroup("grp-prodev-new");
      await seedGroup("grp-prodev-ref");
      await seedProjection("proj-k", "grp-prodev-new", "grp-prodev-ref");
      const insertCorrection = `
        INSERT INTO "prodev_recommendation_corrections" (id, projection_id, rm_id, quantity, created_by, updated_at)
        VALUES ('corr-k', 'proj-k', 'rm-prodev-k', $1, 'actor@test.local', now())`;
      await expectRefused(insertCorrection, "23514", [-1], "prodev_recommendation_corrections_quantity_nonnegative");
      await client.query(insertCorrection, [0]);
      const updateCorrection = `UPDATE "prodev_recommendation_corrections" SET quantity = $1 WHERE id = 'corr-k'`;
      await expectRefused(updateCorrection, "23514", [-1], "prodev_recommendation_corrections_quantity_nonnegative");
      await client.query(updateCorrection, [null]);
    });
  });
});
