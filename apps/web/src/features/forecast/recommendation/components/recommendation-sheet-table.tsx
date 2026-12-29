import { Link } from "@tanstack/react-router";
import { recommendationUnitKey } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { STAGE_LABELS } from "@/components/signature/unit-stage";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { StatusPill } from "@/components/ui/status-pill";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatSignatureDate } from "@/lib/utils/print-signature";
import { BLOCKER_ACTION_TEXT, blockerLines, itemRowLine, ownersText } from "./blocker-text";
import { RecommendationStagePill } from "./recommendation-stage-pill";
import type { SheetRow } from "./recommendation-sheet-rows";

/** The stage of a row: the new-flow pill, or the old stage with "alur lama" for a unit that finishes in the old flow (BR20). */
function RowStage({ row, responsive }: { row: SheetRow; responsive?: boolean }) {
    if (row.flow === "RECOMMENDATION") return <RecommendationStagePill responsive={responsive} stage={row.stage} />;
    return <StatusPill className="border-border bg-muted text-muted-foreground">{STAGE_LABELS[row.stage]} (alur lama)</StatusPill>;
}

/** The popover that lists every line of every cause with its owner and action (BR24). */
function BlockerDetailPopover({ responsive, blockers, label }: { responsive?: boolean; blockers: SheetRow["blockers"]; label: string }) {
    return (
        <Popover>
            <PopoverTrigger asChild>
                <Button type="button" variant="outline" size="sm" className={responsive ? "min-h-9 px-2 text-xs max-md:min-h-11" : "h-6 px-2 text-xs"}>{label}</Button>
            </PopoverTrigger>
            <PopoverContent aria-label="Semua penghambat" className={responsive ? "max-h-[min(70dvh,var(--radix-popover-content-available-height))] w-[min(20rem,92vw)] overflow-auto [overflow-wrap:anywhere]" : "w-80"}>
                <ul className="flex flex-col gap-2 text-sm">
                    {blockers.map((blocker, index) => (
                        <li key={`${blocker.cause}-${index}`} className="flex flex-col gap-0.5">
                            {blockerLines(blocker, null).map((line, lineIndex) => <span key={`${lineIndex}-${line}`} className="font-medium text-foreground">{line}</span>)}
                            {(blocker.rows ?? []).map((item) => <span key={item.item_id} className="text-muted-foreground">{itemRowLine(item)}</span>)}
                            <span className="text-muted-foreground">Pemilik: {ownersText(blocker.owners)}. Aksi: {BLOCKER_ACTION_TEXT[blocker.action]}.</span>
                        </li>
                    ))}
                </ul>
            </PopoverContent>
        </Popover>
    );
}

/**
 * The cell "Penghambat": the first cause and a badge "+n" that opens every cause with its owner and action (BR24). One cause
 * that renders several lines (a PO with several lines) shows its headline and a "Rincian" button with the other lines (D3).
 */
function BlockerCell({ row, responsive }: { row: SheetRow; responsive?: boolean }) {
    const [first, ...rest] = row.blockers;
    if (!first) return <span className="text-muted-foreground">–</span>;
    // One blocker has no badge, so its owner and action show under its cause (R3-R1-F11, BR24).
    if (rest.length === 0) {
        return (
            <div className="flex flex-col">
                <div className="flex items-center gap-2">
                    <span className="text-sm">{blockerLines(first, null)[0]}</span>
                    {blockerLines(first, null).length > 1 && <BlockerDetailPopover responsive={responsive} blockers={row.blockers} label="Rincian" />}
                </div>
                <span className="text-xs text-muted-foreground">Pemilik: {ownersText(first.owners)}. Aksi: {BLOCKER_ACTION_TEXT[first.action]}.</span>
            </div>
        );
    }
    return (
        <div className="flex items-center gap-2">
            <span className="text-sm">{blockerLines(first, null)[0]}</span>
            <BlockerDetailPopover responsive={responsive} blockers={row.blockers} label={`+${rest.length}`} />
        </div>
    );
}

/**
 * The row action "Buka": it goes to the screen of the unit, and shows only for a reader of that screen (ui.md:308, DS-G04).
 * The Prodev screen needs `prodev:read`; the RM and Discontinue screens need `forecast:rm:read`.
 */
