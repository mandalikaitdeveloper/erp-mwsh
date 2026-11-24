import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Run only this path (the preload skips the shared DB and Redis resets for migration tests):
//   bun test src/test/migration/session-revocation-time.migration.test.ts
// Runs against the real migrated schema (accounts, roles) of the test database, inside one transaction that is
// rolled back, so no row is left behind. Covers AC30 of docs/plans/2026-11-24-auth-credential-hardening.md:
// a revocation time only grows (plan note N5, D13).
const client = new Client({ connectionString: env.DATABASE_URL });
const tag = `session-revocation-${process.pid}-${Date.now()}`;

const T1 = "2026-11-24T10:00:00.001Z";
const T2 = "2026-11-24T10:00:00.002Z";
const T3 = "2026-11-24T10:00:00.003Z";

const accountId = `${tag}-account`;
const roleId = `${tag}-role`;
// One pair starts at null and is read by the "from null" case only. A null UPDATE never clears a stored time,
// so the other pair cannot go back to null.
const freshAccountId = `${tag}-account-fresh`;
const freshRoleId = `${tag}-role-fresh`;

beforeAll(async () => {
  await client.connect();
  await client.query("BEGIN");
  await client.query(
    `INSERT INTO "divisions" ("id", "name", "slug", "updated_at") VALUES ($1::TEXT, $1::VARCHAR, $1::VARCHAR, CURRENT_TIMESTAMP)`,
    [`${tag}-div`],
  );
  for (const position of [`${tag}-pos`, `${tag}-pos-fresh`]) {
    await client.query(
      `INSERT INTO "positions" ("id", "name", "slug", "updated_at") VALUES ($1::TEXT, $1::VARCHAR, $1::VARCHAR, CURRENT_TIMESTAMP)`,
      [position],
    );
  }
  for (const [id, position] of [
    [roleId, `${tag}-pos`],
    [freshRoleId, `${tag}-pos-fresh`],
  ]) {
    await client.query(
      `INSERT INTO "roles" ("id", "slug", "division_id", "position_id", "permissions", "updated_at")
       VALUES ($1::TEXT, $2::VARCHAR, $3, $4, '{}'::TEXT[], CURRENT_TIMESTAMP)`,
      [id, `${id}-slug`, `${tag}-div`, position],
    );
  }
  for (const [id, role] of [
    [accountId, roleId],
    [freshAccountId, freshRoleId],
  ]) {
    await client.query(
      `INSERT INTO "accounts" ("id", "email", "password", "role_id", "updated_at")
       VALUES ($1::TEXT, $2::VARCHAR, $3::TEXT, $4, CURRENT_TIMESTAMP)`,
      [id, `${id}@example.test`, "probe", role],
    );
  }
});

afterAll(async () => {
  await client.query("ROLLBACK");
  await client.end();
});

const readAccountTime = async (id: string): Promise<string | null> => {
  const { rows } = await client.query<{ value: Date | null }>(
    `SELECT "sessions_revoked_at" AS value FROM "accounts" WHERE "id" = $1`,
    [id],
  );
  return rows[0]?.value?.toISOString() ?? null;
};

const setAccountTime = (id: string, value: string | null) =>
  client.query(`UPDATE "accounts" SET "sessions_revoked_at" = $1::timestamptz WHERE "id" = $2`, [value, id]);

const readRoleTime = async (id: string): Promise<string | null> => {
  const { rows } = await client.query<{ value: Date | null }>(
    `SELECT "sso_revoked_at" AS value FROM "roles" WHERE "id" = $1`,
    [id],
  );
  return rows[0]?.value?.toISOString() ?? null;
};

const setRoleTime = (id: string, value: string | null) =>
  client.query(`UPDATE "roles" SET "sso_revoked_at" = $1::timestamptz WHERE "id" = $2`, [value, id]);

describe("20261124092525_session_revocation_time", () => {
  describe("accounts.sessions_revoked_at", () => {
    it("keeps T2 when an UPDATE sets an earlier T1", async () => {
      await setAccountTime(accountId, T2);

      await setAccountTime(accountId, T1);

      expect(await readAccountTime(accountId)).toBe(T2);
    });

    it("keeps T2 when an UPDATE sets null", async () => {
      await setAccountTime(accountId, T2);

      await setAccountTime(accountId, null);

      expect(await readAccountTime(accountId)).toBe(T2);
    });

    it("stores T3 when an UPDATE sets a later time", async () => {
      await setAccountTime(accountId, T2);

      await setAccountTime(accountId, T3);

      expect(await readAccountTime(accountId)).toBe(T3);
    });

    it("stores a time when the column was null", async () => {
      expect(await readAccountTime(freshAccountId)).toBeNull();

      await setAccountTime(freshAccountId, T1);

      expect(await readAccountTime(freshAccountId)).toBe(T1);
    });
  });

  describe("roles.sso_revoked_at", () => {
    it("keeps T2 when an UPDATE sets an earlier T1", async () => {
      await setRoleTime(roleId, T2);

      await setRoleTime(roleId, T1);

      expect(await readRoleTime(roleId)).toBe(T2);
    });

    it("keeps T2 when an UPDATE sets null", async () => {
      await setRoleTime(roleId, T2);

      await setRoleTime(roleId, null);

      expect(await readRoleTime(roleId)).toBe(T2);
    });

    it("stores T3 when an UPDATE sets a later time", async () => {
      await setRoleTime(roleId, T2);

      await setRoleTime(roleId, T3);

      expect(await readRoleTime(roleId)).toBe(T3);
    });

    it("stores a time when the column was null", async () => {
      expect(await readRoleTime(freshRoleId)).toBeNull();

      await setRoleTime(freshRoleId, T1);

      expect(await readRoleTime(freshRoleId)).toBe(T1);
    });
  });
});
