import type { Prisma, PrismaClient } from "@prisma/client";
import { RECOMMENDATION_ERROR_CODE, SIGN_OFF_ERROR_CODE, type ResponseSignOffDTO, type SignOffApproverDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { ConflictError, NotFoundError, ValidationError } from "../../../../../lib/errors.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import { presignUrl } from "../../../../../lib/s3.js";
import { assertApprovalReleased } from "./recommendation-gate.shared.js";
import { assertLegacyUnitsOpen } from "./recommendation-legacy-guard.shared.js";
import { computeUnitStage, lockUnits, unitWhere } from "./recommendation-stage.shared.js";
import { loadUnitContent, type SignOffUnit } from "./sign-off-content.shared.js";

/**
 * Sign-off core of a Recommendation unit: view, sign, revoke, and the approvers
 * (docs/modules/forecast/wo-signature/flow.md). The caller owns the permission check and the activity log.
 * The signer comes from the token only (S10); the body names the unit and the fingerprint the user saw.
 */
export type SignOffActor = { id: string; email: string };

const NAME_MAX = 200;

const messages = {
    exists: "Rekomendasi sudah ditandatangani. Batalkan tanda tangan lebih dulu.",
    stale: "Isi rekomendasi berubah. Muat ulang, lalu tanda tangani lagi.",
    noWorkOrder: "Belum ada Work Order untuk ditandatangani",
    notFound: "Tanda tangan rekomendasi tidak ditemukan",
    released: "Rekomendasi sudah dirilis. Batalkan tanda tangan Diketahui lebih dulu.",
} as const;

const exists = () => new ConflictError(messages.exists, SIGN_OFF_ERROR_CODE.SIGN_OFF_EXISTS);

const fullName = (user: { first_name: string; last_name: string | null } | null | undefined): string =>
    user ? `${user.first_name} ${user.last_name ?? ""}`.trim() : "";

/** The active signature row of an account (BR1), or null. The sign-off stores its id (BR4). */
export const findActiveSignature = (db: Prisma.TransactionClient, accountId: string) =>
    db.userSignature.findFirst({
        where: { user: { account_id: accountId }, deactivated_at: null },
        select: { id: true, file_key: true },
    });

/** Name of the token account from its user row; the email when no user row exists (N5). */
export const resolveAccountName = async (db: Prisma.TransactionClient, accountId: string, email: string): Promise<string> => {
    const user = await db.user.findUnique({ where: { account_id: accountId }, select: { first_name: true, last_name: true } });
    return (fullName(user) || email).slice(0, NAME_MAX);
};

/**
 * The approval snapshot of an actor (BR11, plan N6): the name and the id of the active signature row, read by the
 * token email in one query. No active signature gives a null id (the approval proceeds). The WO stores both columns.
 */
export const findApproverSnapshot = async (
    db: Prisma.TransactionClient,
    email: string,
): Promise<{ name: string; signatureId: string | null }> => {
    const account = await db.account.findUnique({
        where: { email },
        select: { user: { select: { first_name: true, last_name: true, signatures: { where: { deactivated_at: null }, select: { id: true }, take: 1 } } } },
    });
    return { name: (fullName(account?.user) || email).slice(0, NAME_MAX), signatureId: account?.user?.signatures[0]?.id ?? null };
};

/**
 * The approvers of Work Orders (BR10, BR15): one entry per approving account, from its latest approval.
 * The name is the stored snapshot, else the current user name of the email, else the email. The image is the
 * stored `approved_signature_id` row, so a later upload or delete never changes it (BR5); an old approval has none (BR14).
 */
export const loadApprovers = async (db: Prisma.TransactionClient, workOrderIds: number[]): Promise<SignOffApproverDTO[]> => {
    if (workOrderIds.length === 0) return [];
    const rows = await db.rMWorkOrder.findMany({
        where: { id: { in: workOrderIds }, status: "APPROVED", approved_by: { not: null }, approved_at: { not: null } },
        select: { id: true, approved_by: true, approved_by_name: true, approved_at: true, approved_signature: { select: { file_key: true } } },
        orderBy: { id: "asc" },
    });
    const latest = new Map<string, (typeof rows)[number]>();
    for (const row of rows) {
        const current = latest.get(row.approved_by as string);
        if (!current || (row.approved_at as Date) >= (current.approved_at as Date)) latest.set(row.approved_by as string, row);
    }
    const unnamed = [...latest.values()].filter((row) => row.approved_by_name === null).map((row) => row.approved_by as string);
    const users = unnamed.length === 0 ? [] : await db.user.findMany({
        where: { account: { email: { in: unnamed } } },
        select: { first_name: true, last_name: true, account: { select: { email: true } } },
    });
    const nameByEmail = new Map(users.map((user) => [user.account.email, fullName(user)]));
    return [...latest.entries()]
        .map(([email, row]) => ({
            email,
            name: row.approved_by_name ?? (nameByEmail.get(email) || email),
            signature_url: row.approved_signature ? presignUrl(row.approved_signature.file_key) : null,
            approved_at: row.approved_at as Date,
        }))
        .sort((a, b) => a.approved_at.getTime() - b.approved_at.getTime() || a.email.localeCompare(b.email));
};

/** The view of a unit: status, the current fingerprint always, the signer and image only when VALID, the approvers, and the stage (BR21). */
export const viewSignOff = async (db: Prisma.TransactionClient, unit: SignOffUnit): Promise<ResponseSignOffDTO> => {
    const state = await computeUnitStage(db, unit);
    const approvers = await loadApprovers(db, state.workOrderIds);
    const approvedCount = state.workOrderIds.length === 0 ? 0 : await db.rMWorkOrder.count({ where: { id: { in: state.workOrderIds }, status: "APPROVED" } });
    const allApproved = state.workOrderIds.length > 0 && approvedCount === state.workOrderIds.length;
    const signatureIds = [state.maker?.user_signature_id, state.approver?.user_signature_id].filter((id): id is string => Boolean(id));
    const signatures = signatureIds.length === 0 ? [] : await db.userSignature.findMany({ where: { id: { in: signatureIds } }, select: { id: true, file_key: true } });
    const imageOf = (id: string | null | undefined) => {
        const row = signatures.find((signature) => signature.id === id);
        return row ? presignUrl(row.file_key) : null;
    };
    const approverSignOff = state.stage === "DIRILIS" && state.approver
        ? { signer_name: state.approver.signer_name, signature_url: imageOf(state.approver.user_signature_id), signed_at: state.approver.signed_at }
        : null;
    const base = { fingerprint: state.fingerprint, approvers, stage: state.stage, approver_sign_off: approverSignOff, all_approved: allApproved };
    if (!state.maker) return { status: "UNSIGNED", signer_name: null, signer_email: null, signature_url: null, signed_at: null, ...base };
    if (state.maker.fingerprint !== state.fingerprint) return { status: "STALE", signer_name: null, signer_email: null, signature_url: null, signed_at: null, ...base };
    return {
        status: "VALID",
        signer_name: state.maker.signer_name,
        signer_email: state.maker.signer_email,
        signature_url: imageOf(state.maker.user_signature_id),
        signed_at: state.maker.signed_at,
        ...base,
    };
};

/**
 * Signs a unit (BR4, BR6, BR8, BR19; plan N4). The fingerprint is computed again inside the transaction.
 * A valid active row is 409 SIGN_OFF_EXISTS. A stale active row ends with a guarded update (count must be 1),
 * then the new row is inserted. The partial unique index decides a parallel sign: P2002 is 409 SIGN_OFF_EXISTS.
 * The unit lock is taken EXCLUSIVE first (AB9): it waits for a running WO writer, approve, or allocation of the unit.
 * Replacing a stale maker row also ends the approver row of the unit, so a DIRILIS never rests on a replaced maker row.
 * After the lock, only an unfinished legacy unit passes (recommendation-approval BR27; `assertLegacyUnitsOpen`).
 */
export const signOff = async (
    db: PrismaClient,
    unit: SignOffUnit,
    seenFingerprint: string,
    actor: SignOffActor,
): Promise<ResponseSignOffDTO> => {
    // L1-R2-F1, BR20, N19: a new write needs the release. It comes before the unit lock and the unit classification.
    await assertApprovalReleased(db);
    try {
        await db.$transaction(async (tx) => {
            await lockUnits(tx, [unit], "EXCLUSIVE");
            await assertLegacyUnitsOpen(tx, [unit]);
            const content = await loadUnitContent(tx, unit);
            if (content.workOrderIds.length === 0) {
                throw new ValidationError(messages.noWorkOrder, undefined, 422, SIGN_OFF_ERROR_CODE.SIGN_OFF_NO_WORK_ORDER);
            }
            if (content.fingerprint !== seenFingerprint) {
                throw new ConflictError(messages.stale, SIGN_OFF_ERROR_CODE.SIGN_OFF_STALE);
            }
            const signature = await findActiveSignature(tx, actor.id);
            const signerName = await resolveAccountName(tx, actor.id, actor.email);
            const active = await tx.recommendationSignOff.findFirst({ where: unitWhere(unit, "MAKER"), select: { id: true, fingerprint: true } });
            if (active) {
                if (active.fingerprint === content.fingerprint) throw exists();
                const ended = await tx.recommendationSignOff.updateMany({
                    where: { id: active.id, ended_at: null },
                    data: { ended_at: new Date(), ended_by: actor.email, end_reason: "REPLACED_STALE" },
                });
                if (ended.count !== 1) throw exists();
                await tx.recommendationSignOff.updateMany({
                    where: unitWhere(unit, "APPROVER"),
                    data: { ended_at: new Date(), ended_by: actor.email, end_reason: "REVOKED" },
                });
            }
            await tx.recommendationSignOff.create({
                data: {
                    scope: unit.scope,
                    month: unit.month,
                    year: unit.year,
                    planning_group: unit.scope === "RM_GROUP" ? unit.group : null,
                    prodev_projection_id: unit.scope === "PRODEV" ? unit.projectionId : null,
                    fingerprint: content.fingerprint,
                    signer_account_id: actor.id,
                    signer_email: actor.email,
                    signer_name: signerName,
                    user_signature_id: signature?.id ?? null,
                },
            });
        });
    } catch (error) {
        if (isPrismaUniqueError(error)) throw exists();
        throw error;
    }
    return viewSignOff(db, unit);
};

/**
 * Ends the active maker sign-off of a unit, valid or stale (BR7). 409 RECOMMENDATION_RELEASED while the unit has an
 * approver sign-off (BR23). The unit lock is EXCLUSIVE, so it cannot run beside an approver sign (AB9). After the lock, only
 * an unfinished legacy unit passes (recommendation-approval BR27).
 * A guarded update; no active row is 404, so a replay ends nothing twice.
 */
export const revokeSignOff = async (
    db: PrismaClient,
    unit: SignOffUnit,
    actor: SignOffActor,
): Promise<ResponseSignOffDTO> => {
    // L1-R2-F1, BR20, N19: the release guard comes before the unit lock and the unit classification.
    await assertApprovalReleased(db);
    await db.$transaction(async (tx) => {
        await lockUnits(tx, [unit], "EXCLUSIVE");
        await assertLegacyUnitsOpen(tx, [unit]);
        if (await tx.recommendationSignOff.findFirst({ where: unitWhere(unit, "APPROVER"), select: { id: true } })) {
            throw new ConflictError(messages.released, RECOMMENDATION_ERROR_CODE.RECOMMENDATION_RELEASED);
        }
        const ended = await tx.recommendationSignOff.updateMany({
            where: unitWhere(unit, "MAKER"),
            data: { ended_at: new Date(), ended_by: actor.email, end_reason: "REVOKED" },
        });
        if (ended.count === 0) throw new NotFoundError(messages.notFound);
    });
    return viewSignOff(db, unit);
};
