import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Client, DatabaseError } from "pg";
import { env } from "../../config/env.js";

// Contract of 20261124090000_recommendation_workflow (docs/modules/forecast/wo-signature/data.md → Workflow change).
// Run only this path (the preload skips shared DB/Redis resets for migration tests):
//   bun test src/test/migration/recommendation-workflow.migration.test.ts
// The test runs on the real migrated tables (L021). Every test opens a transaction and rolls it
// back, so no row stays. Foreign keys are off inside the transaction (replication role), so the
// fixtures need no parent rows; the CHECKs and unique indexes stay active.
const client = new Client({ connectionString: env.DATABASE_URL });

const CHECK_VIOLATION = "23514";
const UNIQUE_VIOLATION = "23505";

const sqlState = async (statement: string, params: unknown[] = []): Promise<string | null> => {
  await client.query("SAVEPOINT attempt");
  try {
    await client.query(statement, params);
    await client.query("RELEASE SAVEPOINT attempt");
    return null;
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT attempt");
    if (error instanceof DatabaseError) return error.code ?? null;
    throw error;
  }
};

type Scope = "RM_GROUP" | "PRODEV" | "DISCONTINUE";
type SignOffRow = {
  scope: Scope;
  role?: "MAKER" | "APPROVER";
  ended?: "REVOKED" | "REPLACED_STALE";
};

const unitColumns = (scope: Scope) => ({
  planningGroup: scope === "RM_GROUP" ? "FFO" : null,
  projectionId: scope === "PRODEV" ? "projection-1" : null,
});

// A row without `role` leaves the column default in place (an old row of the previous migration).
const insertSignOff = (row: SignOffRow) => {
  const unit = unitColumns(row.scope);
  const ended = row.ended !== undefined;
  return sqlState(
    `INSERT INTO "recommendation_sign_offs"
       ("id", "scope", "month", "year", "planning_group", "prodev_projection_id", "fingerprint",
        "signer_account_id", "signer_email", "signer_name", "ended_at", "ended_by", "end_reason", "role")
     VALUES (gen_random_uuid()::text, $1::"RecommendationSignOffScope", 11, 2026, $2::"RmPlanningGroup", $3, repeat('a', 64),
             'account-1', 'signer@example.com', 'Signer', $4::timestamp, $5, $6::"RecommendationSignOffEndReason",
             COALESCE($7::"RecommendationSignOffRole", 'MAKER'))`,
    [row.scope, unit.planningGroup, unit.projectionId, ended ? "2026-11-20 10:00:00" : null, ended ? "user@example.com" : null, row.ended ?? null, row.role ?? null],
  );
};

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

beforeEach(async () => {
  await client.query("BEGIN");
  await client.query("SET LOCAL session_replication_role = replica");
});

afterEach(async () => {
  await client.query("ROLLBACK");
});

const SCOPES: Scope[] = ["RM_GROUP", "PRODEV", "DISCONTINUE"];

