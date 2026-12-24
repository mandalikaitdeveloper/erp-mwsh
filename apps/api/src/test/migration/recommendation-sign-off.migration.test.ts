import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Client, DatabaseError } from "pg";
import { env } from "../../config/env.js";

// Contract of 20261123170808_recommendation_sign_off (docs/modules/forecast/wo-signature/data.md).
// Run only this path (the preload skips shared DB/Redis resets for migration tests):
//   bun test src/test/migration/recommendation-sign-off.migration.test.ts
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

type SignOffRow = {
  scope: "RM_GROUP" | "PRODEV" | "DISCONTINUE";
  planningGroup?: string | null;
  projectionId?: string | null;
  month?: number;
  year?: number;
  endedAt?: string | null;
  endedBy?: string | null;
  endReason?: string | null;
};

const insertSignOff = (row: SignOffRow) =>
  sqlState(
    `INSERT INTO "recommendation_sign_offs"
       ("id", "scope", "month", "year", "planning_group", "prodev_projection_id", "fingerprint",
        "signer_account_id", "signer_email", "signer_name", "ended_at", "ended_by", "end_reason")
     VALUES (gen_random_uuid()::text, $1::"RecommendationSignOffScope", $2, $3, $4::"RmPlanningGroup", $5, repeat('a', 64),
             'account-1', 'signer@example.com', 'Signer', $6::timestamp, $7, $8::"RecommendationSignOffEndReason")`,
    [
      row.scope,
      row.month ?? 11,
      row.year ?? 2026,
      row.planningGroup ?? null,
      row.projectionId ?? null,
      row.endedAt ?? null,
      row.endedBy ?? null,
      row.endReason ?? null,
    ],
  );

const insertWorkOrder = (status: "DRAFT" | "APPROVED", snapshot: { signatureId: string | null; name: string | null }) =>
  sqlState(
    `INSERT INTO "rm_work_orders"
       ("rm_id", "month", "year", "quantity", "status", "approved_signature_id", "approved_by_name", "created_by", "updated_at")
     VALUES ('rm-signoff-test', 11, 2026, 1, $1::"RMWorkOrderStatus", $2, $3, 'tester@example.com', CURRENT_TIMESTAMP)`,
    [status, snapshot.signatureId, snapshot.name],
  );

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

