import type { Prisma } from "@prisma/client";

type Db = Pick<Prisma.TransactionClient, "purchaseOrderSignedDocument">;

/**
 * The original file name of each signed document of one PO, by document slug (transaction-control AC37, ui.md → Riwayat: the APPROVED
 * row names its document). One read; it includes the deactivated documents, because an old row still names the file it was approved with.
 * With `slugs`, it reads only those documents.
 */
export const loadSignedDocumentNames = async (db: Db, poId: string, slugs?: readonly string[]): Promise<Map<string, string>> => {
    if (slugs !== undefined && slugs.length === 0) return new Map();
    const rows = await db.purchaseOrderSignedDocument.findMany({
        where: { po_id: poId, ...(slugs === undefined ? {} : { slug: { in: [...slugs] } }) },
        select: { slug: true, original_name: true },
    });
    return new Map(rows.map((row) => [row.slug, row.original_name] as const));
};