function OpenUnitLink({ row, onOpen, responsive }: { responsive?: boolean; row: SheetRow; onOpen: () => void }) {
    const { has } = usePermissions();
    const { kind, key, month, year } = row.unit;
    const label = responsive ? "Detail" : "Buka";
    const className = responsive ? "inline-flex min-h-11 items-center text-xs font-semibold text-primary hover:underline" : "text-sm font-semibold text-primary hover:underline";
    if (kind === "PRODEV") {
        if (!has(PERMISSIONS.prodev.read)) return null;
        return <Link to="/prodev/$id" params={{ id: key }} search={{ tab: "rekomendasi", month, year }} className={className} onClick={onOpen}>{label}</Link>;
    }
    if (!has(PERMISSIONS.forecastRm.read)) return null;
    if (kind === "DISCONTINUE") {
        return <Link to="/forecast/discontinue" search={{ tab: "material", month, year, page: 1, take: 20, order: "asc" }} className={className} onClick={onOpen}>{label}</Link>;
    }
    const group = RM_GROUPS.find((candidate) => candidate === key);
    return <Link to="/forecast/rm" search={{ group, start_month: month, start_year: year }} className={className} onClick={onOpen}>{label}</Link>;
}

const RM_GROUPS = ["FFO", "FP_IMPORT", "FP_LOCAL", "TESTER"] as const;

interface RecommendationSheetTableProps {
    responsive?: boolean;
    total?: number;
    rows: readonly SheetRow[];
    selectedKeys: ReadonlySet<string>;
    onToggle: (row: SheetRow, checked: boolean) => void;
    onToggleAll: (checked: boolean) => void;
    /** "Buka" was used: the Sheet closes, so the panel of the other unit is not hidden behind it (R3-R2-F5). */
    onOpenUnit: () => void;
}

/**
 * The table of the Sheet "Persetujuan Bulan" (ui.md → Persetujuan Bulan, row "Table row"). The row checkbox is enabled for
 * every row, whatever the stage: the bulk buttons decide which selected rows they take.
 */
