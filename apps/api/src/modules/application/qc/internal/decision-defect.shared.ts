import type { Prisma } from "@prisma/client";
import type { ResponseQCDecisionDefectDTO } from "@erp/shared/qc/incoming/decision-defect.schema";
import { toQty } from "./qc.shared.js";

// The baris cacat of a decision with their photos, for the Incoming detail and for "Tindak Lanjut REJECT" on the PO
// (lot-inspection BR41, BR48). The object key of a photo never leaves the server.

export const decisionDefectSelect = {
    position: true, source: true, defect_qty: true, reason: true,
    photos: { orderBy: { position: "asc" }, select: { slug: true, position: true, original_name: true } },
} satisfies Prisma.QCDecisionDefectSelect;

type DecisionDefectRow = Prisma.QCDecisionDefectGetPayload<{ select: typeof decisionDefectSelect }>;

export const toDecisionDefects = (rows: readonly DecisionDefectRow[]): ResponseQCDecisionDefectDTO[] =>
    rows.map((row) => ({ ...row, defect_qty: toQty(row.defect_qty) }));
