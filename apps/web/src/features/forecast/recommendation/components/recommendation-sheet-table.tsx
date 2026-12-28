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
function RowStage({ row }: { row: SheetRow }) {
    if (row.flow === "RECOMMENDATION") return <RecommendationStagePill stage={row.stage} />;
    return <StatusPill className="border-border bg-muted text-muted-foreground">{STAGE_LABELS[row.stage]} (alur lama)</StatusPill>;
}

/** The popover that lists every line of every cause with its owner and action (BR24). */
function BlockerDetailPopover({ blockers, label }: { blockers: SheetRow["blockers"]; label: string }) {
    return (
        <Popover>
            <PopoverTrigger asChild>
                <Button type="button" variant="outline" size="sm" className="h-6 px-2 text-xs">{label}</Button>
            </PopoverTrigger>
            <PopoverContent aria-label="Semua penghambat" className="w-80">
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
function BlockerCell({ row }: { row: SheetRow }) {
    const [first, ...rest] = row.blockers;
    if (!first) return <span className="text-muted-foreground">–</span>;
    // One blocker has no badge, so its owner and action show under its cause (R3-R1-F11, BR24).
    if (rest.length === 0) {
        return (
            <div className="flex flex-col">
                <div className="flex items-center gap-2">
                    <span className="text-sm">{blockerLines(first, null)[0]}</span>
                    {blockerLines(first, null).length > 1 && <BlockerDetailPopover blockers={row.blockers} label="Rincian" />}
                </div>
                <span className="text-xs text-muted-foreground">Pemilik: {ownersText(first.owners)}. Aksi: {BLOCKER_ACTION_TEXT[first.action]}.</span>
            </div>
        );
    }
    return (
        <div className="flex items-center gap-2">
            <span className="text-sm">{blockerLines(first, null)[0]}</span>
            <BlockerDetailPopover blockers={row.blockers} label={`+${rest.length}`} />
        </div>
    );
}

/**
 * The row action "Buka": it goes to the screen of the unit, and shows only for a reader of that screen (ui.md:308, DS-G04).
 * The Prodev screen needs `prodev:read`; the RM and Discontinue screens need `forecast:rm:read`.
 */
function OpenUnitLink({ row, onOpen }: { row: SheetRow; onOpen: () => void }) {
    const { has } = usePermissions();
    const { kind, key, month, year } = row.unit;
    const className = "text-sm font-semibold text-primary hover:underline";
    if (kind === "PRODEV") {
        if (!has(PERMISSIONS.prodev.read)) return null;
        return <Link to="/prodev/$id" params={{ id: key }} search={{ tab: "rekomendasi", month, year }} className={className} onClick={onOpen}>Buka</Link>;
    }
    if (!has(PERMISSIONS.forecastRm.read)) return null;
    if (kind === "DISCONTINUE") {
        return <Link to="/forecast/discontinue" search={{ tab: "material", month, year, page: 1, take: 20, order: "asc" }} className={className} onClick={onOpen}>Buka</Link>;
    }
    const group = RM_GROUPS.find((candidate) => candidate === key);
    return <Link to="/forecast/rm" search={{ group, start_month: month, start_year: year }} className={className} onClick={onOpen}>Buka</Link>;
}

const RM_GROUPS = ["FFO", "FP_IMPORT", "FP_LOCAL", "TESTER"] as const;

interface RecommendationSheetTableProps {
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
export function RecommendationSheetTable({ rows, selectedKeys, onToggle, onToggleAll, onOpenUnit }: RecommendationSheetTableProps) {
    const allSelected = rows.length > 0 && rows.every((row) => selectedKeys.has(recommendationUnitKey(row.unit)));
    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead className="w-8">
                        <Checkbox aria-label="Pilih semua unit yang dimuat" checked={allSelected} onCheckedChange={(next) => onToggleAll(next === true)} />
                    </TableHead>
                    <TableHead>Unit</TableHead>
                    <TableHead>Tahap</TableHead>
                    <TableHead>WO</TableHead>
                    <TableHead>Priority</TableHead>
                    <TableHead>Non-Priority</TableHead>
                    <TableHead>Penghambat</TableHead>
                    <TableHead>Dibuat Oleh</TableHead>
                    <TableHead>Draft PO</TableHead>
                    <TableHead>Aksi</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {rows.map((row) => {
                    const key = recommendationUnitKey(row.unit);
                    return (
                        <TableRow key={key} data-state={selectedKeys.has(key) ? "selected" : undefined}>
                            <TableCell>
                                <Checkbox aria-label={`Pilih ${row.label}`} checked={selectedKeys.has(key)} onCheckedChange={(next) => onToggle(row, next === true)} />
                            </TableCell>
                            <TableCell className="font-semibold">{row.label}</TableCell>
                            <TableCell><RowStage row={row} /></TableCell>
                            <TableCell className="tabular-nums">{row.work_order_count}</TableCell>
                            <TableCell className="tabular-nums">{row.priority_count}</TableCell>
                            <TableCell className="tabular-nums">{row.non_priority_count}</TableCell>
                            <TableCell><BlockerCell row={row} /></TableCell>
                            <TableCell>
                                {row.maker ? (
                                    <div className="flex flex-col">
                                        <span>{row.maker.signer_name}</span>
                                        <span className="text-xs text-muted-foreground">{formatSignatureDate(row.maker.signed_at, true)}</span>
                                    </div>
                                ) : <span className="text-muted-foreground">–</span>}
                            </TableCell>
                            <TableCell className="tabular-nums">{row.draft_po_count}</TableCell>
                            <TableCell><OpenUnitLink row={row} onOpen={onOpenUnit} /></TableCell>
                        </TableRow>
                    );
                })}
            </TableBody>
        </Table>
    );
}
