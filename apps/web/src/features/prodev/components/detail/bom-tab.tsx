import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatQuantity } from "@/lib/utils";
import { useProdevBom } from "@/features/prodev/use.projection";
import { TabState } from "./tab-state";

interface Props {
    id: string;
    canEdit: boolean;
    /** Opens the Projection modal at step 3. */
    onEditBom: () => void;
}

/** BOM tab: the BOM lines of each member (BR15). Prodev owns the BOM while the Projection is `OPEN`. */
export function BomTab({ id, canEdit, onEditBom }: Props) {
    const { data, isLoading, isError, refetch } = useProdevBom(id);
    const members = data?.members ?? [];

    return (
        <TabState isLoading={isLoading} isError={isError} onRetry={() => void refetch()}>
            <div className="flex flex-col gap-5">
                {canEdit && (
                    <Button size="sm" variant="outline" className="w-fit" onClick={onEditBom}>
                        Edit BOM
                    </Button>
                )}
                {members.map((member) => (
                    <section key={member.fg_slug} aria-label={`BOM ${member.fg_name}`} className="flex flex-col gap-2">
                        <h3 className="text-sm font-bold text-foreground">
                            {member.fg_name}
                            {member.fg_code && (
                                <span className="ml-2 text-xs font-normal text-muted-foreground">{member.fg_code}</span>
                            )}
                        </h3>
                        {member.items.length === 0 ? (
                            <p className="text-sm text-muted-foreground">FG belum punya BOM</p>
                        ) : (
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>RM</TableHead>
                                        <TableHead className="text-right">Qty</TableHead>
                                        <TableHead>Satuan</TableHead>
                                        <TableHead>Hitung per ukuran</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {member.items.map((item, index) => (
                                        <TableRow key={`${item.rm_slug}:${index}`}>
                                            <TableCell className="text-sm">
                                                {item.rm_barcode ? `${item.rm_name} · ${item.rm_barcode}` : item.rm_name}
                                            </TableCell>
                                            <TableCell className="text-right text-sm tabular-nums">
                                                {formatQuantity(item.quantity, 6)}
                                            </TableCell>
                                            <TableCell className="text-sm">{item.rm_unit ?? "—"}</TableCell>
                                            <TableCell className="text-sm">{item.use_size_calc ? "Ya" : "Tidak"}</TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        )}
                    </section>
                ))}
            </div>
        </TabState>
    );
}
