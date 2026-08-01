import { useEffect, useMemo, useState } from "react";
import { Plus, Search, Pencil, EyeOff, Trash2 } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import type { ColumnDef } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { Can } from "@/components/auth/can";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { useDebounce } from "@/shared/hooks";
import { handleApiFormError } from "@/lib/utils/error";
import { ParseDate } from "@/lib/utils";
import { useDivisions, useFormDivision, useActionDivision } from "../use.division";
import type { ResponseDivisionDTO } from "@erp/shared/rbac/division/division.schema";
import { RequestDivisionSchema, type RequestDivisionDTO } from "../division.schema";

const TAKE = 20;

export function DivisionPanel() {
    const { has } = usePermissions();
    const canManage = has(PERMISSIONS.system.divisionManage);

    const [searchInput, setSearchInput] = useState("");
    const search = useDebounce(searchInput, 500);
    const [page, setPage] = useState(1);
    useEffect(() => { setPage(1); }, [search]);

    const { data, total, isLoading, isFetching } = useDivisions({
        page,
        take: TAKE,
        search: search || undefined,
    });
    const { hide, hardDelete } = useActionDivision();

    const [createOpen, setCreateOpen] = useState(false);
    const [editing, setEditing] = useState<ResponseDivisionDTO | null>(null);

    const columns = useMemo<ColumnDef<ResponseDivisionDTO>[]>(() => {
        const cols: ColumnDef<ResponseDivisionDTO>[] = [
            {
                id: "name",
                header: () => <span className="text-[9px] font-black uppercase">NAMA DIVISI</span>,
                cell: ({ row }) => (
                    <span className="text-sm font-bold capitalize">{row.original.name}</span>
                ),
            },
            {
                id: "slug",
                header: () => <span className="text-[9px] font-black uppercase">SLUG</span>,
                cell: ({ row }) => (
                    <span className="font-mono text-[10px] text-muted-foreground">{row.original.slug}</span>
                ),
            },
            {
                id: "created",
                header: () => <span className="text-[9px] font-black uppercase">DIBUAT</span>,
                cell: ({ row }) => (
                    <span className="text-xs text-muted-foreground">{ParseDate(row.original.created_at)}</span>
                ),
            },
        ];
        if (canManage) {
            cols.push({
                id: "actions",
                header: () => <span className="text-[9px] font-black uppercase">AKSI</span>,
                cell: ({ row }) => (
                    <div className="flex items-center gap-1">
                        <Button
                            variant="outline"
                            size="sm"
                            className="h-7 px-2 text-[10px] font-bold text-info hover:bg-info/10 border-info/25"
                            onClick={() => setEditing(row.original)}
                        >
                            <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
                        </Button>
                        <ConfirmDialog
                            title="Sembunyikan Divisi"
                            description={`Sembunyikan divisi "${row.original.name}"? Divisi akan hilang dari daftar (soft-delete).`}
                            confirmLabel="Sembunyikan"
                            onConfirm={async () => { await hide.mutateAsync(row.original.id); }}
                            trigger={
                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <Button variant="outline" size="sm" className="h-7 w-7 p-0">
                                            <EyeOff className="h-3.5 w-3.5" />
                                        </Button>
                                    </TooltipTrigger>
                                    <TooltipContent side="top">Sembunyikan</TooltipContent>
                                </Tooltip>
                            }
                        />
                        <ConfirmDialog
                            title="Hapus Permanen"
                            description={`Hapus permanen divisi "${row.original.name}"? Tindakan ini tidak bisa dibatalkan.`}
                            confirmLabel="Hapus Permanen"
                            variant="destructive"
                            onConfirm={async () => { await hardDelete.mutateAsync(row.original.id); }}
                            trigger={
                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10 border-destructive/30"
                                        >
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </Button>
                                    </TooltipTrigger>
                                    <TooltipContent side="top">Hapus permanen</TooltipContent>
                                </Tooltip>
                            }
                        />
                    </div>
                ),
            });
        }
        return cols;
        // mutation objects aren't stable refs in RQ v5; .mutateAsync is — gate on canManage only.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [canManage]);

    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <InputGroup className="w-full md:w-72">
                    <InputGroupAddon><Search className="h-4 w-4" /></InputGroupAddon>
                    <InputGroupInput
                        placeholder="Cari nama divisi..."
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                    />
                </InputGroup>
                <Can perm={PERMISSIONS.system.divisionManage}>
                    <Button size="sm" className="font-bold bg-primary text-primary-foreground w-fit" onClick={() => setCreateOpen(true)}>
                        <Plus className="h-4 w-4 mr-2" /> Tambah Divisi
                    </Button>
                </Can>
            </div>

            {isLoading || isFetching ? (
                <TableSkeleton />
            ) : (
                <DataTable<ResponseDivisionDTO, unknown>
                    tableId="rbac-division-table"
                    columns={columns}
                    data={data}
                    page={page}
                    pageSize={TAKE}
                    total={total}
                    onPageChange={setPage}
                    onPageSizeChange={() => {}}
                />
            )}

            <DivisionFormDialog
                open={createOpen}
                onOpenChange={setCreateOpen}
                title="Tambah Divisi"
            />
            <DivisionFormDialog
                open={editing !== null}
                onOpenChange={(v) => { if (!v) setEditing(null); }}
                title="Edit Divisi"
                defaultValues={editing ?? undefined}
            />
        </div>
    );
}

function divisionSlugify(value: string): string {
    return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function DivisionFormDialog({ open, onOpenChange, title, defaultValues }: {
    open: boolean;
    onOpenChange: (v: boolean) => void;
    title: string;
    defaultValues?: ResponseDivisionDTO;
}) {
    const { create, update } = useFormDivision();
    const isEdit = defaultValues !== undefined;
    const form = useForm<z.input<typeof RequestDivisionSchema>, unknown, RequestDivisionDTO>({
        resolver: zodResolver(RequestDivisionSchema),
        defaultValues: { name: "", slug: "" },
    });

    useEffect(() => {
        if (open) form.reset({ name: defaultValues?.name ?? "", slug: defaultValues?.slug ?? "" });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, defaultValues]);

    const handleName = (value: string) => {
        if (isEdit) return;
        const cur = form.getValues("slug");
        if (cur === "" || cur === divisionSlugify(form.getValues("name"))) {
            form.setValue("slug", divisionSlugify(value));
        }
    };

    const onSubmit = async (d: RequestDivisionDTO) => {
        try {
            if (isEdit) await update.mutateAsync({ id: defaultValues!.id, body: d });
            else await create.mutateAsync(d);
            form.reset();
            onOpenChange(false);
        } catch (e) {
            handleApiFormError(e, form.setError);
        }
    };

    const isPending = create.isPending || update.isPending;

    return (
        <Dialog open={open} onOpenChange={(v) => { if (!v) form.reset(); onOpenChange(v); }}>
            <DialogContent className="sm:max-w-sm">
                <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
                <Form methods={form} onSubmit={form.handleSubmit(onSubmit)}>
                    <div className="flex flex-col gap-3 py-2">
                        <InputForm
                            required
                            control={form.control}
                            name="name"
                            label="NAMA DIVISI"
                            placeholder="Contoh: Operasional"
                            error={form.formState.errors.name}
                            onChange={(e) => handleName(e.target.value)}
                        />
                        <InputForm
                            required
                            control={form.control}
                            name="slug"
                            label="SLUG"
                            placeholder="huruf-kecil-tanda-hubung"
                            error={form.formState.errors.slug}
                        />
                    </div>
                    <DialogFooter className="mt-4 gap-2 sm:gap-0">
                        <Button variant="outline" size="sm" type="button" onClick={() => { form.reset(); onOpenChange(false); }}>Batal</Button>
                        <Button size="sm" type="submit" disabled={isPending} className="font-bold bg-success hover:bg-success text-success-foreground">
                            {isPending ? "Menyimpan..." : "Simpan"}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
