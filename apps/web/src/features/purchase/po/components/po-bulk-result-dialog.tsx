import { Link } from "@tanstack/react-router";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { PurchaseOrderBulkCodeDTO, ResponsePurchaseOrderBulkSubmitDTO } from "@erp/shared/purchase/po/po-draft.schema";
import { PO_BLOCKER_CAUSE_TEXT, blockerCauseOfMissingKey } from "../po-blocker-text";
import { incompleteKeyMessage } from "../po-incomplete";
import { BULK_SINGLE_PUBLISH_HINT } from "./po-list-header";

type BulkResult = ResponsePurchaseOrderBulkSubmitDTO["results"][number];

/** Cause text of each failure code (BR10, BR12). `PO_INCOMPLETE` adds the text of each missing key; `SUBMIT_REJECTED` uses the message of the row. */
export const BULK_CODE_TEXT: Record<PurchaseOrderBulkCodeDTO, string> = {
    NOT_FOUND: "PO tidak ditemukan",
    FORBIDDEN: "Anda tidak punya akses mengajukan PO ini",
    STALE_PURCHASE_ORDER_VERSION: "PO berubah setelah dipilih. Muat ulang daftar lalu ajukan lagi",
    PURCHASE_ORDER_INVALID_STATUS: "Status PO bukan Draft lagi",
    PO_INCOMPLETE: "PO belum lengkap",
    STALE_PURCHASE_APPROVAL_POLICY_REVISION: "Pengaturan persetujuan PO berubah. Ajukan lagi",
    IDEMPOTENCY_CONFLICT: "Kunci permintaan sudah dipakai oleh isi lain. Ajukan lagi",
    SUBMIT_REJECTED: "PO ditolak saat diajukan",
};

/** The blocker text of the detail for a key with a blocker cause; any other key keeps the text of the editor. */
function missingKeyText(key: string): string {
    const cause = blockerCauseOfMissingKey(key);
    return cause === null ? incompleteKeyMessage(key) : PO_BLOCKER_CAUSE_TEXT[cause];
}

/** The cause lines of a failed PO: one text for the code, plus one per distinct missing key for `PO_INCOMPLETE`. */
function causeOf(result: BulkResult, approvalEnabled: boolean | undefined): { text: string; details: string[] } {
    if (result.code === null) return { text: "PO tidak diajukan", details: [] };
    // BR6: with the setting off a bulk request carries no document; every refused draft names the single path.
    if (result.code === "SUBMIT_REJECTED" && approvalEnabled === false) return { text: BULK_SINGLE_PUBLISH_HINT, details: [] };
    if (result.code === "SUBMIT_REJECTED") return { text: result.message ?? BULK_CODE_TEXT.SUBMIT_REJECTED, details: [] };
    const details = result.code === "PO_INCOMPLETE" ? [...new Set(result.missing.map(missingKeyText))] : [];
    return { text: BULK_CODE_TEXT[result.code], details };
}

function summaryOf(response: ResponsePurchaseOrderBulkSubmitDTO): string {
    const passed = response.published_count > 0 && response.submitted_count === 0
        ? `${response.published_count} PO terbit`
        : `${response.submitted_count} PO diajukan`;
    return `${passed}. ${response.failed_count} PO tidak diajukan.`;
}

/**
 * "Hasil Ajukan Persetujuan": a message dialog with a table of the failed drafts (ui.md → Hasil dialog). A failed draft
 * does not stop the others (BR12), so the dialog only reports. "Tutup" is its one action, and the caller refetches the list.
 */
export function PurchaseOrderBulkResultDialog({ open, response, approvalEnabled, onClose }: {
    open: boolean;
    response: ResponsePurchaseOrderBulkSubmitDTO;
    /** The saved approval setting; `false` turns the refusal text of each rejected draft into the single-publish hint (BR6). */
    approvalEnabled?: boolean;
    onClose: () => void;
}) {
    const failed = response.results.filter((result) => result.outcome === "FAILED");
    return (
        <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
            <DialogContent className="sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>Hasil Ajukan Persetujuan</DialogTitle>
                    <DialogDescription>{summaryOf(response)}</DialogDescription>
                </DialogHeader>
                <div className="max-h-[50vh] overflow-auto rounded border border-border">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>PO</TableHead>
                                <TableHead>Penyebab</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {failed.map((result) => {
                                const cause = causeOf(result, approvalEnabled);
                                return (
                                    <TableRow key={result.slug}>
                                        <TableCell className="align-top">
                                            <Link to="/purchase/po/$slug" params={{ slug: result.slug }} className="font-mono text-sm font-bold text-info hover:underline">
                                                {result.po_number ?? result.slug}
                                            </Link>
                                        </TableCell>
                                        <TableCell className="whitespace-normal align-top">
                                            <p className="text-sm text-foreground">{cause.text}</p>
                                            {cause.details.length > 0 && (
                                                <ul className="mt-1 list-disc pl-4 text-xs text-muted-foreground">
                                                    {cause.details.map((detail) => <li key={detail}>{detail}</li>)}
                                                </ul>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                </div>
                <DialogFooter>
                    <Button type="button" onClick={onClose}>Tutup</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
