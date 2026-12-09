import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/utils";
import { formatLaunchPeriod } from "@/features/prodev/prodev.labels";
import { mergeMonths } from "@/features/prodev/prodev.months";
import { useProdevSales } from "@/features/prodev/use.projection";
import { TabState } from "./tab-state";

interface Props {
    id: string;
}

/** Penjualan tab: the sales copied from the reference FG, per member and month (BR3). */
export function SalesTab({ id }: Props) {
    const { data, isLoading, isError, refetch } = useProdevSales(id);
    const members = data?.members ?? [];
    const months = mergeMonths(members.map((member) => member.months));

    return (
        <TabState isLoading={isLoading} isError={isError} onRetry={() => void refetch()}>
            {months.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">Belum ada data penjualan.</p>
            ) : (
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>FG</TableHead>
                            {months.map(({ year, month }) => (
                                <TableHead key={`${year}-${month}`} className="text-right">
                                    {formatLaunchPeriod(month, year)}
                                </TableHead>
                            ))}
                            <TableHead className="text-right">Total</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {members.map((member) => {
                            const qtyByMonth = new Map(member.months.map((m) => [`${m.year}-${m.month}`, m.qty]));
                            const total = member.months.reduce((sum, m) => sum + m.qty, 0);
                            return (
                                <TableRow key={member.fg_slug}>
                                    <TableCell className="text-sm font-medium">{member.fg_name}</TableCell>
                                    {months.map(({ year, month }) => (
                                        <TableCell key={`${year}-${month}`} className="text-right text-sm tabular-nums">
                                            {formatNumber(qtyByMonth.get(`${year}-${month}`) ?? null)}
                                        </TableCell>
                                    ))}
                                    <TableCell className="text-right text-sm font-bold tabular-nums">{formatNumber(total)}</TableCell>
                                </TableRow>
                            );
                        })}
                    </TableBody>
                </Table>
            )}
        </TabState>
    );
}