export function RecommendationSheetTable({ responsive, total, rows, selectedKeys, onToggle, onToggleAll, onOpenUnit }: RecommendationSheetTableProps) {
    const allSelected = rows.length > 0 && rows.every((row) => selectedKeys.has(recommendationUnitKey(row.unit)));
    return (
        <>
        {responsive && <div className="flex items-center justify-between gap-2 text-xs font-semibold text-muted-foreground">
            <span>{total && total > rows.length ? `${rows.length} dari ${total}` : rows.length} rekomendasi</span>
            <Button type="button" variant="link" size="sm" className="h-11 px-1 text-xs"
                aria-description="Hanya rekomendasi yang dimuat pada tab ini" onClick={() => onToggleAll(!allSelected)}>
                {allSelected ? "Batalkan Semua" : "Pilih Semua"}
            </Button>
        </div>}
        <Table className={responsive ? "table-fixed bg-card max-md:block [&_td]:whitespace-normal [&_td]:[overflow-wrap:anywhere] [&_td]:text-xs [&_td]:px-2 [&_th]:px-2 [&_th]:whitespace-normal" : undefined}>
            <TableHeader className={responsive ? "max-md:sr-only" : undefined}>
                <TableRow>
                    <TableHead className={responsive ? "w-9 max-md:flex max-md:items-center" : "w-8"}>
                        {!responsive && <Checkbox aria-label="Pilih semua unit yang dimuat" checked={allSelected} onCheckedChange={(next) => onToggleAll(next === true)} />}
                    </TableHead>
                    {responsive ? <>
                        <TableHead className="w-[23%] max-md:flex max-md:w-auto max-md:items-center">Unit dan tahap</TableHead>
                        <TableHead className="w-[22%] max-md:sr-only">WO dan Draft PO</TableHead>
                        <TableHead className="max-md:sr-only">Tindak lanjut</TableHead>
                        <TableHead className="w-[17%] max-md:sr-only">Dibuat oleh</TableHead>
                        <TableHead className="w-16 max-md:sr-only"><span className="sr-only">Aksi</span></TableHead>
                    </> : <>
                        <TableHead>Unit</TableHead>
                        <TableHead>Tahap</TableHead>
                        <TableHead>WO</TableHead>
                        <TableHead>Priority</TableHead>
                        <TableHead>Non-Priority</TableHead>
                        <TableHead>Penghambat</TableHead>
                        <TableHead>Dibuat Oleh</TableHead>
                        <TableHead>Draft PO</TableHead>
                        <TableHead>Aksi</TableHead>
                    </>}
                </TableRow>
            </TableHeader>
            <TableBody className={responsive ? "max-md:block" : undefined}>
                {rows.map((row) => {
                    const key = recommendationUnitKey(row.unit);
                    const checkbox = <Checkbox aria-label={`Pilih ${row.label}`} checked={selectedKeys.has(key)} onCheckedChange={(next) => onToggle(row, next === true)} />;
                    return (
                        <TableRow key={key} className={responsive ? "data-[state=selected]:bg-muted data-[state=selected]:shadow-[inset_3px_0_var(--primary)] max-md:grid max-md:grid-cols-[2.5rem_minmax(0,1fr)_auto] max-md:gap-y-1 max-md:py-4 max-md:[&_td]:py-0" : undefined} data-state={selectedKeys.has(key) ? "selected" : undefined}>
                            <TableCell>
                                {responsive ? <label className="-mx-2 grid size-11 cursor-pointer place-items-center max-md:-my-3">{checkbox}</label> : checkbox}
                            </TableCell>
                            {responsive ? <>
                                <TableCell className="max-md:col-span-2">
                                    <div className="flex flex-col items-start gap-1.5 max-md:flex-row max-md:flex-wrap max-md:justify-between">
                                        <strong>{row.label}</strong>
                                        <RowStage responsive row={row} />
                                    </div>
                                </TableCell>
                                <TableCell className="tabular-nums max-md:col-start-2">
                                    <div className="font-medium">{row.work_order_count} WO · {row.draft_po_count} Draft PO</div>
                                    <div className="mt-1 text-muted-foreground">{row.priority_count} Prioritas · {row.non_priority_count} Nonprioritas</div>
                                </TableCell>
                            </> : <>
                                <TableCell className="font-semibold">{row.label}</TableCell>
                                <TableCell><RowStage row={row} /></TableCell>
                                <TableCell className="tabular-nums">{row.work_order_count}</TableCell>
                                <TableCell className="tabular-nums">{row.priority_count}</TableCell>
                                <TableCell className="tabular-nums">{row.non_priority_count}</TableCell>
                            </>}
                            <TableCell className={responsive ? "max-md:col-start-2 max-md:col-end-4 max-md:empty:hidden [&_.text-sm]:text-xs [&>div]:gap-1" : undefined}>{(!responsive || row.blockers.length > 0) && <BlockerCell row={row} responsive={responsive} />}</TableCell>
                            <TableCell className={responsive ? "max-md:col-start-2 max-md:col-end-4" : undefined}>
                                {responsive && row.maker && <span className="sr-only">Dibuat oleh </span>}
                                {row.maker ? (
                                    <div className={responsive ? "flex flex-col max-md:flex-row max-md:flex-wrap max-md:gap-x-2" : "flex flex-col"}>
                                        <span>{row.maker.signer_name}</span>
                                        <span className="text-xs text-muted-foreground">{formatSignatureDate(row.maker.signed_at, true)}</span>
                                    </div>
                                ) : <span className="text-muted-foreground">{responsive && row.stage === "DRAFT" && !row.blockers.length ? "Belum diajukan" : "–"}</span>}
                            </TableCell>
                            {!responsive && <TableCell className="tabular-nums">{row.draft_po_count}</TableCell>}
                            <TableCell className={responsive ? "text-right max-md:col-start-3 max-md:row-start-2" : undefined}><OpenUnitLink responsive={responsive} row={row} onOpen={onOpenUnit} /></TableCell>
                        </TableRow>
                    );
                })}
            </TableBody>
        </Table>
        </>
    );
}
