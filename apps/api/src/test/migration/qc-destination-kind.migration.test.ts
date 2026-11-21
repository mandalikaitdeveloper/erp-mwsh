import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Run only this path: bun test src/test/migration/qc-destination-kind.migration.test.ts
// Checks the migrated schema of 20261022091428_qc_destination_kind: existing incomings and handovers read as RM,
// and a handover item can reference the FG it posted.
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
    await client.connect();
});
afterAll(async () => {
    await client.end();
});

describe("20261022091428_qc_destination_kind", () => {
    // 20261122014036_qc_destination_nullable relaxes the incoming column: a new arrival has no destination (plan N6).
    it("keeps destination_kind NOT NULL defaulting to RM on handovers; incomings allow null with no default", async () => {
        const { rows } = await client.query<{ table_name: string; is_nullable: string; column_default: string | null }>(
            `SELECT table_name, is_nullable, column_default FROM information_schema.columns
             WHERE column_name = 'destination_kind' AND table_name IN ('qc_incomings', 'qc_handovers') ORDER BY table_name`,
        );
        expect(rows.map((row) => [row.table_name, row.is_nullable, row.column_default])).toEqual([
            ["qc_handovers", "NO", "'RM'::\"QCDestinationKind\""],
            ["qc_incomings", "YES", null],
        ]);
        const kinds = await client.query<{ value: string }>(`SELECT unnest(enum_range(NULL::"QCDestinationKind"))::text AS value`);
        expect(kinds.rows.map((row) => row.value)).toEqual(["RM", "FG"]);
    });

    it("adds a nullable fg_id on handover items with a restrict FK to finish_goods", async () => {
        const column = await client.query<{ is_nullable: string }>(
            `SELECT is_nullable FROM information_schema.columns WHERE table_name = 'qc_handover_items' AND column_name = 'fg_id'`,
        );
        expect(column.rows[0]?.is_nullable).toBe("YES");
        const fk = await client.query<{ confdeltype: string; target: string }>(
            `SELECT c.confdeltype, t.relname AS target FROM pg_constraint c JOIN pg_class t ON t.oid = c.confrelid
             WHERE c.conname = 'qc_handover_items_fg_id_fkey'`,
        );
        expect(fk.rows).toEqual([{ confdeltype: "r", target: "finish_goods" }]);
    });
});
