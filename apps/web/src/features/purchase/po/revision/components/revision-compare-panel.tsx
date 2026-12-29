import { useState, type ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type {
    PurchaseOrderRevisionChangeDTO,
    PurchaseOrderRevisionChangeGroupDTO,
    ResponsePurchaseOrderRevisionDetailDTO,
} from "@erp/shared/purchase/po/revision/revision.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatQuantity, formatWib } from "@/lib/utils";
import { formatCurrencyAmount } from "@/lib/utils/currency";
import { printFailureMessage } from "@/lib/utils/print-host";
import { printProposedPurchaseOrder } from "@/features/purchase/po/components/po-print";
import { formatCompareDate, formatCompareLabel, formatCompareValue, formatPercentText } from "../revision-compare-format";
import { PURCHASE_ORDER_REVISION_STATUS_LABELS, PURCHASE_ORDER_REVISION_STATUS_STYLES, PURCHASE_ORDER_REVISION_TYPE_LABELS } from "../revision.labels";

type Revision = ResponsePurchaseOrderRevisionDetailDTO;
type Split = NonNullable<Revision["split"]>;

interface RevisionComparePanelProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** The current PO: its currency formats the values, and its number cell feeds the proposed print (U14). */
    po: ResponsePurchaseOrderDTO;
    revision: Revision | undefined;
    isLoading: boolean;
    isError: boolean;
    onRetry: () => void;
}

const GROUPS: ReadonlyArray<{ group: PurchaseOrderRevisionChangeGroupDTO; name: string }> = [
    { group: "HEADER", name: "Header" },
    { group: "LINE", name: "Baris" },
    { group: "CHARGE", name: "Biaya" },
    { group: "TERM", name: "Termin" },
];

/** ui.md → Perbandingan Revisi: "Usulan Rev <n>" for a row that still has no number, "Rev <n>" for an applied row. */
function titleText(po: ResponsePurchaseOrderDTO, revision: Revision): string {
    if (revision.revision_no !== null) return `Rev ${revision.revision_no}`;
    if (revision.status === "PENDING") return `Usulan Rev ${(po.revision_no ?? 0) + 1}`;
    return "Usulan Revisi";
}

function GroupRegion({ name, children }: { name: string; children: ReactNode }) {
    return (
        <section aria-label={name} className="flex flex-col gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{name}</h3>
            {children}
        </section>
    );
}

function ChangeTable({ changes, currency }: { changes: PurchaseOrderRevisionChangeDTO[]; currency: ResponsePurchaseOrderDTO["currency"] }) {
    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead>Field</TableHead>
                    <TableHead>Sebelum</TableHead>
                    <TableHead>Sesudah</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {changes.map((change, index) => {
                    const before = formatCompareValue(change, change.before, currency);
                    const after = formatCompareValue(change, change.after, currency);
                    return (
                        <TableRow key={`${change.key}-${change.line_slug ?? "po"}-${index}`}>
                            <TableCell className="whitespace-normal">
                                <span>{formatCompareLabel(change)}</span>
                                {/* One text for a screen reader: "before → after" (AC27, AC28). */}
                                <span className="sr-only">{`${before} → ${after}`}</span>
                            </TableCell>
                            <TableCell className="tabular-nums">{before}</TableCell>
                            <TableCell className="tabular-nums">{after}</TableCell>
                        </TableRow>
                    );
                })}
            </TableBody>
        </Table>
    );
}

