import { ExternalLink } from "lucide-react";
import type { PurchaseOrderSignedDocumentSourceDTO } from "@erp/shared/enums";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import { formatFileSize } from "@/components/ui/file-dropzone";
import { formatWib } from "@/lib/utils";
import { useActionSignedDocumentView, useSignedDocuments } from "../use.signed-document";

const SOURCE_TEXT: Record<PurchaseOrderSignedDocumentSourceDTO, string> = {
    APPROVE: "Persetujuan PO",
    PUBLISH: "Penerbitan langsung",
    REVISION: "Revisi",
    SPLIT_ORIGIN: "Split A/B",
    SPLIT_CHILD: "Split A/B",
};

/** The read-only side panel "Riwayat Dokumen" (BR4, AC7): every signed document of the PO, newest first. It reads only while open. */
export function SignedDocumentHistoryPanel({ poSlug, open, onOpenChange }: { poSlug: string; open: boolean; onOpenChange: (open: boolean) => void }) {
    const query = useSignedDocuments(poSlug, open);
    const { view, isPending } = useActionSignedDocumentView(poSlug);

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent className="sm:max-w-md">
                <SheetHeader>
                    <SheetTitle>Riwayat Dokumen</SheetTitle>
                    <SheetDescription>Setiap dokumen PO TTD CSCO yang pernah berlaku.</SheetDescription>
                </SheetHeader>
                <div className="flex flex-col gap-3 overflow-y-auto px-4 pb-4">
                    {query.isPending ? (
                        <>
                            <Skeleton className="h-16 w-full" />
                            <Skeleton className="h-16 w-full" />
                        </>
                    ) : query.isError ? (
                        <Alert variant="destructive">
                            <AlertDescription className="flex items-center justify-between gap-3">
                                <span>Riwayat dokumen tidak dapat dimuat</span>
                                <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()}>Coba Lagi</Button>
                            </AlertDescription>
                        </Alert>
                    ) : query.data.items.length === 0 ? (
                        <p className="py-4 text-center text-sm text-muted-foreground">Belum ada dokumen</p>
                    ) : (
                        <ul className="flex flex-col gap-2">
                            {query.data.items.map((item) => (
                                <li key={item.slug} className="flex flex-col gap-1 rounded-md border border-border p-3">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="min-w-0 truncate text-sm font-semibold">{item.original_name}</span>
                                        {item.is_active && <StatusPill className="border-success/25 bg-success/10 text-success">Aktif</StatusPill>}
                                    </div>
                                    <p className="text-xs text-muted-foreground">
                                        {`Rev ${item.revision_no} · `}
                                        <span>{SOURCE_TEXT[item.source]}</span>
                                    </p>
                                    <p className="text-xs text-muted-foreground">
                                        {`${item.uploaded_by_name ?? item.uploaded_by} · ${formatWib(item.uploaded_at)} · ${formatFileSize(item.size_bytes)}`}
                                    </p>
                                    <div>
                                        <Button type="button" size="sm" variant="ghost" disabled={isPending} onClick={() => view(item.slug)}>
                                            <ExternalLink className="mr-1 size-3.5" aria-hidden />Lihat
                                        </Button>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </SheetContent>
        </Sheet>
    );
}
