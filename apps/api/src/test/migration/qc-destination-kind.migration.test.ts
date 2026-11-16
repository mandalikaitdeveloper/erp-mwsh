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
    it("adds a NOT NULL destination_kind defaulting to RM on incomings and handovers", async () => {
        const { rows } = await client.query<{ table_name: string; is_nullable: string; column_default: string }>(
            `SELECT table_name, is_nullable, column_default FROM information_schema.columns
             WHERE column_name = 'destination_kind' AND table_name IN ('qc_incomings', 'qc_handovers') ORDER BY table_name`,
        );
        expect(rows.map((row) => [row.table_name, row.is_nullable, row.column_default])).toEqual([
            ["qc_handovers", "NO", "'RM'::\"QCDestinationKind\""],
            ["qc_incomings", "NO", "'RM'::\"QCDestinationKind\""],
        ]);
        const kinds = await client.query<{ value: string }>(`SELECT unnest(enum_range(NULL::"QCDestinationKind"))::text AS value`);
        expect(kinds.rows.map((row) => row.value)).toEqual(["RM", "FG"]);
    });

    // 20261116050200_item_master_fk_retarget moved the FK, with the same name and Restrict, to the FG role row.
    it("adds a nullable fg_id on handover items with a restrict FK to the FG role (finish_good_details)", async () => {
        const column = await client.query<{ is_nullable: string }>(
            `SELECT is_nullable FROM information_schema.columns WHERE table_name = 'qc_handover_items' AND column_name = 'fg_id'`,
        );
        expect(column.rows[0]?.is_nullable).toBe("YES");
        const fk = await client.query<{ confdeltype: string; target: string }>(
            `SELECT c.confdeltype, t.relname AS target FROM pg_constraint c JOIN pg_class t ON t.oid = c.confrelid
             WHERE c.conname = 'qc_handover_items_fg_id_fkey'`,
        );
        expect(fk.rows).toEqual([{ confdeltype: "r", target: "finish_good_details" }]);
    });
});