describe("20261123170808_recommendation_sign_off", () => {
  test("creates the named CHECK constraints", async () => {
    const { rows } = await client.query<{ conname: string }>(
      `SELECT conname FROM pg_constraint
        WHERE contype = 'c' AND conrelid IN ('recommendation_sign_offs'::regclass, 'rm_work_orders'::regclass)
          AND conname LIKE ANY (ARRAY['recommendation_sign_offs_%', 'rm_work_orders_approval_%'])
        ORDER BY conname`,
    );
    // Recommendation approval migration B adds the end note, empty confirmation, and maker link CHECKs.
    expect(rows.map((row) => row.conname)).toEqual([
      "recommendation_sign_offs_empty_confirmation_check",
      "recommendation_sign_offs_end_check",
      "recommendation_sign_offs_end_note_check",
      "recommendation_sign_offs_end_reason_role_check",
      "recommendation_sign_offs_maker_link_check",
      "recommendation_sign_offs_month_check",
      "recommendation_sign_offs_scope_shape_check",
      "recommendation_sign_offs_year_check",
      "rm_work_orders_approval_snapshot_check",
    ]);
  });

  describe("scope shape CHECK", () => {
    test("accepts one valid row per scope", async () => {
      expect(await insertSignOff({ scope: "RM_GROUP", planningGroup: "FFO" })).toBeNull();
      expect(await insertSignOff({ scope: "PRODEV", projectionId: "projection-1" })).toBeNull();
      expect(await insertSignOff({ scope: "DISCONTINUE" })).toBeNull();
    });

    test("rejects RM_GROUP without planning_group", async () => {
      expect(await insertSignOff({ scope: "RM_GROUP" })).toBe(CHECK_VIOLATION);
    });

    test("rejects RM_GROUP with a Projection", async () => {
      expect(await insertSignOff({ scope: "RM_GROUP", planningGroup: "FFO", projectionId: "projection-1" })).toBe(
        CHECK_VIOLATION,
      );
    });

    test("rejects PRODEV without a Projection", async () => {
      expect(await insertSignOff({ scope: "PRODEV" })).toBe(CHECK_VIOLATION);
    });

    test("rejects PRODEV with a planning_group", async () => {
      expect(await insertSignOff({ scope: "PRODEV", projectionId: "projection-1", planningGroup: "FFO" })).toBe(
        CHECK_VIOLATION,
      );
    });

    test("rejects DISCONTINUE with a planning_group or a Projection", async () => {
      expect(await insertSignOff({ scope: "DISCONTINUE", planningGroup: "FFO" })).toBe(CHECK_VIOLATION);
      expect(await insertSignOff({ scope: "DISCONTINUE", projectionId: "projection-1" })).toBe(CHECK_VIOLATION);
    });
  });

  describe("end CHECK", () => {
    const ended = { endedAt: "2026-11-20 10:00:00", endedBy: "user@example.com", endReason: "REVOKED" };

    test("accepts all three end columns null or all set", async () => {
      expect(await insertSignOff({ scope: "DISCONTINUE" })).toBeNull();
      expect(await insertSignOff({ scope: "DISCONTINUE", ...ended })).toBeNull();
    });

    test("rejects a partly set end", async () => {
      expect(await insertSignOff({ scope: "DISCONTINUE", ...ended, endedAt: null })).toBe(CHECK_VIOLATION);
      expect(await insertSignOff({ scope: "DISCONTINUE", ...ended, endedBy: null })).toBe(CHECK_VIOLATION);
      expect(await insertSignOff({ scope: "DISCONTINUE", ...ended, endReason: null })).toBe(CHECK_VIOLATION);
    });
  });

  describe("month and year CHECKs", () => {
    test("rejects month 0 and month 13", async () => {
      expect(await insertSignOff({ scope: "DISCONTINUE", month: 0 })).toBe(CHECK_VIOLATION);
      expect(await insertSignOff({ scope: "DISCONTINUE", month: 13 })).toBe(CHECK_VIOLATION);
    });

    test("rejects year 1999 and year 2101", async () => {
      expect(await insertSignOff({ scope: "DISCONTINUE", year: 1999 })).toBe(CHECK_VIOLATION);
      expect(await insertSignOff({ scope: "DISCONTINUE", year: 2101 })).toBe(CHECK_VIOLATION);
    });

    test("accepts the range limits", async () => {
      expect(await insertSignOff({ scope: "DISCONTINUE", month: 1, year: 2000 })).toBeNull();
      expect(await insertSignOff({ scope: "DISCONTINUE", month: 12, year: 2100 })).toBeNull();
    });
  });

  describe("one active row per unit", () => {
    const ended = { endedAt: "2026-11-20 10:00:00", endedBy: "user@example.com", endReason: "REPLACED_STALE" };

    test("RM_GROUP rejects a second active row of the same group, month, and year", async () => {
      expect(await insertSignOff({ scope: "RM_GROUP", planningGroup: "FFO" })).toBeNull();
      expect(await insertSignOff({ scope: "RM_GROUP", planningGroup: "FFO" })).toBe(UNIQUE_VIOLATION);
    });

    test("RM_GROUP allows an ended row and another group or month next to an active row", async () => {
      expect(await insertSignOff({ scope: "RM_GROUP", planningGroup: "FFO" })).toBeNull();
      expect(await insertSignOff({ scope: "RM_GROUP", planningGroup: "FFO", ...ended })).toBeNull();
      expect(await insertSignOff({ scope: "RM_GROUP", planningGroup: "TESTER" })).toBeNull();
      expect(await insertSignOff({ scope: "RM_GROUP", planningGroup: "FFO", month: 12 })).toBeNull();
    });

    test("PRODEV rejects a second active row of the same Projection, month, and year", async () => {
      expect(await insertSignOff({ scope: "PRODEV", projectionId: "projection-1" })).toBeNull();
      expect(await insertSignOff({ scope: "PRODEV", projectionId: "projection-1" })).toBe(UNIQUE_VIOLATION);
    });

    test("PRODEV allows an ended row and another Projection next to an active row", async () => {
      expect(await insertSignOff({ scope: "PRODEV", projectionId: "projection-1" })).toBeNull();
      expect(await insertSignOff({ scope: "PRODEV", projectionId: "projection-1", ...ended })).toBeNull();
      expect(await insertSignOff({ scope: "PRODEV", projectionId: "projection-2" })).toBeNull();
    });

    test("DISCONTINUE rejects a second active row of the same month and year", async () => {
      expect(await insertSignOff({ scope: "DISCONTINUE" })).toBeNull();
      expect(await insertSignOff({ scope: "DISCONTINUE" })).toBe(UNIQUE_VIOLATION);
    });

    test("DISCONTINUE allows an ended row and another month next to an active row", async () => {
      expect(await insertSignOff({ scope: "DISCONTINUE" })).toBeNull();
      expect(await insertSignOff({ scope: "DISCONTINUE", ...ended })).toBeNull();
      expect(await insertSignOff({ scope: "DISCONTINUE", month: 12 })).toBeNull();
    });
  });

  describe("rm_work_orders_approval_snapshot_check", () => {
    test("rejects a DRAFT Work Order with a signature id or a name", async () => {
      expect(await insertWorkOrder("DRAFT", { signatureId: "signature-1", name: null })).toBe(CHECK_VIOLATION);
      expect(await insertWorkOrder("DRAFT", { signatureId: null, name: "Approver" })).toBe(CHECK_VIOLATION);
      expect(await insertWorkOrder("DRAFT", { signatureId: "signature-1", name: "Approver" })).toBe(CHECK_VIOLATION);
    });

    test("accepts a DRAFT Work Order without a snapshot", async () => {
      expect(await insertWorkOrder("DRAFT", { signatureId: null, name: null })).toBeNull();
    });

    test("accepts an APPROVED Work Order without a snapshot (old rows)", async () => {
      expect(await insertWorkOrder("APPROVED", { signatureId: null, name: null })).toBeNull();
    });

    test("accepts an APPROVED Work Order with a snapshot", async () => {
      expect(await insertWorkOrder("APPROVED", { signatureId: "signature-1", name: "Approver" })).toBeNull();
    });
  });
});

