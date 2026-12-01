import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Runs on the real migrated tables of 20261111160000_rm_planning_notes. Every test works in one
// transaction and rolls it back (L021). Rules: docs/modules/forecast/rm-notes/data.md.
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

type Refusal = "23505" | "23514";

// A failed statement aborts the transaction; a savepoint keeps the later statements usable.
async function expectRefused(sql: string, params: unknown[], code: Refusal, constraint: string): Promise<void> {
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
  expect(violated).toBe(constraint);
}

async function seedRawMaterial(id: string): Promise<void> {
  await client.query(`INSERT INTO "raw_materials" (id, slug, name) VALUES ($1::text, $1::text, $1::text)`, [id]);
}

async function expectRmDeleteRestricted(rmId: string, childTable: string, constraint: string): Promise<void> {
  const { rows } = await client.query<{ action: string }>(`
    SELECT confdeltype AS action FROM pg_constraint
    WHERE conrelid = $1::regclass AND confrelid = 'public.raw_materials'::regclass AND contype = 'f' AND conname = $2
  `, [childTable, constraint]);
  expect(rows).toEqual([{ action: "r" }]);
  await expect(client.query(`DELETE FROM "raw_materials" WHERE id = $1`, [rmId])).rejects.toMatchObject({
    code: expect.stringMatching(/^(23001|23503)$/), constraint,
  });
}

const INSERT_NOTE = `
  INSERT INTO "rm_planning_notes" (id, rm_id, month, year, note, created_by, updated_by, updated_at)
  VALUES (gen_random_uuid()::text, $1, $2, $3, $4, 'actor@test.local', 'actor@test.local', now())`;

const INSERT_REVISION = `
  INSERT INTO "rm_planning_note_revisions" (id, rm_id, month, year, note_before, note_after, version_after, changed_by)
  VALUES (gen_random_uuid()::text, $1, $2, $3, $4, $5, 1, 'actor@test.local')`;

describe("20261111160000_rm_planning_notes: rm_planning_notes", () => {
  test("accepts one note per RM and month and refuses a second (BR1)", async () => {
    await inRolledBackTransaction(async () => {
      await seedRawMaterial("rm-note-unique");
      await client.query(INSERT_NOTE, ["rm-note-unique", 11, 2026, "Order maju"]);
      await client.query(INSERT_NOTE, ["rm-note-unique", 12, 2026, "Bulan lain"]);
      await expectRefused(INSERT_NOTE, ["rm-note-unique", 11, 2026, "Kedua"], "23505", "rm_planning_notes_rm_id_month_year_key");
    });
  });

  test("refuses month, year, and blank note out of range (BR2, BR9)", async () => {
    await inRolledBackTransaction(async () => {
      await seedRawMaterial("rm-note-check");
      await expectRefused(INSERT_NOTE, ["rm-note-check", 13, 2026, "a"], "23514", "rm_planning_notes_month_check");
      await expectRefused(INSERT_NOTE, ["rm-note-check", 0, 2026, "a"], "23514", "rm_planning_notes_month_check");
      await expectRefused(INSERT_NOTE, ["rm-note-check", 11, 1999, "a"], "23514", "rm_planning_notes_year_check");
      await expectRefused(INSERT_NOTE, ["rm-note-check", 11, 2101, "a"], "23514", "rm_planning_notes_year_check");
      await expectRefused(INSERT_NOTE, ["rm-note-check", 11, 2026, " \n\t "], "23514", "rm_planning_notes_note_check");
      await expectRefused(INSERT_NOTE, ["rm-note-check", 11, 2026, ""], "23514", "rm_planning_notes_note_check");
    });
  });

  test("an RM with a note or a revision cannot be deleted (D11, Restrict)", async () => {
    await inRolledBackTransaction(async () => {
      await seedRawMaterial("rm-note-restrict");
      await client.query(INSERT_NOTE, ["rm-note-restrict", 11, 2026, "a"]);
      await expectRmDeleteRestricted("rm-note-restrict", "public.rm_planning_notes", "rm_planning_notes_rm_id_fkey");
    });
    await inRolledBackTransaction(async () => {
      await seedRawMaterial("rm-note-restrict-rev");
      await client.query(INSERT_REVISION, ["rm-note-restrict-rev", 11, 2026, null, "a"]);
      await expectRmDeleteRestricted("rm-note-restrict-rev", "public.rm_planning_note_revisions", "rm_planning_note_revisions_rm_id_fkey");
    });
  });
});

describe("20261111160000_rm_planning_notes: rm_planning_note_revisions", () => {
  test("accepts create, change, and clear rows; refuses a row with both texts null (BR4)", async () => {
    await inRolledBackTransaction(async () => {
      await seedRawMaterial("rm-note-revision");
      await client.query(INSERT_REVISION, ["rm-note-revision", 11, 2026, null, "a"]);
      await client.query(INSERT_REVISION, ["rm-note-revision", 11, 2026, "a", "b"]);
      await client.query(INSERT_REVISION, ["rm-note-revision", 11, 2026, "b", null]);
      await expectRefused(INSERT_REVISION, ["rm-note-revision", 11, 2026, null, null], "23514", "rm_planning_note_revisions_text_check");
      await expectRefused(INSERT_REVISION, ["rm-note-revision", 13, 2026, null, "a"], "23514", "rm_planning_note_revisions_month_check");
      await expectRefused(INSERT_REVISION, ["rm-note-revision", 11, 1999, null, "a"], "23514", "rm_planning_note_revisions_year_check");
    });
  });

  test("has the history indexes", async () => {
    const { rows } = await client.query<{ indexname: string; indexdef: string }>(
      `SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'rm_planning_note_revisions' ORDER BY indexname`,
    );
    const byName = Object.fromEntries(rows.map((row) => [row.indexname, row.indexdef]));
    // 20261112130000_rm_note_revision_seq replaced (rm_id, changed_at DESC) with the seq tie-breaker (L140).
    expect(byName.rm_planning_note_revisions_rm_id_changed_at_idx).toBeUndefined();
    expect(byName.rm_planning_note_revisions_rm_id_changed_at_seq_idx).toContain("(rm_id, changed_at DESC, seq DESC)");
    expect(byName.rm_planning_note_revisions_rm_id_year_month_idx).toContain("(rm_id, year, month)");
  });
});

describe("20261112130000_rm_note_revision_seq: revision insert order (L140)", () => {
  test("gives each new revision a higher seq, also inside one changed_at millisecond", async () => {
    await inRolledBackTransaction(async () => {
      await seedRawMaterial("rm-note-seq");
      // One transaction: now() is the same for both rows, so changed_at ties.
      await client.query(INSERT_REVISION, ["rm-note-seq", 11, 2026, null, "A"]);
      await client.query(INSERT_REVISION, ["rm-note-seq", 11, 2026, "A", "B"]);

      const rows = await client.query<{ note_after: string; seq: number }>(
        `SELECT note_after, seq FROM "rm_planning_note_revisions" WHERE rm_id = 'rm-note-seq' ORDER BY changed_at DESC, seq DESC`,
      );
      expect(rows.rows.map((row) => row.note_after)).toEqual(["B", "A"]);
      expect(rows.rows[0]!.seq).toBeGreaterThan(rows.rows[1]!.seq);
    });
  });
});
