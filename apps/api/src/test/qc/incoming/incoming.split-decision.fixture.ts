import { Prisma } from "@prisma/client";
import { entryRecommendation } from "@erp/shared/qc/incoming/decision-calculation";
import prisma from "../../../config/prisma.js";
import { createDefects, type DefectInput, type StoredDecisionPhoto } from "../../../modules/application/qc/incoming/internal/incoming-decision-photos.shared.js";
import { storeDecision } from "../../../modules/application/qc/incoming/internal/incoming-decision-posting.shared.js";
import { loadDecisionHistory, planDecision, toDecisionLot } from "../../../modules/application/qc/incoming/internal/incoming-decision-rules.shared.js";
import { findIncomingIdentity, lockDecidableLot, settleMutation, storeResult, TX_OPTIONS, type IncomingResult } from "../../../modules/application/qc/incoming/internal/incoming-lock.shared.js";
import { insufficientBalance, qcRequestHash, qcScope, refreshIncomingStatuses, serverBusinessDate, type QCActor, type QCIdempotency } from "../../../modules/application/qc/internal/qc.shared.js";
import { defectItem } from "./incoming.decision-body.fixture.js";

// A DECIDED row with a free split of GOOD and REJECT, also of only a part of the lot. Releases before final-decision wrote these
// rows, so the lots of production have them. No endpoint accepts this split now. The suites of stock, coverage, Goods Issue,
// Penyerahan, and follow-up use it to get a decided lot. It posts through the same internal functions as the endpoints.

export type SplitRow = {
    good: number; reject: number;
    /** The reason of the one baris cacat that covers the REJECT. */
    reason?: string | undefined;
    defects?: DefectInput[];
    deviation_reason?: string;
    sampling_plan_key?: string; sampling_standard_slug?: string; sampling_reason?: string;
};
type SplitItem = SplitRow & { lot_slug: string; expected_lot_version: number };
export type SplitInput = { expected_version: number; idempotency_key: string; item: SplitItem };

export const splitBody = (incoming: { version: number }, lot: { slug: string; version: number }, row: SplitRow): SplitInput => ({
    expected_version: incoming.version, idempotency_key: crypto.randomUUID(), item: { lot_slug: lot.slug, expected_lot_version: lot.version, ...row },
});

/** A stored photo per position. No object reaches the storage. */
const photosOf = (defects: readonly DefectInput[]): StoredDecisionPhoto[] => {
    const positions = defects.flatMap((defect) => defect.photos.flatMap((photo) => ("file_position" in photo ? [photo.file_position] : [])));
    return Array.from({ length: Math.max(0, ...positions) }, (_value, index) => ({
        name: `foto-${index + 1}.jpg`, size: 8, buffer: Buffer.alloc(0), sha256: "c".repeat(64), mime: "image/jpeg", extension: "jpg",
        key: `qc-attachments/decision-defects/fixture/${crypto.randomUUID()}.jpg`,
    }));
};

export const recordSplit = async (slug: string, { expected_version, idempotency_key, item }: SplitInput, actor: QCActor): Promise<IncomingResult> => {
    const identity = await findIncomingIdentity(prisma, slug);
    const idempotency: QCIdempotency = { scope: qcScope("QC_INCOMING_DECIDE", actor.id), key: idempotency_key, hash: qcRequestHash({ slug, expected_version, item: JSON.parse(JSON.stringify(item)) }) };
    return settleMutation(prisma, idempotency, { actor, action: "read" }, () => prisma.$transaction(async (tx) => {
        const locked = await lockDecidableLot(tx, { identity, expected_version, item, actor, idempotency });
        if (!locked) return null;
        const { lot } = locked;
        const quantity = { good: new Prisma.Decimal(item.good), reject: new Prisma.Decimal(item.reject) };
        if (quantity.good.plus(quantity.reject).gt(lot.hold_qty)) throw insufficientBalance(`Keputusan lot ${lot.lot_code} melebihi jumlah yang belum diputuskan`);
        const defects = item.defects ?? (item.reject > 0 ? [defectItem(item.reject, item.reason)] : []);
        const history = await loadDecisionHistory(tx, lot.id);
        const { active, row: plan } = await planDecision(tx, lot, history, item);
        const total = defects.reduce((sum, defect) => sum + defect.defect_qty, 0);
        const decision = await storeDecision(tx, { ...locked, occurredOn: serverBusinessDate(), actor, idempotency }, {
            result: "DECIDED", quantity, plan, deviation_reason: item.deviation_reason,
            sample: history.sample ? { sample_decision_id: history.sample.id } : { defect_qty: total, recommendation: entryRecommendation(toDecisionLot(lot, history, plan), total) },
        });
        await createDefects(tx, { id: decision.id, lot_id: lot.id }, history.sample ? "SORTING" : "SAMPLE", defects, photosOf(defects));
        await refreshIncomingStatuses(tx, [locked.incoming.id]);
        return storeResult(tx, idempotency, locked.incoming.id, { active });
    }, TX_OPTIONS));
};
