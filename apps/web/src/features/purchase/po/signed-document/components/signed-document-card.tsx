import { useState } from "react";
import { ExternalLink, FileSignature, History } from "lucide-react";
import type { ResponsePurchaseOrderActiveSignedDocumentDTO } from "@erp/shared/purchase/po/signed-document/signed-document.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import { formatWib } from "@/lib/utils";
import { useActionSignedDocumentView } from "../use.signed-document";
import { SignedDocumentHistoryPanel } from "./signed-document-history-panel";

/** "Rev 0" is the first approval: the card shows it as "Awal" (ui.md → PO detail). */
const revisionText = (revisionNo: number): string => (revisionNo === 0 ? "Awal" : `Rev ${revisionNo}`);

/**
 * The detail section "Dokumen PO TTD CSCO" (BR4, BR8). The active document comes from the detail (`signed_document`).
 * No document is not an error: a PO that was Ordered before the release shows "Belum ada" and no blocker (AC12).
 */
export function SignedDocumentCard({ poSlug, document, isLoading = false, errorMessage, onRetry }: {
    poSlug: string;
    document: ResponsePurchaseOrderActiveSignedDocumentDTO | null | undefined;
    isLoading?: boolean;
    errorMessage?: string;
    onRetry?: () => void;
}) {
    const { view, isPending } = useActionSignedDocumentView(poSlug);
    const [historyOpen, setHistoryOpen] = useState(false);

    return (
        <Card className="gap-0 py-0 shadow-none">
            <CardHeader className="flex min-h-14 flex-row flex-wrap items-center justify-between gap-2 border-b border-muted py-2 md:px-5 [.border-b]:pb-2">
                <CardTitle className="text-base md:text-lg">Dokumen</CardTitle>
                {!isLoading && errorMessage === undefined && (
                    <Button type="button" size="sm" variant="ghost" className="h-10 px-0 text-[13px] text-primary hover:bg-transparent hover:underline" onClick={() => setHistoryOpen(true)}>
                        <History className="size-4" aria-hidden />Riwayat Dokumen
                    </Button>
                )}
            </CardHeader>
            <CardContent className="py-4 md:px-5">
                {isLoading ? <Skeleton className="h-10 w-full" /> : errorMessage !== undefined ? (
                    <Alert variant="destructive">
                        <AlertDescription className="flex items-center justify-between gap-3">
                            <span>{errorMessage}</span>
                            <Button type="button" variant="outline" size="sm" onClick={onRetry}>Coba Lagi</Button>
                        </AlertDescription>
                    </Alert>
                ) : (
                    <div className="flex flex-wrap items-center gap-3">
                        <span className="flex size-10 items-center justify-center rounded-md bg-muted text-primary"><FileSignature aria-hidden className="size-5" /></span>
                        <div className="min-w-0 flex-1 basis-44 text-[13px] text-muted-foreground [overflow-wrap:anywhere]">
                            <h2 className="text-sm font-semibold text-foreground">Dokumen PO TTD CSCO</h2>
                            {document ? <>
                                <p className="font-medium">{document.original_name}</p>
                                <p>{`${revisionText(document.revision_no)} · ${document.uploaded_by_name ?? document.uploaded_by} · ${formatWib(document.uploaded_at)}`}</p>
                            </> : <p>Dokumen PO TTD CSCO belum diunggah</p>}
                        </div>
                        {document ? <>
                            <StatusPill className="border-success/25 bg-success/10 text-success">Ada</StatusPill>
                            <Button type="button" size="sm" variant="ghost" disabled={isPending} onClick={() => view(document.slug)}>
                                <ExternalLink className="mr-1 size-3.5" aria-hidden />Lihat
                            </Button>
                        </> : <StatusPill className="border-border bg-muted text-muted-foreground">Belum ada</StatusPill>}
                    </div>
                )}
            </CardContent>
            <SignedDocumentHistoryPanel poSlug={poSlug} open={historyOpen} onOpenChange={setHistoryOpen} />
        </Card>
    );
}