// Migration B of the recommendation approval: a CHECK whose test reads a nullable column must give FALSE, never UNKNOWN,
// for a row that breaks the rule. PostgreSQL accepts a row when the CHECK gives UNKNOWN (plan review r28, P1-R28-F4).
describe("20261230000100_recommendation_approval NULL cases", () => {
  const insertWithNote = (end: { reason: string | null; note: string | null }) =>
    sqlState(
      `INSERT INTO "recommendation_sign_offs"
         ("id", "scope", "month", "year", "planning_group", "fingerprint", "signer_account_id", "signer_email", "signer_name",
          "ended_at", "ended_by", "end_reason", "end_note")
       VALUES (gen_random_uuid()::text, 'RM_GROUP', 11, 2026, 'FFO', repeat('a', 64), 'account-1', 'signer@example.com', 'Signer',
               CASE WHEN $1::text IS NULL THEN NULL ELSE CURRENT_TIMESTAMP END, CASE WHEN $1::text IS NULL THEN NULL ELSE 'ender@example.com' END,
               $1::"RecommendationSignOffEndReason", $2)`,
      [end.reason, end.note],
    );

  const insertChange = (unit: { scope: string | null; group: string | null; projectionId: string | null }) =>
    sqlState(
      `INSERT INTO "rm_work_order_changes"
         ("id", "rm_id", "month", "year", "type", "after", "created_by", "unit_scope", "unit_planning_group", "unit_prodev_projection_id")
       VALUES (gen_random_uuid()::text, 'rm-signoff-test', 11, 2026, 'CREATED', '{}', 'tester@example.com',
               $1::"RecommendationSignOffScope", $2::"RmPlanningGroup", $3)`,
      [unit.scope, unit.group, unit.projectionId],
    );

  describe("recommendation_sign_offs_end_note_check", () => {
    test("refuses an end note without an end reason (NULL, 'abc')", async () => {
      expect(await insertWithNote({ reason: null, note: "abc" })).toBe(CHECK_VIOLATION);
    });

    test("accepts an active row without a note and a REJECTED row with a note", async () => {
      expect(await insertWithNote({ reason: null, note: null })).toBeNull();
      expect(await insertWithNote({ reason: "REJECTED", note: "abc" })).toBeNull();
    });
  });

  describe("rm_work_order_changes_unit_shape_check", () => {
    test("refuses a planning group or a Projection without a unit scope", async () => {
      expect(await insertChange({ scope: null, group: "FFO", projectionId: null })).toBe(CHECK_VIOLATION);
      expect(await insertChange({ scope: null, group: null, projectionId: "projection-1" })).toBe(CHECK_VIOLATION);
    });

    test("accepts a row without a unit and a row with a full unit", async () => {
      expect(await insertChange({ scope: null, group: null, projectionId: null })).toBeNull();
      expect(await insertChange({ scope: "RM_GROUP", group: "FFO", projectionId: null })).toBeNull();
    });
  });
});

