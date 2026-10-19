import { expect, test } from "bun:test";
import prisma from "../../config/prisma.js";

// SEC-QC-08: the Goods Issue and handover lists filter and sort by occurred_on, and sort by created_at
// without a status filter. Migration 20261019110000_qc_list_indexes adds the indexes.
test("qc_issues and qc_handovers have list indexes on occurred_on and created_at (SEC-QC-08)", async () => {
    const rows = await prisma.$queryRaw<Array<{ indexname: string; indexdef: string }>>`
        SELECT indexname, indexdef FROM pg_indexes
        WHERE schemaname = current_schema() AND tablename IN ('qc_issues', 'qc_handovers')
        ORDER BY indexname
    `;
    const definition = (name: string) => rows.find((row) => row.indexname === name)?.indexdef ?? null;
    expect(definition("qc_issues_occurred_on_idx")).toContain("(occurred_on)");
    expect(definition("qc_issues_created_at_idx")).toContain("(created_at)");
    expect(definition("qc_handovers_occurred_on_idx")).toContain("(occurred_on)");
    expect(definition("qc_handovers_created_at_idx")).toContain("(created_at)");
});
