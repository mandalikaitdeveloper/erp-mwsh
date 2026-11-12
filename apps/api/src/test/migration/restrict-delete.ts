import { expect } from "bun:test";
import type { Client } from "pg";

export async function expectRestrictedDelete(
  client: Client,
  referencingTable: string,
  constraint: string,
  deleteParent: () => Promise<unknown>,
): Promise<void> {
  const { rows } = await client.query<{ action: string }>(
    `SELECT confdeltype::text AS action FROM pg_constraint
     WHERE conrelid = $1::regclass AND conname = $2 AND contype = 'f'`,
    [referencingTable, constraint],
  );
  expect(rows).toEqual([{ action: "r" }]);

  // PostgreSQL 18 reports 23001 for a foreign key RESTRICT violation. Older releases report 23503.
  await client.query("SAVEPOINT restricted_delete");
  try {
    await expect(deleteParent()).rejects.toMatchObject({
      code: expect.stringMatching(/^(23503|23001)$/),
      constraint,
    });
  } finally {
    await client.query("ROLLBACK TO SAVEPOINT restricted_delete");
    await client.query("RELEASE SAVEPOINT restricted_delete");
  }
}
