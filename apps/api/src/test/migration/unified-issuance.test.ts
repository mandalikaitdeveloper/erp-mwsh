import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

const MIGRATION_PATH = new URL(
  "../../../prisma/migrations/20260723110000_unified_fg_rm_issuance/migration.sql",
  import.meta.url,
);
const schemaName = `test_unified_issuance_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

type ChannelRow = { id: number; code: string };
type FGReferenceRow = { id: number; channel_id: number };

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  await client.query(`SET search_path TO "${schemaName}"`);
  await client.query(`
    CREATE TABLE "fg_issuance_channels" (
      "id" SERIAL PRIMARY KEY,
      "code" VARCHAR(40) NOT NULL UNIQUE,
      "name" VARCHAR(100) NOT NULL,
      "is_active" BOOLEAN NOT NULL DEFAULT true,
      "created_by" VARCHAR(100) NOT NULL,
      "updated_by" VARCHAR(100),
      "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updated_at" TIMESTAMP(3) NOT NULL
    );
    CREATE INDEX "fg_issuance_channels_is_active_name_idx"
      ON "fg_issuance_channels"("is_active", "name");
    CREATE TABLE "finish_goods" ("id" VARCHAR(36) PRIMARY KEY);
    CREATE TABLE "raw_materials" (
      "id" VARCHAR(36) PRIMARY KEY,
      "deleted_at" TIMESTAMP(3)
    );
    CREATE TABLE "positions" (
      "id" VARCHAR(36) PRIMARY KEY,
      "permissions" TEXT[] NOT NULL
    );
    CREATE TABLE "fg_issuances" (
      "id" SERIAL PRIMARY KEY,
      "fg_id" VARCHAR(36) NOT NULL REFERENCES "finish_goods"("id") ON DELETE CASCADE ON UPDATE CASCADE,
      "channel_id" INTEGER NOT NULL REFERENCES "fg_issuance_channels"("id") ON DELETE RESTRICT ON UPDATE CASCADE
    );
    INSERT INTO "fg_issuance_channels"
      ("id", "code", "name", "created_by", "updated_at")
    VALUES
      (17, 'ONLINE', 'Online', 'fixture@test.local', CURRENT_TIMESTAMP),
      (29, 'OFFLINE', 'Offline', 'fixture@test.local', CURRENT_TIMESTAMP);
    INSERT INTO "finish_goods" ("id") VALUES ('fg-1'), ('fg-2');
    INSERT INTO "raw_materials" ("id") VALUES ('rm-1'), ('rm-2');
    INSERT INTO "fg_issuances" ("fg_id", "channel_id")
    VALUES ('fg-1', 17), ('fg-2', 29);
    INSERT INTO "positions" ("id", "permissions") VALUES
      ('position-1', ARRAY['inventory:fg-issuance-channel:manage', 'inventory:fg-issuance:read', 'inventory:fg-issuance-channel:manage']),
      ('position-2', ARRAY['inventory:issuance-channel:manage', 'inventory:fg-issuance-channel:manage', 'inventory:rm:read']),
      ('position-3', ARRAY['inventory:rm:read']);
  `);
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  await client.end();
});

describe("Migration: unified FG/RM issuance", () => {
  it("preserves data and enforces the new database invariants", async () => {
    const beforeChannels = (
      await client.query<ChannelRow>(
        `SELECT "id", "code" FROM "fg_issuance_channels" ORDER BY "id"`,
      )
    ).rows;
    const beforeFGReferences = (
      await client.query<FGReferenceRow>(
        `SELECT "id", "channel_id" FROM "fg_issuances" ORDER BY "id"`,
      )
    ).rows;

    const migrationFile = Bun.file(MIGRATION_PATH);
    if (await migrationFile.exists()) await client.query(await migrationFile.text());

    const afterChannels = (
      await client.query<ChannelRow>(
        `SELECT "id", "code" FROM "issuance_channels" ORDER BY "id"`,
      )
    ).rows;
    const afterFGReferences = (
      await client.query<FGReferenceRow>(
        `SELECT "id", "channel_id" FROM "fg_issuances" ORDER BY "id"`,
      )
    ).rows;
    const orphanedFGChannels = await client.query<{ count: number }>(`
      SELECT COUNT(*)::int AS "count"
      FROM "fg_issuances" fg
      LEFT JOIN "issuance_channels" channel ON channel."id" = fg."channel_id"
      WHERE channel."id" IS NULL
    `);
    const nonFalseRM = await client.query<{ count: number }>(`
      SELECT COUNT(*)::int AS "count"
      FROM "raw_materials"
      WHERE "is_can_forecast" IS DISTINCT FROM false
    `);

    expect(afterChannels).toEqual(beforeChannels);
    expect(afterFGReferences).toEqual(beforeFGReferences);
    expect(afterFGReferences).toHaveLength(beforeFGReferences.length);
    expect(orphanedFGChannels.rows[0]!.count).toBe(0);
    expect(nonFalseRM.rows[0]!.count).toBe(0);

    const target = ["rm-1", 17, 2026, 7, "fixture@test.local"];
    await expect(
      client.query(
        `INSERT INTO "rm_issuances"
          ("rm_id", "channel_id", "year", "month", "qty", "created_by", "updated_at")
         VALUES ($1, $2, $3, $4, -0.01, $5, CURRENT_TIMESTAMP)`,
        target,
      ),
    ).rejects.toThrow();
    await client.query(
      `INSERT INTO "rm_issuances"
        ("rm_id", "channel_id", "year", "month", "qty", "created_by", "updated_at")
       VALUES ($1, $2, $3, $4, 1.25, $5, CURRENT_TIMESTAMP)`,
      target,
    );
    await expect(
      client.query(
        `INSERT INTO "rm_issuances"
          ("rm_id", "channel_id", "year", "month", "qty", "created_by", "updated_at")
         VALUES ($1, $2, $3, $4, 2.50, $5, CURRENT_TIMESTAMP)`,
        target,
      ),
    ).rejects.toThrow();

    const permissions = await client.query<{ id: string; permissions: string[] }>(`
      SELECT "id", "permissions" FROM "positions" ORDER BY "id"
    `);
    expect(permissions.rows).toEqual([
      {
        id: "position-1",
        permissions: [
          "inventory:issuance-channel:manage",
          "inventory:fg-issuance:read",
        ],
      },
      {
        id: "position-2",
        permissions: ["inventory:issuance-channel:manage", "inventory:rm:read"],
      },
      { id: "position-3", permissions: ["inventory:rm:read"] },
    ]);
  });
});