describe("20261124090000_recommendation_workflow", () => {
  test("creates the named role CHECK constraint", async () => {
    const { rows } = await client.query<{ conname: string }>(
      `SELECT conname FROM pg_constraint
        WHERE contype = 'c' AND conrelid = 'recommendation_sign_offs'::regclass
          AND conname = 'recommendation_sign_offs_end_reason_role_check'`,
    );
    expect(rows).toHaveLength(1);
  });

  test("an old row without a role gets MAKER", async () => {
    // No "role" column in the INSERT: the column default applies, as for every row of the previous migration.
    await client.query(
      `INSERT INTO "recommendation_sign_offs"
         ("id", "scope", "month", "year", "planning_group", "fingerprint", "signer_account_id", "signer_email", "signer_name")
       VALUES (gen_random_uuid()::text, 'RM_GROUP', 11, 2026, 'FFO', repeat('a', 64), 'account-1', 'signer@example.com', 'Signer')`,
    );
    const { rows } = await client.query<{ role: string }>(`SELECT "role"::text AS role FROM "recommendation_sign_offs"`);
    expect(rows.map((row) => row.role)).toEqual(["MAKER"]);
  });

  describe.each(SCOPES)("%s: one active row per role", (scope) => {
    test("accepts one active MAKER row and one active APPROVER row of the same unit", async () => {
      expect(await insertSignOff({ scope, role: "MAKER" })).toBeNull();
      expect(await insertSignOff({ scope, role: "APPROVER" })).toBeNull();
    });

    test("rejects a second active MAKER row", async () => {
      expect(await insertSignOff({ scope, role: "MAKER" })).toBeNull();
      expect(await insertSignOff({ scope, role: "MAKER" })).toBe(UNIQUE_VIOLATION);
    });

    test("rejects a second active APPROVER row", async () => {
      expect(await insertSignOff({ scope, role: "APPROVER" })).toBeNull();
      expect(await insertSignOff({ scope, role: "APPROVER" })).toBe(UNIQUE_VIOLATION);
    });

    test("rejects a second active row that takes the default role", async () => {
      expect(await insertSignOff({ scope })).toBeNull();
      expect(await insertSignOff({ scope, role: "MAKER" })).toBe(UNIQUE_VIOLATION);
    });

    test("accepts an ended row next to an active row of the same role", async () => {
      expect(await insertSignOff({ scope, role: "MAKER" })).toBeNull();
      expect(await insertSignOff({ scope, role: "MAKER", ended: "REVOKED" })).toBeNull();
      expect(await insertSignOff({ scope, role: "APPROVER" })).toBeNull();
      expect(await insertSignOff({ scope, role: "APPROVER", ended: "REVOKED" })).toBeNull();
    });
  });

  describe("end_reason role CHECK", () => {
    test("accepts REPLACED_STALE on a MAKER row", async () => {
      expect(await insertSignOff({ scope: "RM_GROUP", role: "MAKER", ended: "REPLACED_STALE" })).toBeNull();
    });

    test("rejects REPLACED_STALE on an APPROVER row", async () => {
      expect(await insertSignOff({ scope: "RM_GROUP", role: "APPROVER", ended: "REPLACED_STALE" })).toBe(CHECK_VIOLATION);
    });

    test("accepts REVOKED on an APPROVER row", async () => {
      expect(await insertSignOff({ scope: "RM_GROUP", role: "APPROVER", ended: "REVOKED" })).toBeNull();
    });
  });

  describe("recommendation_release_settings", () => {
    // released_at is a UTC wall time (TIMESTAMP(3)). The migration runs in one transaction, so it
    // lies within a few minutes of the migration finish time; plain NOW() would drift by the zone offset.
    test("holds one row with id 1 and a released_at within a few minutes of the migration run (UTC)", async () => {
      const { rows } = await client.query<{ id: number; gap_seconds: number }>(
        `SELECT s.id, EXTRACT(EPOCH FROM (m.finished_at AT TIME ZONE 'UTC') - s.released_at)::float AS gap_seconds
           FROM "recommendation_release_settings" s
           CROSS JOIN _prisma_migrations m
          WHERE m.migration_name = '20261124090000_recommendation_workflow'`,
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]?.id).toBe(1);
      expect(Math.abs(rows[0]?.gap_seconds ?? Number.POSITIVE_INFINITY)).toBeLessThan(300);
    });

    test("rejects a second row with another id", async () => {
      expect(await sqlState(`INSERT INTO "recommendation_release_settings" ("id", "released_at") VALUES (2, NOW() AT TIME ZONE 'UTC')`)).toBe(
        CHECK_VIOLATION,
      );
    });

    test("rejects a second row with the same id", async () => {
      expect(await sqlState(`INSERT INTO "recommendation_release_settings" ("id", "released_at") VALUES (1, NOW() AT TIME ZONE 'UTC')`)).toBe(
        UNIQUE_VIOLATION,
      );
    });
  });
});
