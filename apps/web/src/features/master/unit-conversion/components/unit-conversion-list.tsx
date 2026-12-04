import { useMemo } from "react";
import { Search } from "lucide-react";
import { Can } from "@/components/auth/can";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { PERMISSIONS } from "@/shared/permissions";
import { useActionUnitConversion, useUnitConversionList } from "../use.unit-conversion";
import { UNIT_CONVERSION_PAGE_SIZE } from "../unit-conversion.queries";
import { conversionColumns } from "./table/columns";

const noop = () => undefined;
type Props = { search: string; searchInput: string; onSearch: (value: string) => void; onOpen: (id?: number) => void };
export function UnitConversionList({ search, searchInput, onSearch, onOpen }: Props) {
    const list = useUnitConversionList({ search: search || undefined });
    const { deleteUnitConversion } = useActionUnitConversion();
    const columns = useMemo(
        () => conversionColumns((id) => onOpen(id), (id) => deleteUnitConversion.mutate(id)),
        [onOpen, deleteUnitConversion.mutate],
    );
    const items = list.data?.pages.flatMap((page) => page.items) ?? [];
    const total = list.data?.pages[0]?.total ?? 0;
    return <Card>
        <CardHeader className="p-4">
            <InputGroup className="w-full md:w-72">
                <InputGroupAddon><Search className="h-4 w-4" /></InputGroupAddon>
                <InputGroupInput
                    placeholder="Cari nama konversi..."
                    value={searchInput}
                    onChange={(event) => onSearch(event.target.value)}
                />
            </InputGroup>
        </CardHeader>
        <CardContent className="p-4">
            {list.isLoading ? <TableSkeleton /> : list.isError ? (
                <Alert variant="destructive"><AlertDescription>
                    Konversi tidak dapat dimuat. <Button variant="outline" onClick={() => void list.refetch()}>Coba lagi</Button>
                </AlertDescription></Alert>
            ) : items.length === 0 ? (
                <div className="flex flex-col items-center gap-2 p-8">
                    <p>{search ? "Konversi tidak ditemukan." : "Belum ada konversi satuan."}</p>
                    {!search && <Can perm={PERMISSIONS.master.unitCreate}>
                        <Button variant="outline" onClick={() => onOpen()}>Tambah Konversi</Button>
                    </Can>}
                </div>
            ) : (
                <DataTable
                    tableId="unit-conversion"
                    columns={columns}
                    data={items}
                    page={1}
                    pageSize={UNIT_CONVERSION_PAGE_SIZE}
                    total={total}
                    onPageChange={noop}
                    onPageSizeChange={noop}
                    showPagination={false}
                    virtualize={false}
                    getRowId={(row) => String(row.id)}
                    loadMore={{ total, hasNextPage: !!list.hasNextPage, isFetchingNextPage: list.isFetchingNextPage, onLoadMore: () => { void list.fetchNextPage(); } }}
                />
            )}
        </CardContent>
    </Card>;
}
