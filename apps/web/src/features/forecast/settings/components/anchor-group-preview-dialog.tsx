import { useMemo, useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { formatNumber } from "@/lib/utils";
import { useAnchorGroupPreview } from "@/features/forecast/settings/use.anchor-group";

const MONTH_NAMES = [
    "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
    "Jul", "Ags", "Sep", "Okt", "Nov", "Des",
];

interface AnchorGroupPreviewDialogProps {
    groupId: number | null;
    groupName?: string;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export function AnchorGroupPreviewDialog({
    groupId,
    groupName,
    open,
    onOpenChange,
}: AnchorGroupPreviewDialogProps) {
    const now = new Date();
    const [month, setMonth] = useState<number>(now.getMonth() + 1);
    const [year, setYear] = useState<number>(now.getFullYear());

    const { data: preview, isLoading, isError } = useAnchorGroupPreview(
        open && groupId ? groupId : undefined,
        open && groupId ? { month, year } : undefined,
    );

    const yearOptions = useMemo(() => {
        const currentYear = now.getFullYear();
        return [currentYear - 1, currentYear, currentYear + 1, currentYear + 2];
    }, []);

    const titleMonth = MONTH_NAMES[month - 1] ?? String(month);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-2xl">
                <DialogHeader>
                    <DialogTitle className="text-base font-bold text-foreground">
                        Preview {preview?.group_name || groupName || "Grup Anchor"} — {titleMonth} {year}
                    </DialogTitle>
                </DialogHeader>

                <div className="flex items-center gap-3 py-2">
                    <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-muted-foreground">Bulan:</span>
                        <Select
                            value={String(month)}
                            onValueChange={(val) => setMonth(Number(val))}
                        >
                            <SelectTrigger className="h-8 w-24 text-xs">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {MONTH_NAMES.map((name, idx) => (
                                    <SelectItem key={name} value={String(idx + 1)} className="text-xs">
                                        {name}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-muted-foreground">Tahun:</span>
                        <Select
                            value={String(year)}
                            onValueChange={(val) => setYear(Number(val))}
                        >
                            <SelectTrigger className="h-8 w-28 text-xs">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {yearOptions.map((y) => (
                                    <SelectItem key={y} value={String(y)} className="text-xs">
                                        {y}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                </div>

                {isLoading ? (
                    <div className="flex flex-col gap-2 py-4">
                        <Skeleton className="h-8 w-full" />
                        <Skeleton className="h-8 w-full" />
                        <Skeleton className="h-8 w-full" />
                    </div>
                ) : isError || !preview ? (
                    <div className="rounded-md border border-destructive/20 bg-destructive/10 p-4 text-center text-xs text-destructive">
                        Gagal memuat preview grup anchor. Pastikan konfigurasi grup valid.
                    </div>
                ) : (
                    <div className="flex flex-col gap-4">
                        <div className="overflow-hidden rounded-md border border-border">
                            <Table>
                                <TableHeader className="bg-muted">
                                    <TableRow>
                                        <TableHead className="text-[9px] uppercase">Member</TableHead>
                                        <TableHead className="text-right text-[9px] uppercase">Demand FG (pcs)</TableHead>
                                        <TableHead className="text-right text-[9px] uppercase">Kebutuhan RM (pcs)</TableHead>
                                        <TableHead className="text-right text-[9px] uppercase">Lembar</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {preview.members.length === 0 ? (
                                        <TableRow>
                                            <TableCell colSpan={4} className="py-4 text-center text-xs text-muted-foreground">
                                                Tidak ada member RM
                                            </TableCell>
                                        </TableRow>
                                    ) : (
                                        preview.members.map((member) => (
                                            <TableRow key={member.rm_slug}>
                                                <TableCell className="text-xs font-medium text-foreground">
                                                    <div>{member.rm_name}</div>
                                                    {member.rm_barcode && (
                                                        <div className="font-mono text-[10px] text-muted-foreground">
                                                            {member.rm_barcode}
                                                        </div>
                                                    )}
                                                </TableCell>
                                                <TableCell className="text-right font-mono text-xs tabular-nums text-foreground">
                                                    {formatNumber(member.fg_net_demand)}
                                                </TableCell>
                                                <TableCell className="text-right font-mono text-xs tabular-nums text-foreground">
                                                    {formatNumber(member.rm_uncovered_need)}
                                                </TableCell>
                                                <TableCell className="text-right font-mono text-xs tabular-nums text-foreground">
                                                    {formatNumber(member.sheets)}
                                                </TableCell>
                                            </TableRow>
                                        ))
                                    )}
                                </TableBody>
                            </Table>
                        </div>

                        <div className="rounded-md border border-border bg-muted/50 p-3 text-xs text-muted-foreground">
                            <span className="font-semibold text-foreground">Total anchor: </span>
                            {formatNumber(preview.anchor.sheets)} {preview.anchor_unit_label} ·{" "}
                            {formatNumber(preview.anchor.packs)} pack ·{" "}
                            {formatNumber(preview.anchor.stock_unit_need)} KG
                        </div>
                    </div>
                )}

                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>
                        Tutup
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
