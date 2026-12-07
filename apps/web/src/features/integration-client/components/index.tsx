import { useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { TableLoadError } from "@/components/table-load-error";
import type { ResponseIntegrationClientDTO } from "@erp/shared/integration/client/client.schema";
import { useIntegrationClientTableState, useIntegrationClients } from "../use.integration-client";
import { IntegrationClientColumns } from "./table/columns";
import { IntegrationClientFormDialog } from "./integration-client-form-dialog";

export function IntegrationClientList() {
    usePageTitle("Integrasi API");
    const table = useIntegrationClientTableState();
    const { clients, isLoading, isFetching, isError, refetch } = useIntegrationClients(table.queryParams);
    const [formOpen, setFormOpen] = useState(false);
    const columns = useMemo(() => IntegrationClientColumns(), []);

    return (
        <div className="flex w-full flex-col gap-5">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">Integrasi API</h1>
                    <p className="text-sm text-muted-foreground">Client server-to-server (POS, Ecommerce) dan API key-nya.</p>
                </div>
                <Can perm={PERMISSIONS.system.integrationManage}>
                    <Button size="sm" className="font-bold shadow-none" onClick={() => setFormOpen(true)}>
                        <Plus className="mr-2 size-4" /> Tambah Client
                    </Button>
                </Can>
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6">
                    <InputGroup className="w-full bg-card md:w-72">
                        <InputGroupAddon><Search className="size-4 text-muted-foreground" /></InputGroupAddon>
                        <InputGroupInput placeholder="Cari kode atau nama client..." value={table.search} className="h-9 text-xs font-medium"
                            onChange={(event) => table.setSearch(event.target.value)} aria-label="Cari client integrasi" />
                    </InputGroup>
                </CardHeader>
                <CardContent className="border-t border-border p-6">
                    {isError ? (
                        <TableLoadError object="client integrasi" onRetry={() => void refetch()} />
                    ) : isLoading || isFetching ? (
                        <TableSkeleton />
                    ) : (
                        <DataTable
                            tableId="integration-client-table"
                            columns={columns}
                            data={clients?.items ?? []}
                            page={table.queryParams.page ?? 1}
                            pageSize={table.queryParams.take ?? 25}
                            total={clients?.total ?? 0}
                            onPageChange={table.setPage}
                            onPageSizeChange={table.setPageSize}
                            getRowId={(row: ResponseIntegrationClientDTO) => row.code}
                        />
                    )}
                </CardContent>
            </Card>

            <IntegrationClientFormDialog client={null} open={formOpen} onOpenChange={setFormOpen} />
        </div>
    );
}
