import { Prisma } from "@prisma/client";
import type { ResponseQCDecisionDefectDTO } from "@erp/shared/qc/incoming/decision-defect.schema";

// The baris cacat of a decision with their photos, for the PO reject follow-up (lot-inspection BR41, BR48). A module-free
// read helper (A08): the Purchase module reads QC decision lines without importing the QC module (S1). The object key of a
// photo never leaves the server.

export const decisionDefectSelect = {
    position: true, source: true, defect_qty: true, reason: true,
    photos: { orderBy: { position: "asc" }, select: { slug: true, position: true, original_name: true } },
    // special-test N10: the test of the line; a line of the visual test has none.
    special_test: { select: { position: true } },
} satisfies Prisma.QCDecisionDefectSelect;

type DecisionDefectRow = Prisma.QCDecisionDefectGetPayload<{ select: typeof decisionDefectSelect }>;

// "+ 0" turns a negative zero into 0 on the wire.
const toQty = (value: Prisma.Decimal.Value): number => Number(new Prisma.Decimal(value).toFixed(2)) + 0;

/** Each line with `special_test_position`: the position of its special test, or null for a line of the visual test (N10). */
export const toDecisionDefects = (rows: readonly DecisionDefectRow[]): ResponseQCDecisionDefectDTO[] =>
    rows.map(({ special_test, ...row }) => ({ ...row, defect_qty: toQty(row.defect_qty), special_test_position: special_test?.position ?? null }));
