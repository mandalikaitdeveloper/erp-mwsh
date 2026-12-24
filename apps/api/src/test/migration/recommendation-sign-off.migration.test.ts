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