function SplitLinesTable({ lines }: { lines: Split["lines"] }) {
    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead className="text-right">PO A</TableHead>
                    <TableHead className="text-right">PO B</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {lines.map((line) => (
                    <TableRow key={line.item_slug}>
                        <TableCell className="whitespace-normal">{line.item_name}</TableCell>
                        <TableCell className="text-right tabular-nums">{`${formatQuantity(Number(line.quantity_a), 4)} ${line.unit}`}</TableCell>
                        <TableCell className="text-right tabular-nums">{`${formatQuantity(Number(line.quantity_b), 4)} ${line.unit}`}</TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    );
}

function SplitChargesTable({ charges, currency }: { charges: Split["charges"]; currency: ResponsePurchaseOrderDTO["currency"] }) {
    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead>Biaya</TableHead>
                    <TableHead className="text-right">PO A</TableHead>
                    <TableHead className="text-right">PO B</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {charges.map((charge) => (
                    <TableRow key={charge.charge_slug}>
                        <TableCell className="whitespace-normal">{charge.label}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatCurrencyAmount(charge.amount_a, currency)}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatCurrencyAmount(charge.amount_b, currency)}</TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    );
}

function SplitTermsTable({ terms, currency }: { terms: Split["terms_b"]; currency: ResponsePurchaseOrderDTO["currency"] }) {
    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead>Persen</TableHead>
                    <TableHead>Jatuh Tempo</TableHead>
                    <TableHead className="text-right">Jumlah</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {terms.map((term, index) => (
                    <TableRow key={index}>
                        <TableCell className="tabular-nums">{formatPercentText(term.percent_of_total)}</TableCell>
                        <TableCell>{formatCompareDate(term.due_date)}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatCurrencyAmount(term.amount, currency)}</TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    );
}

function CompareGroups({ revision, currency }: { revision: Revision; currency: ResponsePurchaseOrderDTO["currency"] }) {
    const split = revision.split;
    const regions = GROUPS.flatMap(({ group, name }) => {
        const changes = revision.changes.filter((change) => change.group === group);
        const hasSplitLines = group === "LINE" && split !== null && split.lines.length > 0;
        const hasSplitCharges = group === "CHARGE" && split !== null && split.charges.length > 0;
        if (changes.length === 0 && !hasSplitLines && !hasSplitCharges) return [];
        return [
            <GroupRegion key={group} name={name}>
                {changes.length > 0 && <ChangeTable changes={changes} currency={currency} />}
                {hasSplitLines && <SplitLinesTable lines={split.lines} />}
                {hasSplitCharges && <SplitChargesTable charges={split.charges} currency={currency} />}
            </GroupRegion>,
        ];
    });
    if (split !== null && split.terms_b.length > 0) {
        regions.push(
            <GroupRegion key="terms-b" name="Termin PO B">
                <SplitTermsTable terms={split.terms_b} currency={currency} />
            </GroupRegion>,
        );
    }
    if (regions.length === 0) return <p className="text-sm text-muted-foreground">Tidak ada perubahan nilai</p>;
    return <>{regions}</>;
}

/**
 * The read-only side panel "Perbandingan Revisi" (ui.md U7, DS-F04; BR19). One region per group with a changed field: Header,
 * Baris, Biaya, Termin. A split adds the "PO A" and "PO B" columns and the terms of PO B (BR25). "Cetak Usulan" shows only for a
 * pending AMEND or SPLIT and prints from the `proposed` of the same read (U14); it sends no request.
 */
export function RevisionComparePanel({ open, onOpenChange, po, revision, isLoading, isError, onRetry }: RevisionComparePanelProps) {
    const [printError, setPrintError] = useState<string | null>(null);
    const canPrint = revision !== undefined && revision.status === "PENDING" && revision.type !== "CANCEL_REMAINDER" && revision.proposed !== null;

    // The popup opens in the click task, before any await (print-report anti-pattern).
    const printProposal = (): void => {
        if (revision === undefined || revision.proposed === null) return;
        setPrintError(null);
        printProposedPurchaseOrder(po, { proposed: revision.proposed, split: revision.split }).catch((error: unknown) => setPrintError(printFailureMessage(error)));
    };

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent side="right" className="w-full gap-0 sm:max-w-2xl">
                <SheetHeader>
                    <SheetTitle>Perbandingan Revisi</SheetTitle>
                    <SheetDescription asChild>
                        <div className="flex flex-col gap-1 text-xs">
                            {revision !== undefined && (
                                <>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-semibold text-foreground">{titleText(po, revision)}</span>
                                        <span>{PURCHASE_ORDER_REVISION_TYPE_LABELS[revision.type]}</span>
                                        <StatusPill className={PURCHASE_ORDER_REVISION_STATUS_STYLES[revision.status]}>{PURCHASE_ORDER_REVISION_STATUS_LABELS[revision.status]}</StatusPill>
                                    </div>
                                    <span>{`Alasan: ${revision.reason} · ${revision.requested_by_name ?? revision.requested_by} · ${formatWib(revision.requested_at)}`}</span>
                                </>
                            )}
                        </div>
                    </SheetDescription>
                </SheetHeader>
                <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4">
                    {isLoading && (
                        <div data-testid="revision-compare-loading" className="flex flex-col gap-3">
                            <Skeleton className="h-16 w-full" />
                            <Skeleton className="h-16 w-full" />
                        </div>
                    )}
                    {isError && (
                        <Alert variant="destructive">
                            <AlertDescription className="flex items-center justify-between gap-2">
                                <span>Perbandingan gagal dimuat</span>
                                <Button type="button" variant="outline" size="sm" onClick={onRetry}>Coba Lagi</Button>
                            </AlertDescription>
                        </Alert>
                    )}
                    {printError !== null && <Alert variant="destructive"><AlertDescription>{printError}</AlertDescription></Alert>}
                    {!isLoading && !isError && revision !== undefined && <CompareGroups revision={revision} currency={po.currency} />}
                </div>
                <SheetFooter className="flex-row justify-end gap-2">
                    {canPrint && <Button type="button" variant="outline" onClick={printProposal}>Cetak Usulan</Button>}
                    <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Tutup</Button>
                </SheetFooter>
            </SheetContent>
        </Sheet>
    );
}
