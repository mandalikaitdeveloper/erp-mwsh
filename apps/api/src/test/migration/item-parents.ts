import type { ClientBase } from "pg";

// Item master parents for final-schema migration tests (data.md "FK graph"): a child FK that
// targeted finish_goods or raw_materials now targets finish_good_details.item_id,
// raw_material_details.item_id, or items.id (purchase_order_items.rm_id and
// supplier_materials.raw_material_id), and each role row needs its items row. A test of a historical
// migration keeps its own isolated schema and does not use this helper.

export type ItemRoles = { fg?: boolean; rm?: boolean };

/** Inserts one items row (sku, slug, and name = id) and the requested role rows, inside the caller's transaction. */
export async function insertItemParent(db: Pick<ClientBase, "query">, id: string, roles: ItemRoles): Promise<void> {
  await db.query(
    `INSERT INTO "items" ("id", "sku", "slug", "name", "updated_at")
     VALUES ($1::TEXT, $1::VARCHAR, $1::VARCHAR, $1::VARCHAR, CURRENT_TIMESTAMP)`,
    [id],
  );
  if (roles.fg) {
    await db.query(`INSERT INTO "finish_good_details" ("item_id", "updated_at") VALUES ($1, CURRENT_TIMESTAMP)`, [id]);
  }
  if (roles.rm) {
    await db.query(`INSERT INTO "raw_material_details" ("item_id", "updated_at") VALUES ($1, CURRENT_TIMESTAMP)`, [id]);
  }
}

/** The table and delete rule of one FK constraint, read from pg_constraint. */
export async function fkTarget(
  db: Pick<ClientBase, "query">,
  name: string,
): Promise<{ target: string; confdeltype: string } | undefined> {
  const { rows } = await db.query<{ target: string; confdeltype: string }>(
    `SELECT t.relname AS target, c.confdeltype FROM pg_constraint c JOIN pg_class t ON t.oid = c.confrelid
     WHERE c.conname = $1 AND c.contype = 'f'`,
    [name],
  );
  return rows[0];
}
