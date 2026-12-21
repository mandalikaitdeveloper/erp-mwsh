import prisma from "../../../config/prisma.js";

// Rows of the quality decision that a suite needs before, or without, the decision endpoint. They are written directly, so
// no stock moves. Every function reads its lot by id.

const ACTOR = { created_by: "qc-decision-fixture@test.local", created_by_id: "qc-decision-fixture" };
const occurredOn = (): Date => new Date(new Date().toISOString().slice(0, 10));
const tag = (): string => crypto.randomUUID().slice(0, 8);

export type SeededDecision = { id: string; slug: string };

/** HOLD of the whole undecided quantity (BR39). The lot gets the status HOLD and a new version, as the endpoint does. */
export const seedHold = async (lotId: string, defectQty = 9): Promise<SeededDecision> => {
    const lot = await prisma.qCLot.findUniqueOrThrow({ where: { id: lotId }, select: { incoming_id: true, hold_qty: true } });
    const [decision] = await prisma.$transaction([
        prisma.qCDecision.create({
            data: {
                slug: `qcd-${crypto.randomUUID()}`, incoming_id: lot.incoming_id, lot_id: lotId, result: "HOLD", good_qty: 0, reject_qty: 0,
                held_qty: lot.hold_qty, ba_number: `BAH-FIX-${tag()}`, defect_qty: defectQty, recommendation: "HOLD", occurred_on: occurredOn(), ...ACTOR,
            },
            select: { id: true, slug: true },
        }),
        prisma.qCLot.update({ where: { id: lotId }, data: { quality_status: "HOLD", version: { increment: 1 } } }),
    ]);
    return decision;
};

/** A later decision of the lot that uses the cacat sampel of `first` (BR44). It leaves the quantities of the lot as they are. */
export const seedLaterDecision = async (lotId: string, first: SeededDecision, quantities: { good: number; reject: number }): Promise<SeededDecision> => {
    const lot = await prisma.qCLot.findUniqueOrThrow({ where: { id: lotId }, select: { incoming_id: true } });
    return prisma.qCDecision.create({
        data: {
            slug: `qcd-${crypto.randomUUID()}`, incoming_id: lot.incoming_id, lot_id: lotId, good_qty: quantities.good, reject_qty: quantities.reject,
            posting_group_id: crypto.randomUUID(), sample_decision_id: first.id, occurred_on: occurredOn(), ...ACTOR,
        },
        select: { id: true, slug: true },
    });
};

/** One baris cacat with one photo. The rows refuse a delete: run `cleanupQcRows` after it. */
export const seedDefect = async (decisionId: string): Promise<void> => {
    await prisma.qCDecisionDefect.create({
        data: {
            decision_id: decisionId, position: 1, source: "SAMPLE", defect_qty: 9, reason: "Tutup bocor",
            photos: {
                create: {
                    slug: `qdp-${crypto.randomUUID()}`, position: 1, file_key: `qc-fixture/defect-${tag()}.jpg`, original_name: "bocor.jpg",
                    mime_type: "image/jpeg", size_bytes: 1024, sha256: "a".repeat(64),
                },
            },
        },
    });
};

export const seedDecisionCorrection = async (decision: SeededDecision): Promise<void> => {
    const { incoming_id } = await prisma.qCDecision.findUniqueOrThrow({ where: { id: decision.id }, select: { incoming_id: true } });
    await prisma.qCIncomingCorrection.create({
        data: {
            slug: `qcx-${crypto.randomUUID()}`, incoming_id, kind: "DECISION", decision_id: decision.id, reason: "Koreksi fixture", occurred_on: occurredOn(), ...ACTOR,
        },
    });
};

/** Signed BA files of a HOLD (BR52). The fake keys are never read back. */
export const seedBaFiles = async (hold: SeededDecision, count = 1): Promise<void> => {
    await prisma.qCAttachment.createMany({
        data: Array.from({ length: count }, (_value, index) => ({
            slug: `qcat-ba-${crypto.randomUUID()}`, owner_type: "DECISION" as const, decision_id: hold.id, document_type: "BERITA_ACARA" as const,
            title: `BA ${index + 1}`, file_key: `qc-fixture/ba-${crypto.randomUUID()}.pdf`, original_name: "ba.pdf", mime_type: "application/pdf",
            size_bytes: 1024, uploaded_by: ACTOR.created_by, idempotency_key: crypto.randomUUID(), request_hash: "b".repeat(64),
        })),
    });
};
