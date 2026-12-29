import { prisma } from "../../../../../config/prisma.js";
import type { PurchaseOrderChangeType } from "@prisma/client";
import { NotFoundError } from "../../../../../lib/errors.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import type { PaginatedResponse, RequestUser } from "../../../../../types/index.js";
import { assertPurchaseOrderPermission } from "../../internal/purchase-order.shared.js";
import { parseHistoryChanges } from "../../internal/purchase-order-history.shared.js";
import { loadSignedDocumentNames } from "../../internal/purchase-order-signed-document-name.shared.js";
import type { QueryPurchaseOrderHistoryDTO, ResponsePurchaseOrderHistoryRowDTO } from "./history.schema.js";

// History read of one PO (draft-po-management BR13, api.md → History read). Reads only; the rows are written by the draft functions.

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** `unit_label` and `approver_name` of a DRAFT_GENERATED row, read from its `after` side (data.md → History row shape). */
const generatedExtras = (type: PurchaseOrderChangeType, after: unknown): Pick<ResponsePurchaseOrderHistoryRowDTO, "unit_label" | "approver_name"> => {
    if (type !== "DRAFT_GENERATED" || !isObject(after)) return {};
    const approver = isObject(after.approver) && typeof after.approver.name === "string" ? after.approver.name : null;
    return { ...(typeof after.unit_label === "string" ? { unit_label: after.unit_label } : {}), approver_name: approver };
};

const approvedDocumentSlug = (after: unknown): string | null => (isObject(after) && typeof after.signed_document_slug === "string" ? after.signed_document_slug : null);

/** The `signed_document_name` change of an APPROVED row; none when the row has no document or the document is gone. */
const documentNameChange = (type: PurchaseOrderChangeType, after: unknown, names: ReadonlyMap<string, string>): ResponsePurchaseOrderHistoryRowDTO["changes"] => {
    const slug = type === "APPROVED" ? approvedDocumentSlug(after) : null;
    const name = slug === null ? undefined : names.get(slug);
    return name === undefined ? [] : [{ field: "signed_document_name", line_slug: null, before: null, after: name }];
};

export const listHistory = async (
    slug: string,
    query: QueryPurchaseOrderHistoryDTO,
    actor: RequestUser,
): Promise<PaginatedResponse<ResponsePurchaseOrderHistoryRowDTO, QueryPurchaseOrderHistoryDTO>> => {
    const po = await prisma.purchaseOrder.findUnique({
        where: { slug },
        select: { id: true, supplier: { select: { is_fragrance: true, source: true } } },
    });
    if (!po) throw new NotFoundError("Purchase Order tidak ditemukan");
    // S05: the category of the PO decides, like the detail. A reader of another category gets 403.
    assertPurchaseOrderPermission(actor, po.supplier, "read");

    const where = { po_id: po.id };
    const [rows, total] = await Promise.all([
        prisma.purchaseOrderChange.findMany({ where, ...GetPagination(query.page, query.take), orderBy: [{ created_at: "desc" }, { id: "desc" }] }),
        prisma.purchaseOrderChange.count({ where }),
    ]);
    // One read of the accounts of the page (D09), never one per row.
    const accounts = await prisma.account.findMany({
        where: { email: { in: [...new Set(rows.map((row) => row.created_by))] } },
        select: { email: true, user: { select: { first_name: true, last_name: true } } },
    });
    const nameByEmail = new Map(accounts.map((account) => [account.email, account.user ? `${account.user.first_name} ${account.user.last_name ?? ""}`.trim() : null] as const));

    // QA BB25 (AC37): an APPROVED row names its signed document. One read of the documents of the page, never one per row.
    const documentSlugs = [...new Set(rows.flatMap((row) => (row.type === "APPROVED" ? [approvedDocumentSlug(row.after)] : [])).filter((value): value is string => value !== null))];
    const documentNames = await loadSignedDocumentNames(prisma, po.id, documentSlugs);

    const items = rows.map((row): ResponsePurchaseOrderHistoryRowDTO => ({
        id: row.id,
        type: row.type,
        actor: row.created_by,
        actor_name: nameByEmail.get(row.created_by) ?? null,
        created_at: row.created_at,
        reason: row.reason === null || row.reason.trim() === "" ? null : row.reason,
        changes: [...parseHistoryChanges(row.type, row.before, row.after), ...documentNameChange(row.type, row.after, documentNames)],
        ...generatedExtras(row.type, row.after),
    }));
    return { items, total, page: query.page, take: query.take, query };
};
