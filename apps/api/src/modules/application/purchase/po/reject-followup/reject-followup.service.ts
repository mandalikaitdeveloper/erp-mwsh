import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { ResponseQCDefectPhotoLinkDTO } from "@erp/shared/qc/incoming/incoming-decision.schema";
import { prisma } from "../../../../../config/prisma.js";
import { ConflictError, ForbiddenError, NotFoundError } from "../../../../../lib/errors.js";
import { presignedFileLink } from "../../../../../lib/file-link.js";
import type { RequestUser } from "../../../../../types/index.js";
import { assertPurchaseOrderPermission, jakartaDay, lockPurchaseOrder, stalePurchaseOrder, supplierFromLockedPo } from "../../internal/purchase-order.shared.js";
import { isFollowupPhoto, refreshPurchaseOrderCoverage } from "../../internal/reject-followup.shared.js";
import type { RequestPurchaseRejectFollowupDTO, ResponsePurchaseRejectFollowupDecisionDTO } from "./reject-followup.schema.js";

export type DecideRejectFollowupResult = { data: ResponsePurchaseRejectFollowupDecisionDTO; activity: string; replayed: boolean };

const OUTCOME_LABELS = { REPLACE: "minta pengganti", CLOSE_SHORT: "tutup kurang" } as const;

// The key is unique per PO and the hash binds the actor, so another actor's identical request is never a replay.
const requestHash = (poSlug: string, followupSlug: string, body: RequestPurchaseRejectFollowupDTO, actor: RequestUser): string =>
    createHash("sha256").update(JSON.stringify({
        po: poSlug, followup: followupSlug, actor: actor.id, expected_version: body.expected_version,
        outcome: body.outcome, reason: body.reason.trim(),
    })).digest("hex");

const notPending = () => new ConflictError("Tindak lanjut REJECT sudah diputuskan atau dibatalkan", "REJECT_FOLLOWUP_NOT_PENDING");

type DecidedFollowup = { slug: string; outcome: "REPLACE" | "CLOSE_SHORT" | null; reason: string | null; decided_by: string | null; decided_at: Date | null; decided_version: number };

const toResponse = (row: DecidedFollowup, replayed: boolean): ResponsePurchaseRejectFollowupDecisionDTO => ({
    followup: {
        slug: row.slug, status: "DONE", outcome: row.outcome!, reason: row.reason!, decided_by: row.decided_by!, decided_at: row.decided_at!,
    },
    version: row.decided_version,
    ...(replayed && { replayed: true }),
});

/**
 * Records the outcome of one REJECT follow-up (BR6). One transaction, PO row lock first (plan N2, D14): REPLACE writes a
 * REJECT_REPLACE quantity correction (coverage -= reject, so Open rises), CLOSE_SHORT leaves the coverage. Both store the
 * outcome once, bump the PO version, and recompute the PO status.
 */
