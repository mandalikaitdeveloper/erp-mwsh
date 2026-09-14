import { useMemo, useState } from "react";
import { Can } from "@/components/auth/can";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { FilterX, Plus, Search } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SelectFilter } from "@/components/ui/form/select";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable } from "@/components/ui/table/data";
import { usePageTitle } from "@/components/providers/page-title";
import { useUserQuery, useUserTableState } from "../use.user";
import { usePositionOptions } from "../user.position";
import { STATUS_OPTIONS, USER_STATUS, type ResponseUserDTO } from "../user.schema";
import { UserColumns, type UserRowAction } from "./table/columns";
import { CreateUserDialog } from "./dialogs/create";
import { EditProfileDialog } from "./dialogs/edit-profile";
import { ChangePositionDialog } from "./dialogs/change-position";
import { ChangeStatusDialog } from "./dialogs/change-status";
import { ResetPasswordDialog } from "./dialogs/reset-password";
import { HardDeleteDialog } from "./dialogs/hard-delete";
import { SuspendDialog } from "./dialogs/suspend";
import { UnsuspendDialog } from "./dialogs/unsuspend";

type ActiveAction = { user: ResponseUserDTO; action: UserRowAction } | null;

export function UserManagementPage() {
    usePageTitle("Manajemen User");

    const table = useUserTableState();
    const { has } = usePermissions();
    const { items, total, isLoading, isFetching } = useUserQuery(table.queryParams);
    const { options: positionOptions, isLoading: positionsLoading } = usePositionOptions();

    const [createOpen, setCreateOpen] = useState(false);
    const [active, setActive] = useState<ActiveAction>(null);
    const closeAction = () => setActive(null);

    const columns = useMemo(
        () => UserColumns({ onAction: (user, action) => setActive({ user, action }), can: has }),
        [has],
    );

    const hasActiveFilters =
        Boolean(table.search) || Boolean(table.status) || Boolean(table.positionId);

    const resetFilters = () => {
        table.setSearch("");
        table.setStatus(undefined);
        table.setPosition(undefined);
    };

    return (
        <div className="flex w-full flex-col gap-6">
            <div className="flex items-center justify-between">
                <div className="flex flex-col gap-1">
                    <h1 className="text-2xl md:text-[28px] font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent">
                        Manajemen User
                    </h1>
                    <p className="text-sm text-muted-foreground">
                        Kelola akun, posisi, status, dan password user ERP.
                    </p>
                </div>
                <Can perm={PERMISSIONS.user.create}>
                    <Button onClick={() => setCreateOpen(true)}>
                        <Plus className="size-4" /> Tambah User
                    </Button>
                </Can>
            </div>

            <Card className="border-border rounded-md shadow-none">
                <CardContent className="p-4 md:p-6 space-y-4">
                    <div className="bg-muted/50 p-4 rounded-md border border-border space-y-3">
                        <div className="grid grid-cols-2 gap-2 md:grid-cols-[1fr_auto_auto_auto] md:items-center">
                            <div className="relative col-span-2 md:col-span-1">
                                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                                <Input
                                    placeholder="Cari email atau nama..."
                                    value={table.search}
                                    onChange={(e) => table.setSearch(e.target.value)}
                                    className="h-9 text-xs font-medium pl-9 bg-card"
                                />
                            </div>
                            <SelectFilter
                                value={table.status ?? null}
                                onChange={(v) => table.setStatus(v as (typeof USER_STATUS)[number])}
                                onReset={() => table.setStatus(undefined)}
                                options={STATUS_OPTIONS}
                                placeholder="Semua Status"
                                className="min-w-[140px]"
                            />
                            <SelectFilter
                                value={table.positionId ?? null}
                                onChange={(v) => table.setPosition(String(v))}
                                onReset={() => table.setPosition(undefined)}
                                options={positionOptions}
                                isLoading={positionsLoading}
                                canSearching
                                placeholder="Semua Posisi"
                                className="min-w-[140px]"
                            />
                            {hasActiveFilters && (
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={resetFilters}
                                    className="h-9 px-3 font-bold text-muted-foreground hover:text-foreground"
                                >
                                    <FilterX className="h-4 w-4 mr-2" /> Reset
                                </Button>
                            )}
                        </div>
                    </div>

                    <div className="border-t border-border pt-4">
                        {isLoading ? (
                            <Skeleton className="h-64 w-full rounded-md" />
                        ) : (
                            <DataTable
                                tableId="user-management-list"
                                columns={columns}
                                data={items}
                                page={table.page}
                                pageSize={table.take}
                                total={total}
                                onPageChange={table.setPage}
                                onPageSizeChange={table.setPageSize}
                            />
                        )}
                        {isFetching && !isLoading ? (
                            <p className="text-xs text-muted-foreground mt-2">Memperbarui data…</p>
                        ) : null}
                    </div>
                </CardContent>
            </Card>

            <CreateUserDialog open={createOpen} onClose={() => setCreateOpen(false)} />

            {active?.action === "edit" ? (
                <EditProfileDialog user={active.user} open onClose={closeAction} />
            ) : null}
            {active?.action === "position" ? (
                <ChangePositionDialog user={active.user} open onClose={closeAction} />
            ) : null}
            {active?.action === "status" ? (
                <ChangeStatusDialog user={active.user} open onClose={closeAction} />
            ) : null}
            {active?.action === "reset" ? (
                <ResetPasswordDialog user={active.user} open onClose={closeAction} />
            ) : null}
            {active?.action === "suspend" ? (
                <SuspendDialog user={active.user} open onClose={closeAction} />
            ) : null}
            {active?.action === "unsuspend" ? (
                <UnsuspendDialog user={active.user} open onClose={closeAction} />
            ) : null}
            {active?.action === "hard-delete" ? (
                <HardDeleteDialog user={active.user} open onClose={closeAction} />
            ) : null}
        </div>
    );
}