// Migration B opens and commits its own transaction (data.md → Migration notes 2; precedent 20261210090100). The real file
// runs on a scratch schema shaped as before B, on its own connection, with no transaction of this harness around it.
// The shared client above stays out of it. Migration A stays without a wrapper: ALTER TYPE ... ADD VALUE commits first.
describe("20261230000100_recommendation_approval is one transaction", () => {
  const SCHEMA = "test_recommendation_approval_b_transaction";
  const MIGRATION_B = new URL("../../../prisma/migrations/20261230000100_recommendation_approval/migration.sql", import.meta.url);
  const MIGRATION_A = new URL("../../../prisma/migrations/20261230000000_recommendation_enums/migration.sql", import.meta.url);
  // The columns that B adds to tables that exist before it, and the objects that B creates.
  const B_COLUMNS: Record<string, string[]> = {
    rm_work_orders: ["priority"],
    recommendation_sign_offs: ["seq", "end_note", "is_empty_confirmation", "maker_sign_off_id"],
    rm_work_order_changes: ["unit_scope", "unit_planning_group", "unit_prodev_projection_id"],
    recommendation_release_settings: ["approval_released_at"],
    po_work_order_allocations: ["recommendation_sign_off_id", "work_order_priority"],
  };
  const B_TABLES = ["recommendation_legacy_units", "recommendation_unit_events", "recommendation_action_requests"];
  const B_TYPES = ["RMWorkOrderPriority", "RecommendationUnitEventType"];
  const OLD_ROLE_CHECK = "CHECK (end_reason IS DISTINCT FROM 'REPLACED_STALE' OR role = 'MAKER')";
  const scratch = new Client({ connectionString: env.DATABASE_URL });
  let migrationSql = "";

  const statementsOf = (text: string): string[] =>
    text.replace(/--.*$/gm, "").split(";").map((statement) => statement.replace(/\s+/g, " ").trim()).filter((statement) => statement.length > 0);

  /** A connection whose search_path starts at the scratch schema, as `prisma migrate deploy` would see the database before B. */
  const runnerClient = async (): Promise<Client> => {
    const runner = new Client({ connectionString: env.DATABASE_URL });
    await runner.connect();
    await runner.query(`SET search_path TO "${SCHEMA}", public`);
    return runner;
  };

  /** The objects of B in the scratch schema, by name. */
  const factsOfB = async () => {
    const columns = await scratch.query<{ table_name: string; column_name: string }>(
      `SELECT table_name, column_name FROM information_schema.columns
        WHERE table_schema = $1 AND table_name = ANY($2) AND column_name = ANY($3) ORDER BY table_name, column_name`,
      [SCHEMA, Object.keys(B_COLUMNS), Object.values(B_COLUMNS).flat()],
    );
    const relations = await scratch.query<{ relname: string }>(
      `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = $1 AND c.relname = ANY($2) ORDER BY c.relname`,
      [SCHEMA, [...B_TABLES, "recommendation_sign_offs_seq_seq"]],
    );
    const types = await scratch.query<{ typname: string }>(
      `SELECT t.typname FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = $1 AND t.typname = ANY($2) ORDER BY t.typname`,
      [SCHEMA, B_TYPES],
    );
    const roleCheck = await scratch.query<{ definition: string }>(
      `SELECT pg_get_constraintdef(c.oid) AS definition FROM pg_constraint c
        WHERE c.conrelid = $1::regclass AND c.conname = 'recommendation_sign_offs_end_reason_role_check'`,
      [`"${SCHEMA}"."recommendation_sign_offs"`],
    );
    return {
      columns: columns.rows.map((row) => `${row.table_name}.${row.column_name}`).sort(),
      relations: relations.rows.map((row) => row.relname).sort(),
      types: types.rows.map((row) => row.typname).sort(),
      roleCheck: roleCheck.rows[0]?.definition ?? null,
    };
  };

  /** Copies of the tables that B reads or changes, without the parts that B adds; the role CHECK gets its text from before B. */
  const buildBeforeB = async () => {
    await scratch.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await scratch.query(`CREATE SCHEMA "${SCHEMA}"`);
    for (const table of [...Object.keys(B_COLUMNS), "prodev_projections"]) {
      await scratch.query(`CREATE TABLE "${SCHEMA}"."${table}" (LIKE public."${table}" INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
    }
    // DROP COLUMN takes the CHECKs and the indexes on the column with it.
    for (const [table, columns] of Object.entries(B_COLUMNS)) {
      for (const column of columns) await scratch.query(`ALTER TABLE "${SCHEMA}"."${table}" DROP COLUMN IF EXISTS "${column}"`);
    }
    await scratch.query(`ALTER TABLE "${SCHEMA}"."recommendation_sign_offs" DROP CONSTRAINT IF EXISTS "recommendation_sign_offs_end_reason_role_check"`);
    await scratch.query(`ALTER TABLE "${SCHEMA}"."recommendation_sign_offs" ADD CONSTRAINT "recommendation_sign_offs_end_reason_role_check" ${OLD_ROLE_CHECK}`);
  };

  beforeAll(async () => {
    if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("the migration B transaction test needs a _test database");
    await scratch.connect();
    migrationSql = await Bun.file(MIGRATION_B).text();
    await buildBeforeB();
  });

  afterAll(async () => {
    await scratch.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await scratch.end();
  });

  test("B opens with BEGIN and ends with COMMIT; A has no wrapper", async () => {
    const statements = statementsOf(migrationSql);
    expect(statements[0]).toBe("BEGIN");
    expect(statements.at(-1)).toBe("COMMIT");
    expect(statements.filter((statement) => /^(BEGIN|COMMIT|ROLLBACK)$/i.test(statement))).toEqual(["BEGIN", "COMMIT"]);
    expect(statementsOf(await Bun.file(MIGRATION_A).text()).filter((statement) => /^(BEGIN|COMMIT)$/i.test(statement))).toEqual([]);
  });

  test("a failure at the end of B leaves none of its changes", async () => {
    const before = await factsOfB();
    expect(before).toMatchObject({ columns: [], relations: [], types: [] });
    // PostgreSQL prints the role CHECK with casts: the text from before B names REPLACED_STALE and not REJECTED.
    expect(before.roleCheck).toContain("REPLACED_STALE");
    expect(before.roleCheck).not.toContain("REJECTED");
    const commitAt = migrationSql.lastIndexOf("COMMIT;");
    expect(commitAt).toBeGreaterThan(0);
    // The last statement before COMMIT fails: every earlier statement of B already ran in the open transaction.
    const failingSql = `${migrationSql.slice(0, commitAt)}SELECT 1 / 0;\n${migrationSql.slice(commitAt)}`;
    const runner = await runnerClient();

    const failure = await runner.query(failingSql).then(() => null, (error: unknown) => (error instanceof DatabaseError ? error.code : String(error)));
    // The run ends as a failed deploy ends: the connection closes, and PostgreSQL rolls back the open transaction.
    await runner.end();

    expect(failure).toBe("22012");
    expect(await factsOfB()).toEqual(before);
  });

  test("the same file without the failure commits every change of B", async () => {
    const runner = await runnerClient();
    try {
      await runner.query(migrationSql);
    } finally {
      await runner.end();
    }

    const after = await factsOfB();
    expect(after.columns).toEqual(Object.entries(B_COLUMNS).flatMap(([table, columns]) => columns.map((column) => `${table}.${column}`)).sort());
    expect(after.relations).toEqual([...B_TABLES, "recommendation_sign_offs_seq_seq"].sort());
    expect(after.types).toEqual([...B_TYPES].sort());
    expect(after.roleCheck).toContain("REJECTED");
  });
});
