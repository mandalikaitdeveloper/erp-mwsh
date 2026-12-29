import { useState } from "react";
import { ExternalLink, History } from "lucide-react";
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
        <Card className="rounded-md border-border shadow-none">
            <CardHeader>
                <CardTitle className="text-sm font-bold"><h2>Dokumen PO TTD CSCO</h2></CardTitle>
            </CardHeader>
            <CardContent>
                {isLoading ? <Skeleton className="h-10 w-full" /> : errorMessage !== undefined ? (
                    <Alert variant="destructive">
                        <AlertDescription className="flex items-center justify-between gap-3">
                            <span>{errorMessage}</span>
                            <Button type="button" variant="outline" size="sm" onClick={onRetry}>Coba Lagi</Button>
                        </AlertDescription>
                    </Alert>
                ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        {document ? (
                            <div className="flex min-w-0 flex-wrap items-center gap-2">
                                <StatusPill className="border-success/25 bg-success/10 text-success">Ada</StatusPill>
                                <span className="truncate text-sm font-semibold">{document.original_name}</span>
                                <span className="text-xs text-muted-foreground">
                                    {`${revisionText(document.revision_no)} · ${document.uploaded_by_name ?? document.uploaded_by} · ${formatWib(document.uploaded_at)}`}
                                </span>
                            </div>
                        ) : (
                            <div className="flex flex-wrap items-center gap-2">
                                <StatusPill className="border-border bg-muted text-muted-foreground">Belum ada</StatusPill>
                                <span className="text-xs text-muted-foreground">Dokumen PO TTD CSCO belum diunggah</span>
                            </div>
                        )}
                        <div className="flex items-center gap-1">
                            {document && (
                                <Button type="button" size="sm" variant="ghost" disabled={isPending} onClick={() => view(document.slug)}>
                                    <ExternalLink className="mr-1 size-3.5" aria-hidden />Lihat
                                </Button>
                            )}
                            <Button type="button" size="sm" variant="ghost" onClick={() => setHistoryOpen(true)}>
                                <History className="mr-1 size-3.5" aria-hidden />Riwayat Dokumen
                            </Button>
                        </div>
                    </div>
                )}
            </CardContent>
            <SignedDocumentHistoryPanel poSlug={poSlug} open={historyOpen} onOpenChange={setHistoryOpen} />
        </Card>
    );
}
