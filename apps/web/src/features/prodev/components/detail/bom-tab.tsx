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

/** BOM tab: the recipe lines of each member item (BR7). Prodev owns the recipe while the Projection is `OPEN`. */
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
                    <section key={member.item_id} aria-label={`BOM ${member.sku}`} className="flex flex-col gap-2">
                        <h3 className="text-sm font-bold text-foreground">
                            {member.sku}
                            <span className="ml-2 text-xs font-normal text-muted-foreground">{member.name}</span>
                        </h3>
                        {member.items.length === 0 ? (
                            <p className="text-sm text-muted-foreground">FG belum punya resep</p>
                        ) : (
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>SKU</TableHead>
                                        <TableHead>Material</TableHead>
                                        <TableHead className="text-right">Qty</TableHead>
                                        <TableHead>Satuan</TableHead>
                                        <TableHead>Hitung per ukuran</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {member.items.map((item, index) => (
                                        <TableRow key={item.id ?? `${item.component_item_id}:${index}`}>
                                            <TableCell className="text-sm font-bold">{item.component_sku}</TableCell>
                                            <TableCell className="text-sm">{item.component_name}</TableCell>
                                            <TableCell className="text-right text-sm tabular-nums">
                                                {formatQuantity(item.quantity, 6)}
                                            </TableCell>
                                            {/* The line unit; a line without one uses the item unit of the component (BR37). */}
                                            <TableCell className="text-sm">{item.unit ?? item.component_unit}</TableCell>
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
