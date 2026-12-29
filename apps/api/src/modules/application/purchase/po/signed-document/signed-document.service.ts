import { prisma } from "../../../../../config/prisma.js";
import { env } from "../../../../../config/env.js";
import { NotFoundError } from "../../../../../lib/errors.js";
import { buildContentDisposition, presignUrl } from "../../../../../lib/s3.js";
import { PURCHASE_ORDER_REVISION_MAX } from "@erp/shared/purchase/po/revision/revision.schema";
import type { RequestUser } from "../../../../../types/index.js";
import { assertPurchaseOrderPermission } from "../../internal/purchase-order.shared.js";
import {
    PURCHASE_SIGNED_DOCUMENT_MIME_TYPES,
    type ResponsePurchaseOrderSignedDocumentDTO,
    type ResponsePurchaseOrderSignedDocumentDownloadDTO,
    type ResponsePurchaseOrderSignedDocumentListDTO,
} from "./signed-document.schema.js";

// Signed PO document reads (transaction-control BR4, AB4; api.md → Endpoints). Reads only: the writes sit in the approve
// and revision services through signed-document.store.shared.ts.

/** S22, D10: a hard cap above the data bound: at most 100 revisions (data.md → Bounds) with two documents each, plus the first two. */
const SIGNED_DOCUMENT_LIST_MAX = 2 * PURCHASE_ORDER_REVISION_MAX + 2;

/** The category of the PO decides (S05). The check runs before any document lookup, so a caller without access probes nothing (AB4). */
async function readablePo(slug: string, actor: RequestUser): Promise<{ id: string }> {
    const po = await prisma.purchaseOrder.findUnique({
        where: { slug },
        select: { id: true, supplier: { select: { source: true, is_fragrance: true } } },
    });
    if (!po) throw new NotFoundError("PO tidak ditemukan");
    assertPurchaseOrderPermission(actor, po.supplier, "read");
    return { id: po.id };
}

const isKnownMime = (mime: string): mime is ResponsePurchaseOrderSignedDocumentDTO["mime_type"] =>
    (PURCHASE_SIGNED_DOCUMENT_MIME_TYPES as readonly string[]).includes(mime);

export const listSignedDocuments = async (slug: string, actor: RequestUser): Promise<ResponsePurchaseOrderSignedDocumentListDTO> => {
    const po = await readablePo(slug, actor);
    // One read of the rows (the index po_id, uploaded_at desc, id desc) and one read of the accounts of the uploaders (D09).
    const rows = await prisma.purchaseOrderSignedDocument.findMany({
        where: { po_id: po.id },
        orderBy: [{ uploaded_at: "desc" }, { id: "desc" }],
        take: SIGNED_DOCUMENT_LIST_MAX,
        select: {
            slug: true, revision_no: true, source: true, original_name: true, mime_type: true, size_bytes: true,
            uploaded_by: true, uploaded_at: true, is_active: true,
        },
    });
    const accounts = await prisma.account.findMany({
        where: { email: { in: [...new Set(rows.map((row) => row.uploaded_by))] } },
        select: { email: true, user: { select: { first_name: true, last_name: true } } },
    });
    const nameByEmail = new Map(accounts.map((account) => [account.email, account.user ? `${account.user.first_name} ${account.user.last_name ?? ""}`.trim() : null] as const));
    return {
        items: rows.flatMap((row) => isKnownMime(row.mime_type) ? [{
            slug: row.slug, revision_no: row.revision_no, source: row.source, original_name: row.original_name, mime_type: row.mime_type,
            size_bytes: row.size_bytes, uploaded_by: row.uploaded_by, uploaded_by_name: nameByEmail.get(row.uploaded_by) ?? null,
            uploaded_at: row.uploaded_at, is_active: row.is_active,
        }] : []),
    };
};

export const getSignedDocumentDownload = async (
    slug: string,
    documentSlug: string,
    actor: RequestUser,
): Promise<ResponsePurchaseOrderSignedDocumentDownloadDTO> => {
    const po = await readablePo(slug, actor);
    // The document must belong to this PO: a slug of another PO answers 404, never its file.
    const document = await prisma.purchaseOrderSignedDocument.findFirst({
        where: { slug: documentSlug, po_id: po.id },
        select: { file_key: true, original_name: true },
    });
    if (!document) throw new NotFoundError("Dokumen tidak ditemukan");
    const ttl = env.S3_PRESIGNED_TTL_SEC;
    const contentDisposition = buildContentDisposition("inline", document.original_name, "dokumen");
    return { url: presignUrl(document.file_key, ttl, { contentDisposition }), expires_at: new Date(Date.now() + ttl * 1000) };
};
