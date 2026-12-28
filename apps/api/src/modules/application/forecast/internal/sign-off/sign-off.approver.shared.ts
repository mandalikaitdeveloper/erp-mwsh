import type { PrismaClient } from "@prisma/client";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { RECOMMENDATION_ERROR_CODE, SIGN_OFF_ERROR_CODE, type ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../../../../lib/errors.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import { assertApprovalReleased } from "./recommendation-gate.shared.js";
import { assertLegacyUnitsOpen } from "./recommendation-legacy-guard.shared.js";
import { computeUnitStage, lockUnits, unitHasPoAllocation, unitWhere } from "./recommendation-stage.shared.js";
import type { SignOffUnit } from "./sign-off-content.shared.js";
import { findActiveSignature, resolveAccountName, viewSignOff, type SignOffActor } from "./sign-off.shared.js";

/**
 * Approver sign-off ("Diketahui", BR26) and its revoke (BR27) of a unit (docs/modules/forecast/wo-signature/flow.md).
 * The approver is the token account (S10). The service checks the candidate-approve key mapped to the unit (A6).
 */
export type ApproverActor = SignOffActor & { perms: readonly string[]; is_system: boolean };

const KEY = {
    fragrance: PERMISSIONS.purchase.fragranceCandidateApprove,
    local: PERMISSIONS.purchase.localCandidateApprove,
    import: PERMISSIONS.purchase.importCandidateApprove,
} as const;

/** Keys that may sign or revoke a unit: one per RM group, TESTER takes local or import, Prodev and Discontinue take any of the three (A6). */
export const approverKeysFor = (unit: SignOffUnit): readonly string[] => {
    if (unit.scope !== "RM_GROUP") return [KEY.fragrance, KEY.local, KEY.import];
    if (unit.group === "FFO") return [KEY.fragrance];
    if (unit.group === "FP_LOCAL") return [KEY.local];
    if (unit.group === "FP_IMPORT") return [KEY.import];
    return [KEY.local, KEY.import];
};

const messages = {
    forbidden: "Anda tidak memiliki akses untuk menandatangani Diketahui rekomendasi ini",
    notSubmitted: "Rekomendasi belum diajukan pembuat",
    notAllApproved: "Semua WO harus disetujui dulu",
    exists: "Rekomendasi sudah ditandatangani Diketahui. Batalkan tanda tangan lebih dulu.",
    hasPo: "Sebagian WO sudah masuk PO. Tanda tangan Diketahui tidak bisa dibatalkan.",
    notFound: "Tanda tangan Diketahui tidak ditemukan",
    stale: "Isi rekomendasi berubah. Muat ulang, lalu tanda tangani lagi.",
} as const;

const assertApproverKey = (unit: SignOffUnit, actor: ApproverActor): void => {
    if (actor.is_system || approverKeysFor(unit).some((key) => actor.perms.includes(key))) return;
    throw new ForbiddenError(messages.forbidden);
};

const existsError = () => new ConflictError(messages.exists, RECOMMENDATION_ERROR_CODE.APPROVER_SIGN_OFF_EXISTS);

/**
 * Approver sign (BR26). The unit lock is EXCLUSIVE and first. Order of refusals: key (403), release not stored (503
 * RECOMMENDATION_NOT_RELEASED, before the lock), the legacy closing guard after the lock (409 RECOMMENDATION_FLOW_UNIT or
 * RECOMMENDATION_LEGACY_CLOSED, recommendation-approval BR27), DRAFT unit (422), body
 * fingerprint differs from the maker fingerprint (409 SIGN_OFF_STALE), a WO not APPROVED (422), an active approver row (409).
 * The APPROVER row stores the signer snapshot and the maker fingerprint. The partial unique index decides a parallel sign.
 */
export const approverSignOff = async (
    db: PrismaClient,
    unit: SignOffUnit,
    seenFingerprint: string,
    actor: ApproverActor,
): Promise<ResponseSignOffDTO> => {
    assertApproverKey(unit, actor);
    // L1-R2-F1, BR20, N19: after the key check (403), before the unit lock and the unit classification.
    await assertApprovalReleased(db);
    try {
        await db.$transaction(async (tx) => {
            await lockUnits(tx, [unit], "EXCLUSIVE");
            await assertLegacyUnitsOpen(tx, [unit]);
            const state = await computeUnitStage(tx, unit);
            if (state.stage === "DRAFT" || !state.maker) {
                throw new ValidationError(messages.notSubmitted, undefined, 422, RECOMMENDATION_ERROR_CODE.RECOMMENDATION_NOT_SUBMITTED);
            }
            if (seenFingerprint !== state.maker.fingerprint) throw new ConflictError(messages.stale, SIGN_OFF_ERROR_CODE.SIGN_OFF_STALE);
            const approvedCount = await tx.rMWorkOrder.count({ where: { id: { in: state.workOrderIds }, status: "APPROVED" } });
            if (state.workOrderIds.length === 0 || approvedCount !== state.workOrderIds.length) {
                throw new ValidationError(messages.notAllApproved, undefined, 422, RECOMMENDATION_ERROR_CODE.RECOMMENDATION_NOT_ALL_APPROVED);
            }
            if (state.stage === "DIRILIS") throw existsError();
            if (state.approver) {
                // An approver row left from another maker content: end it, then sign again (the maker row decides the stage).
                const ended = await tx.recommendationSignOff.updateMany({
                    where: { id: state.approver.id, ended_at: null },
                    data: { ended_at: new Date(), ended_by: actor.email, end_reason: "REVOKED" },
                });
                if (ended.count !== 1) throw existsError();
            }
            const signature = await findActiveSignature(tx, actor.id);
            const signerName = await resolveAccountName(tx, actor.id, actor.email);
            await tx.recommendationSignOff.create({
                data: {
                    role: "APPROVER",
                    scope: unit.scope,
                    month: unit.month,
                    year: unit.year,
                    planning_group: unit.scope === "RM_GROUP" ? unit.group : null,
                    prodev_projection_id: unit.scope === "PRODEV" ? unit.projectionId : null,
                    fingerprint: state.maker.fingerprint,
                    signer_account_id: actor.id,
                    signer_email: actor.email,
                    signer_name: signerName,
                    user_signature_id: signature?.id ?? null,
                },
            });
        });
    } catch (error) {
        if (isPrismaUniqueError(error)) throw existsError();
        throw error;
    }
    return viewSignOff(db, unit);
};

/**
 * Approver revoke (BR27). The unit lock is EXCLUSIVE and first, so it waits for a running allocation and an allocation
 * waits for it (AB11). Order of refusals: key (403), release not stored (503 RECOMMENDATION_NOT_RELEASED, before the lock),
 * the legacy closing guard after the lock (recommendation-approval BR27). 409 RECOMMENDATION_HAS_PO while a WO of the unit
 * has a live PO allocation; 404 without an active approver row.
 */
export const approverRevoke = async (db: PrismaClient, unit: SignOffUnit, actor: ApproverActor): Promise<ResponseSignOffDTO> => {
    assertApproverKey(unit, actor);
    // L1-R2-F1, BR20, N19: after the key check (403), before the unit lock and the unit classification.
    await assertApprovalReleased(db);
    await db.$transaction(async (tx) => {
        await lockUnits(tx, [unit], "EXCLUSIVE");
        await assertLegacyUnitsOpen(tx, [unit]);
        const active = await tx.recommendationSignOff.findFirst({ where: unitWhere(unit, "APPROVER"), select: { id: true } });
        if (!active) throw new NotFoundError(messages.notFound);
        const { workOrderIds } = await computeUnitStage(tx, unit);
        if (await unitHasPoAllocation(tx, workOrderIds)) {
            throw new ConflictError(messages.hasPo, RECOMMENDATION_ERROR_CODE.RECOMMENDATION_HAS_PO);
        }
        const ended = await tx.recommendationSignOff.updateMany({
            where: { id: active.id, ended_at: null },
            data: { ended_at: new Date(), ended_by: actor.email, end_reason: "REVOKED" },
        });
        if (ended.count !== 1) throw new NotFoundError(messages.notFound);
    });
    return viewSignOff(db, unit);
};