export const decideRejectFollowup = async (
    poSlug: string,
    followupSlug: string,
    body: RequestPurchaseRejectFollowupDTO,
    actor: RequestUser,
): Promise<DecideRejectFollowupResult> => {
    const hash = requestHash(poSlug, followupSlug, body, actor);
    return prisma.$transaction(async (tx): Promise<DecideRejectFollowupResult> => {
        const po = await lockPurchaseOrder(tx, poSlug);
        // S01: the order key of the PO category. A replay needs it again.
        assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "order");

        const replay = await tx.purchaseRejectFollowup.findUnique({
            where: { purchase_reject_followups_po_idempotency_unique: { po_id: po.id, idempotency_key: body.idempotency_key } },
        });
        if (replay) {
            if (replay.slug !== followupSlug || replay.request_hash !== hash || replay.status === "PENDING") {
                throw new ConflictError("Idempotency key sudah dipakai untuk payload lain", "IDEMPOTENCY_CONFLICT");
            }
            // The replay returns the stored outcome with the current PO version; the first version is not stored.
            // It is not a new effect: the controller writes no activity row for it.
            return {
                data: toResponse({ ...replay, decided_version: po.version }, true),
                activity: "",
                replayed: true,
            };
        }

        const followup = await tx.purchaseRejectFollowup.findFirst({
            where: { slug: followupSlug, po_id: po.id },
            include: {
                lot: { select: { receipt_item_id: true, lot_code: true } },
                decision: { select: { created_by_id: true } },
            },
        });
        if (!followup) throw new NotFoundError("Tindak lanjut REJECT tidak ditemukan");
        // BR16 (S14): the user who made the QC decision cannot pick its follow-up.
        if (followup.decision.created_by_id === actor.id) {
            throw new ForbiddenError("Pembuat keputusan QC tidak dapat menindaklanjuti REJECT-nya sendiri");
        }
        if (followup.status !== "PENDING") throw notPending();
        if (po.version !== body.expected_version) stalePurchaseOrder();

        const decidedAt = new Date();
        const reason = body.reason.trim();
        // The status guard keeps the outcome single even if a writer ever skips the PO lock.
        const decided = await tx.purchaseRejectFollowup.updateMany({
            where: { id: followup.id, status: "PENDING" },
            data: {
                status: "DONE", outcome: body.outcome, reason, decided_by: actor.email, decided_at: decidedAt,
                idempotency_key: body.idempotency_key, request_hash: hash,
            },
        });
        if (decided.count !== 1) throw notPending();

        if (body.outcome === "REPLACE") {
            await tx.purchaseReceiptQuantityCorrection.create({
                data: {
                    slug: `prqc-${crypto.randomUUID()}`,
                    po_id: po.id,
                    po_item_id: followup.po_item_id,
                    receipt_item_id: followup.lot.receipt_item_id,
                    source_kind: "REJECT_REPLACE",
                    reject_followup_id: followup.id,
                    delta_qty: followup.reject_qty,
                    occurred_on: jakartaDay(decidedAt),
                    created_by: actor.email,
                },
            });
        }
        const next = await refreshPurchaseOrderCoverage(tx, po, actor.email);
        const label = OUTCOME_LABELS[body.outcome];
        // No PO change row: AMENDED feeds the amend history and the change-type union is frozen (L034). The immutable
        // follow-up row (outcome, reason, decided_by, decided_at, voided_*) is the audit record, with the activity log.
        return {
            data: toResponse({ slug: followup.slug, outcome: body.outcome, reason, decided_by: actor.email, decided_at: decidedAt, decided_version: next.version }, false),
            activity: `Tindak lanjut REJECT ${followup.slug} PO ${po.slug}: ${label} ${new Prisma.Decimal(followup.reject_qty).toFixed(2)}`,
            replayed: false,
        };
    });
};

/**
 * A short-lived link of one photo in "Tindak Lanjut REJECT" (lot-inspection BR48, AB12). 404 for a photo of another PO, and for a
 * photo of a line outside REJECT, such as a line of a destructive special test (special-test BR13, AB11).
 */
export const rejectFollowupPhotoLink = async (slug: string, photoSlug: string, actor: RequestUser): Promise<ResponseQCDefectPhotoLinkDTO> => {
    // The category check runs before the lookup, so a caller without read access cannot probe which photos exist.
    const po = await prisma.purchaseOrder.findUnique({ where: { slug }, select: { id: true, supplier: { select: { source: true, is_fragrance: true } } } });
    if (!po) throw new NotFoundError("PO tidak ditemukan");
    assertPurchaseOrderPermission(actor, po.supplier, "read");
    const photo = await isFollowupPhoto(prisma, po.id, photoSlug)
        ? await prisma.qCDecisionDefectPhoto.findUnique({ where: { slug: photoSlug }, select: { file_key: true, original_name: true } })
        : null;
    if (!photo) throw new NotFoundError("Foto tidak ditemukan");
    return presignedFileLink(photo);
};
