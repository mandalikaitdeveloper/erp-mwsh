import prisma from "../../config/prisma.js";
import { auditIdentityOf, logActivityForTransaction } from "../../lib/activity-logger.js";
import { lockOrderedPurchaseOrders } from "../../modules/application/purchase/internal/purchase-order-revision.shared.js";
import { makeSlug } from "../../modules/application/purchase/internal/purchase-order.shared.js";
import { amendPurchaseOrder, recordAppliedAmend, runAmend, type AmendPurchaseOrderResult } from "../../modules/application/purchase/po/amend/amend.service.js";
import { approvePurchaseOrderRevision, type RevisionDecisionResult } from "../../modules/application/purchase/po/revision/revision.service.js";
import { readSignedDocumentPart } from "../../modules/application/purchase/po/signed-document/signed-document.upload.shared.js";
import { signedFile } from "./signed-document.js";
import type { RequestPurchaseOrderAmendDTO } from "../../modules/application/purchase/po/amend/amend.schema.js";
import { resolveDetail } from "../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../types/index.js";

/**
 * Applies an amend at once, whatever its classification (BR20), the way the approve of a waiting revision applies it (BR21): the
 * lock steps of N6 with the version check, the amend core, and the `APPLIED` revision row with its snapshots, in one transaction.
 * A test that needs an applied value change (price, quantity, unit, currency, rate, charges, VAT, PO date, PO number) calls this
 * instead of the amend endpoint, which now stores a pending request for those changes. The checks of the core stay the same.
 * It returns the result of the endpoint: the PO detail with its `revision_outcome`.
 */
export const amendNowForTest = async (
    slug: string,
    body: RequestPurchaseOrderAmendDTO,
    actor: RequestUser,
    actorEmail: string,
): Promise<AmendPurchaseOrderResult> =>
    prisma.$transaction(async (tx): Promise<AmendPurchaseOrderResult> => {
        const locked = await lockOrderedPurchaseOrders(tx, { actor, action: "amend", purchaseOrders: [{ slug, expectedVersion: body.expected_version }] });
        const po = locked.purchaseOrders[0]!;
        const revisionNo = (await tx.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { revision_no: true } })).revision_no;
        const revision = { slug: makeSlug("rev"), no: revisionNo + 1, signedDocumentSlug: null };
        const run = await runAmend(tx, { po, body, actor, actorEmail, apply: revision }, revision);
        if (run.kind !== "APPLIED") throw new Error("The amend core did not apply");
        await recordAppliedAmend(tx, { po, actor, reason: body.reason, revision, run });
        await logActivityForTransaction(tx, auditIdentityOf(actor), "UPDATE", run.activity);
        const data = { ...(await resolveDetail(po.slug, actor, false, tx)), revision_outcome: { revision_slug: revision.slug, type: "AMEND" as const, status: "APPLIED" as const, revision_no: revision.no } };
        return { data, activity: run.activity, replayed: false, auditLogged: true };
    });

/**
 * The amend request of `requester` and the approve of `approver`, the way two users do it (T32, BR21): the request stores a
 * `PENDING` revision (or applies at once for an ETA or same-payable terms change, and then no approve runs); the approve
 * carries a PDF signed document. The caller stubs `putObject` and `deleteObject` (L666) and uses two different emails.
 * It returns the result of the approve, or the request result when the change applied at once.
 */
export const requestThenApproveAmendForTest = async (
    slug: string,
    body: RequestPurchaseOrderAmendDTO,
    users: { requester: RequestUser; approver: RequestUser },
): Promise<AmendPurchaseOrderResult | RevisionDecisionResult> => {
    const requested = await amendPurchaseOrder(slug, body, users.requester, users.requester.email);
    const outcome = requested.data.revision_outcome;
    if (outcome === undefined || outcome.status === "APPLIED") return requested;
    const document = await readSignedDocumentPart({ document: signedFile("pdf") });
    return approvePurchaseOrderRevision(slug, outcome.revision_slug, { document, document_b: null, idempotency_key: crypto.randomUUID() }, users.approver, users.approver.email);
};
