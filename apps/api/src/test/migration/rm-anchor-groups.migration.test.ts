import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Run only this path (the preload skips shared DB/Redis resets for migration tests):
//   bun test src/test/migration/rm-anchor-groups.migration.test.ts
// Fixtures live only in a uniquely named schema; public tables are never touched.
const MIGRATION = new URL(
  "../../../prisma/migrations/20261021050812_rm_anchor_groups/migration.sql",
  import.meta.url,
);

const SAFETY_MIGRATION = new URL(
  "../../../prisma/migrations/20261021135215_rm_anchor_group_safety/migration.sql",
  import.meta.url,
);

const REFERENCE_MIGRATION = new URL(
  "../../../prisma/migrations/20261021161122_rm_anchor_group_reference/migration.sql",
  import.meta.url,
);

const schemaName = `test_rm_anchor_groups_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

async function insertGroup(name: string, unitsPerPack = 100, stockPerUnit = "0.357142857"): Promise<number> {
  const res = await client.query<{ id: number }>(
    `INSERT INTO "rm_anchor_groups" ("name", "anchor_unit_label", "units_per_pack", "stock_per_anchor_unit", "updated_at")
     VALUES ($1, 'lembar', $2, $3, CURRENT_TIMESTAMP) RETURNING id`,
    [name, unitsPerPack, stockPerUnit],
  );
  return res.rows[0]!.id;
}

async function insertGroupWithSafety(name: string, safety: string): Promise<number> {
  const res = await client.query<{ id: number }>(
    `INSERT INTO "rm_anchor_groups" ("name", "anchor_unit_label", "units_per_pack", "stock_per_anchor_unit", "safety_percentage", "updated_at")
     VALUES ($1, 'lembar', 100, '0.357142857', $2, CURRENT_TIMESTAMP) RETURNING id`,
    [name, safety],
  );
  return res.rows[0]!.id;
}

function insertItem(groupId: number, rmId: string, role: string, yieldPerUnit: string | null) {
  return client.query(
    `INSERT INTO "rm_anchor_group_items" ("group_id", "rm_id", "role", "yield_per_anchor_unit", "updated_at")
     VALUES ($1, $2, $3::"RmAnchorRole", $4, CURRENT_TIMESTAMP)`,
    [groupId, rmId, role, yieldPerUnit],
  );
}

async function expectConstraint(promise: Promise<unknown>, constraint: string) {
  await expect(promise).rejects.toMatchObject({ constraint });
}

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  await client.query(`SET search_path TO "${schemaName}", public`);
  // Stand-ins for the objects the migration alters or references.
  await client.query(`
    CREATE TYPE "RmPlanningGroup" AS ENUM ('FFO', 'FP_IMPORT', 'FP_LOCAL');
    CREATE TABLE "raw_materials" ("id" VARCHAR(36) PRIMARY KEY);
    INSERT INTO "raw_materials" VALUES ('rm-1'), ('rm-2'), ('rm-3'), ('rm-4'), ('rm-5'), ('rm-6'), ('rm-7');
  `);
  await client.query(await Bun.file(MIGRATION).text());
  await client.query(await Bun.file(SAFETY_MIGRATION).text());
  // Legacy rows exist before the reference migration so the backfill has data to convert.
  await insertGroup("legacy-fraction", 100, "0.357142857");
  await insertGroup("legacy-max", 100000, "1000000");
  await client.query(await Bun.file(REFERENCE_MIGRATION).text());
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  await client.end();
});

describe("20261021050812_rm_anchor_groups", () => {
  it("adds TESTER to the planning group enum", async () => {
    const res = await client.query<{ enumlabel: string }>(
      `SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
       JOIN pg_namespace n ON n.oid = t.typnamespace
       WHERE t.typname = 'RmPlanningGroup' AND n.nspname = $1 ORDER BY e.enumsortorder`,
      [schemaName],
    );
    expect(res.rows.map((r) => r.enumlabel)).toEqual(["FFO", "FP_IMPORT", "FP_LOCAL", "TESTER"]);
  });

  describe("rm_anchor_groups checks", () => {
    it("accepts the bounds of units_per_pack and stock_per_anchor_unit", async () => {
      await insertGroup("bound-low", 1, "0.000000001");
      await insertGroup("bound-high", 100000, "1000000");
    });

    it("rejects units_per_pack outside 1..100000", async () => {
      await expectConstraint(insertGroup("pack-0", 0), "rm_anchor_groups_units_per_pack_check");
      await expectConstraint(insertGroup("pack-high", 100001), "rm_anchor_groups_units_per_pack_check");
    });

    it("rejects stock_per_anchor_unit at or below 0 and above 1000000", async () => {
      await expectConstraint(insertGroup("stock-0", 100, "0"), "rm_anchor_groups_stock_per_anchor_unit_check");
      await expectConstraint(insertGroup("stock-neg", 100, "-1"), "rm_anchor_groups_stock_per_anchor_unit_check");
      await expectConstraint(insertGroup("stock-high", 100, "1000000.000000001"), "rm_anchor_groups_stock_per_anchor_unit_check");
    });

    it("rejects a duplicate group name", async () => {
      await insertGroup("dup-name");
      await expectConstraint(insertGroup("dup-name"), "rm_anchor_groups_name_key");
    });
  });

  describe("20261021135215_rm_anchor_group_safety", () => {
    it("defaults safety_percentage to 25 when omitted", async () => {
      const id = await insertGroup("safety-default");
      const res = await client.query<{ safety_percentage: string }>(
        `SELECT "safety_percentage" FROM "rm_anchor_groups" WHERE id = $1`,
        [id],
      );
      expect(Number(res.rows[0]!.safety_percentage)).toBe(25);
    });

    it("accepts safety_percentage 0 and 200", async () => {
      await insertGroupWithSafety("safety-low", "0");
      await insertGroupWithSafety("safety-high", "200");
    });

    it("rejects safety_percentage above 200 and below 0", async () => {
      const check = "rm_anchor_groups_safety_percentage_check";
      await expectConstraint(insertGroupWithSafety("safety-201", "201"), check);
      await expectConstraint(insertGroupWithSafety("safety-neg", "-1"), check);
    });
  });

  describe("20261021161122_rm_anchor_group_reference", () => {
    async function reference(name: string) {
      const res = await client.query<{
        reference_packs: number;
        reference_stock_quantity: string;
        minimum_order_packs: number | null;
      }>(`SELECT * FROM "rm_anchor_groups" WHERE name = $1`, [name]);
      return res.rows[0]!;
    }

    async function insertReference(name: string, packs: number, stock: string, minimum: number | null) {
      await client.query(
        `INSERT INTO "rm_anchor_groups"
           ("name", "anchor_unit_label", "units_per_pack", "stock_per_anchor_unit", "reference_packs", "reference_stock_quantity", "minimum_order_packs", "updated_at")
         VALUES ($1, 'lembar', 100, '1', $2, $3, $4, CURRENT_TIMESTAMP)`,
        [name, packs, stock, minimum],
      );
    }

    it("backfills 0.357142857 x 100 exactly and divides back without loss", async () => {
      const row = await reference("legacy-fraction");
      expect(row.reference_packs).toBe(1);
      expect(row.reference_stock_quantity).toBe("35.714285700");
      expect(row.minimum_order_packs).toBeNull();
      const back = await client.query<{ value: string }>(
        `SELECT round("reference_stock_quantity" / ("reference_packs" * "units_per_pack"), 9)::text AS value
         FROM "rm_anchor_groups" WHERE name = 'legacy-fraction'`,
      );
      expect(back.rows[0]!.value).toBe("0.357142857");
    });

    it("backfills the maximum legal old value 1000000 x 100000", async () => {
      const row = await reference("legacy-max");
      expect(row.reference_stock_quantity).toBe("100000000000.000000000");
    });

    it("defaults a new group to 1 pack = 1 stock unit with no minimum order", async () => {
      await insertGroup("reference-default");
      const row = await reference("reference-default");
      expect(row.reference_packs).toBe(1);
      expect(Number(row.reference_stock_quantity)).toBe(1);
      expect(row.minimum_order_packs).toBeNull();
    });

    it("accepts the bounds of the reference columns", async () => {
      await insertReference("ref-low", 1, "0.000000001", 1);
      await insertReference("ref-high", 100000, "100000000000", 100000);
      await insertReference("ref-null-min", 140, "5000", null);
    });

    it("rejects reference_packs outside 1..100000", async () => {
      const check = "rm_anchor_groups_reference_packs_check";
      await expectConstraint(insertReference("ref-packs-0", 0, "1", null), check);
      await expectConstraint(insertReference("ref-packs-high", 100001, "1", null), check);
    });

    it("rejects reference_stock_quantity at or below 0 and above 100000000000", async () => {
      const check = "rm_anchor_groups_reference_stock_quantity_check";
      await expectConstraint(insertReference("ref-stock-0", 1, "0", null), check);
      await expectConstraint(insertReference("ref-stock-neg", 1, "-1", null), check);
      await expectConstraint(insertReference("ref-stock-high", 1, "100000000000.000000001", null), check);
    });

    it("rejects minimum_order_packs outside 1..100000", async () => {
      const check = "rm_anchor_groups_minimum_order_packs_check";
      await expectConstraint(insertReference("ref-min-0", 1, "1", 0), check);
      await expectConstraint(insertReference("ref-min-high", 1, "1", 100001), check);
    });
  });

  describe("rm_anchor_group_items checks", () => {
    it("accepts an ANCHOR without yield and a MEMBER with yield in bounds", async () => {
      const groupId = await insertGroup("items-ok");
      await insertItem(groupId, "rm-1", "ANCHOR", null);
      await insertItem(groupId, "rm-2", "MEMBER", "0.000001");
      await insertItem(groupId, "rm-3", "MEMBER", "1000000");
    });

    it("rejects an ANCHOR with a yield", async () => {
      const groupId = await insertGroup("anchor-yield");
      await expectConstraint(insertItem(groupId, "rm-4", "ANCHOR", "1"), "rm_anchor_group_items_yield_role_check");
    });

    it("rejects a MEMBER without yield, with yield 0, negative, or above 1000000", async () => {
      const groupId = await insertGroup("member-yield");
      const check = "rm_anchor_group_items_yield_role_check";
      await expectConstraint(insertItem(groupId, "rm-4", "MEMBER", null), check);
      await expectConstraint(insertItem(groupId, "rm-4", "MEMBER", "0"), check);
      await expectConstraint(insertItem(groupId, "rm-4", "MEMBER", "-1"), check);
      await expectConstraint(insertItem(groupId, "rm-4", "MEMBER", "1000000.000001"), check);
    });

    it("rejects the same rm_id in a second group", async () => {
      const first = await insertGroup("unique-rm-a");
      const second = await insertGroup("unique-rm-b");
      await insertItem(first, "rm-5", "MEMBER", "2");
      await expectConstraint(insertItem(second, "rm-5", "MEMBER", "2"), "rm_anchor_group_items_rm_id_key");
    });

    it("rejects a second ANCHOR in one group but allows one ANCHOR per group", async () => {
      const first = await insertGroup("one-anchor-a");
      const second = await insertGroup("one-anchor-b");
      await insertItem(first, "rm-6", "ANCHOR", null);
      await expectConstraint(insertItem(first, "rm-7", "ANCHOR", null), "rm_anchor_group_items_one_anchor");
      await insertItem(second, "rm-7", "ANCHOR", null);
    });
  });

  describe("foreign keys", () => {
    it("cascades the items when a group is deleted", async () => {
      const groupId = await insertGroup("cascade");
      await client.query(`INSERT INTO "raw_materials" VALUES ('rm-cascade')`);
      await insertItem(groupId, "rm-cascade", "MEMBER", "3");

      await client.query(`DELETE FROM "rm_anchor_groups" WHERE id = $1`, [groupId]);

      const left = await client.query(`SELECT 1 FROM "rm_anchor_group_items" WHERE group_id = $1`, [groupId]);
      expect(left.rowCount).toBe(0);
    });

    it("restricts deleting a raw material that is a group item", async () => {
      const groupId = await insertGroup("restrict");
      await client.query(`INSERT INTO "raw_materials" VALUES ('rm-restrict')`);
      await insertItem(groupId, "rm-restrict", "MEMBER", "3");

      await expectConstraint(
        client.query(`DELETE FROM "raw_materials" WHERE id = 'rm-restrict'`),
        "rm_anchor_group_items_rm_id_fkey",
      );
    });

    it("rejects an item for an unknown group or raw material", async () => {
      await client.query(`INSERT INTO "raw_materials" VALUES ('rm-orphan')`);
      await expectConstraint(insertItem(999999, "rm-orphan", "MEMBER", "1"), "rm_anchor_group_items_group_id_fkey");
      const groupId = await insertGroup("unknown-rm");
      await expectConstraint(insertItem(groupId, "missing-rm", "MEMBER", "1"), "rm_anchor_group_items_rm_id_fkey");
    });
  });
});
