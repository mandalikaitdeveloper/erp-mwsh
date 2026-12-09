// term-documents/term-document-list.tsx
import { useState } from "react";
import { useSetAtom } from "jotai";
import { ExternalLink, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { errorAtom } from "@/shared/store";
import type { PermissionKey } from "@/shared/permissions";
import type { ResponsePurchaseOrderTermDocumentDTO } from "@erp/shared/purchase/po/term-document/term-document.schema";
import { useActionPurchaseOrderTermDocument } from "@/features/purchase/po/use.po";
import { TERM_DOCUMENT_TYPE_LABELS, formatFileSize } from "@/features/purchase/po/term-document-files";
import { TermDocumentDeleteDialog } from "./term-document-delete-dialog";

export function TermDocumentList({ poSlug, termSlug, documents, canDelete, documentPermission }: {
    poSlug: string; termSlug: string; documents: ResponsePurchaseOrderTermDocumentDTO[]; canDelete: boolean; documentPermission: PermissionKey;
}) {
    const { download } = useActionPurchaseOrderTermDocument();
    const setError = useSetAtom(errorAtom);
    const [deleting, setDeleting] = useState<ResponsePurchaseOrderTermDocumentDTO | null>(null);

    const open = (document: ResponsePurchaseOrderTermDocumentDTO) => {
        // Open synchronously inside the click so popup blockers allow it, then point it at the presigned URL.
        const tab = window.open("", "_blank");
        if (!tab) {
            setError({ message: "Browser memblokir jendela baru. Izinkan pop-up untuk membuka dokumen." });
            return;
        }
        tab.opener = null;
        download.mutate({ slug: poSlug, termSlug, documentSlug: document.slug }, {
            onSuccess: ({ url }) => { tab.location.href = url; },
            onError: (error) => { tab.close(); setError({ message: error.message }); },
        });
    };

    if (documents.length === 0) return <p className="px-2 py-1 text-xs text-muted-foreground">Belum ada dokumen.</p>;
    return <>
        <ul className="flex flex-col gap-1.5 pt-1">
            {documents.map((document) => <li key={document.slug} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/40 px-2.5 py-1.5">
                <div className="min-w-0">
                    <div className="flex items-center gap-2">
                        <Badge variant="outline" className="text-[9px] font-black uppercase tracking-widest">{TERM_DOCUMENT_TYPE_LABELS[document.document_type]}</Badge>
                        <span className="truncate text-xs font-bold text-foreground">{document.title}</span>
                    </div>
                    <p className="truncate text-[11px] text-muted-foreground">{document.original_name} · {formatFileSize(document.size_bytes)} · {document.uploaded_by} · {new Date(document.created_at).toLocaleString("id-ID")}</p>
                </div>
                <div className="flex items-center gap-1">
                    <Button type="button" size="sm" variant="ghost" onClick={() => open(document)} disabled={download.isPending}><ExternalLink className="mr-1 size-3.5" aria-hidden />Lihat</Button>
                    {canDelete && <Can perm={documentPermission}>
                        <Button type="button" size="icon" variant="ghost" aria-label={`Hapus dokumen ${document.title}`} onClick={() => setDeleting(document)}><Trash2 className="size-4" aria-hidden /></Button>
                    </Can>}
                </div>
            </li>)}
        </ul>
        {deleting && <TermDocumentDeleteDialog open onOpenChange={(value) => { if (!value) setDeleting(null); }} poSlug={poSlug} termSlug={termSlug} document={deleting} />}
    </>;
}
