import type { QueryDiscontinuePeriodDTO, ResponseDiscontinueLossDTO } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatQuantity } from "@/lib/utils";
import { formatIdr } from "@/lib/utils/currency";
import { formatForecastPeriod } from "@/features/forecast/components/period-label";
import { DISCONTINUE_IN_QC_LABEL } from "../discontinue.labels";
import { useDiscontinueLoss } from "../use.discontinue";

export interface LossTarget {
    fg_slug: string;
    fg_code: string;
    fg_name: string;
}

interface Props {
    target: LossTarget;
    period: QueryDiscontinuePeriodDTO;
    onClose: () => void;
}

const money = (value: number | null): string => (value === null ? "—" : formatIdr(value));
const numberCell = "text-right tabular-nums text-sm";

function LossRows({ loss }: { loss: ResponseDiscontinueLossDTO }) {
    return (
        <div className="max-h-[50vh] overflow-auto rounded border">
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>RM</TableHead>
                        <TableHead className="text-right">Stok</TableHead>
                        <TableHead className="text-right">{DISCONTINUE_IN_QC_LABEL}</TableHead>
                        <TableHead className="text-right">Open PO</TableHead>
                        <TableHead className="text-right">Kebutuhan</TableHead>
                        <TableHead className="text-right">Perlu Beli</TableHead>
                        <TableHead className="text-right">Sisa Stok</TableHead>
                        <TableHead className="text-right">Harga</TableHead>
                        <TableHead className="text-right">Nilai Sisa</TableHead>
                        <TableHead className="text-right">Nilai Beli</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {loss.rows.length === 0 && (
                        <TableRow>
                            <TableCell colSpan={10} className="text-center text-sm text-muted-foreground">Resep FG ini tidak punya RM yang dihitung.</TableCell>
                        </TableRow>
                    )}
                    {loss.rows.map((row) => (
                        <TableRow key={row.rm_slug}>
                            <TableCell className="text-sm">
                                <span className="font-bold text-foreground">{row.rm_name}</span>
                                <span className="block text-[9px] text-muted-foreground">{`${row.rm_code ?? "—"} · ${row.uom ?? "—"}`}</span>
                            </TableCell>
                            <TableCell className={numberCell}>{formatQuantity(row.stock, 4)}</TableCell>
                            <TableCell className={numberCell}>{formatQuantity(row.in_qc, 4)}</TableCell>
                            <TableCell className={numberCell}>{formatQuantity(row.open_po, 4)}</TableCell>
                            <TableCell className={numberCell}>{formatQuantity(row.need, 4)}</TableCell>
                            <TableCell className={numberCell}>{formatQuantity(row.need_to_buy, 4)}</TableCell>
                            <TableCell className={numberCell}>{formatQuantity(row.remaining, 4)}</TableCell>
                            <TableCell className={numberCell}>{money(row.unit_price)}</TableCell>
                            <TableCell className={numberCell}>{money(row.remaining_value)}</TableCell>
                            <TableCell className={numberCell}>{money(row.purchase_value)}</TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
        </div>
    );
}

/** Loss check of one Discontinue FG: the stock left after the need, and what is still to buy (BR6). */
export function LossDialog({ target, period, onClose }: Props) {
    const { data: loss, isLoading, isError, error } = useDiscontinueLoss(target.fg_slug, period);

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="sm:max-w-5xl">
                <DialogHeader>
                    <DialogTitle>Cek Kerugian</DialogTitle>
                    <DialogDescription>{`${target.fg_code} · ${target.fg_name} — ${formatForecastPeriod(period.month, period.year)}`}</DialogDescription>
                </DialogHeader>
                {isLoading && (
                    <div className="flex flex-col gap-2" aria-busy="true" aria-label="Memuat cek kerugian">
                        <Skeleton className="h-8 w-full" />
                        <Skeleton className="h-8 w-full" />
                        <Skeleton className="h-8 w-full" />
                    </div>
                )}
                {isError && (
                    <p role="alert" className="rounded border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
                        {error.message || "Gagal memuat cek kerugian"}
                    </p>
                )}
                {loss && (
                    <div className="flex flex-col gap-3">
                        {!loss.anchor_valid && (
                            <p role="alert" className="rounded border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
                                Anchor tidak valid: semua kebutuhan FG ini dihitung 0. Atur anchor yang baru.
                            </p>
                        )}
                        {loss.missing_prices > 0 && (
                            <p role="status" className="rounded border border-warning/25 bg-warning/10 px-3 py-2 text-xs font-medium text-warning">
                                {`${loss.missing_prices} RM tanpa harga: supplier utama atau kurs belum ada. Nilainya tidak masuk total.`}
                            </p>
                        )}
                        <LossRows loss={loss} />
                        <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
                            <div>
                                <dt className="text-[10px] font-extrabold uppercase text-muted-foreground">Total nilai sisa stok</dt>
                                <dd className="font-bold tabular-nums text-foreground">{formatIdr(loss.remaining_value)}</dd>
                            </div>
                            <div>
                                <dt className="text-[10px] font-extrabold uppercase text-muted-foreground">Total nilai pembelian</dt>
                                <dd className="font-bold tabular-nums text-foreground">{formatIdr(loss.purchase_value)}</dd>
                            </div>
                        </dl>
                    </div>
                )}
                <DialogFooter>
                    <Button type="button" variant="outline" size="sm" onClick={onClose}>Tutup</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
