import { useLayoutEffect, useRef, useState } from "react";
import type { RowSelectionState } from "@tanstack/react-table";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { useSetAtom } from "jotai";
import { ITEM_STATUS } from "@erp/shared";
import {
    FG_BULK_STATUS_MAX_SELECTION,
    RequestFGBulkStatusSchema,
    type FGBulkStatusBlockedDetailsDTO,
    type RequestFGBulkStatusDTO,
    type ResponseFGBulkStatusDTO,
} from "@erp/shared/inventory/fg/fg.schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { SelectForm } from "@/components/ui/form/select";
import { handleApiFormError } from "@/lib/utils/error";
import { errorAtom } from "@/shared/store";
import { FG_STATUS_LABEL } from "../fg.labels";
import { readFGBulkStatusBlockedDetails } from "../use.fg";

const STATUS_OPTIONS = ITEM_STATUS.map((value) => ({ value, label: FG_STATUS_LABEL[value] }));

interface Props {
    selection: RowSelectionState;
    slugs: string[];
    isPending: boolean;
    onApply: (body: RequestFGBulkStatusDTO) => Promise<ResponseFGBulkStatusDTO>;
    onApplied: (selection: RowSelectionState) => void;
    onRemoveBlockers: (slugs: string[]) => void;
}

export function FGBulkStatusDialog({ selection, slugs, isPending, onApply, onApplied, onRemoveBlockers }: Props) {
    const [snapshot, setSnapshot] = useState<RowSelectionState | null>(null);
    const [blocked, setBlocked] = useState<FGBulkStatusBlockedDetailsDTO>();
    const activeSnapshot = useRef<RowSelectionState | null>(null);
    const submitting = useRef(false);
    const setError = useSetAtom(errorAtom);
    const form = useForm<RequestFGBulkStatusDTO>({ resolver: zodResolver(RequestFGBulkStatusSchema) });
    const status = useWatch({ control: form.control, name: "status" });
    const overLimit = slugs.length > FG_BULK_STATUS_MAX_SELECTION;
    const open = snapshot === selection && slugs.length > 0 && !overLimit;
    const busy = isPending || form.formState.isSubmitting;

    // Validation and submission can finish after the dialog closes or its selection changes.
    useLayoutEffect(() => {
        activeSnapshot.current = open ? snapshot : null;
        return () => { activeSnapshot.current = null; };
    }, [open, snapshot]);

    function closeDialog() {
        activeSnapshot.current = null;
        setSnapshot(null);
    }

    function handleOpenChange(nextOpen: boolean) {
        if (busy || submitting.current) return;
        if (!nextOpen) {
            closeDialog();
            return;
        }
        if (overLimit || slugs.length === 0) return;
        form.reset({ slugs: [...slugs] });
        setBlocked(undefined);
        setSnapshot(selection);
    }

    async function submit(body: RequestFGBulkStatusDTO) {
        if (!snapshot || activeSnapshot.current !== snapshot || submitting.current || isPending) return;
        submitting.current = true;
        setBlocked(undefined);
        try {
            await onApply(body);
            if (activeSnapshot.current === snapshot) {
                closeDialog();
                onApplied(snapshot);
            }
        } catch (error) {
            if (activeSnapshot.current !== snapshot) return;
            const details = readFGBulkStatusBlockedDetails(error);
            if (details) {
                setBlocked(details);
                return;
            }
            const handled = handleApiFormError<RequestFGBulkStatusDTO>(
                error,
                (path, fieldError) => form.setError(path === "status" ? "status" : "root.server", fieldError),
                { onUnmappedIssue: (message) => form.setError("root.server", { type: "server", message }) },
            );
            if (!handled) setError({ message: "Gagal mengubah status produk. Coba lagi." });
        } finally {
            submitting.current = false;
        }
    }

    function removeBlockers() {
        if (!blocked || !snapshot || activeSnapshot.current !== snapshot || busy) return;
        closeDialog();
        onRemoveBlockers(blocked.blocked.map(({ slug }) => slug));
    }

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogTrigger asChild>
                <Button type="button" variant="outline" size="sm" className="h-8 text-xs font-bold" disabled={overLimit || busy}>
                    Ubah Status
                </Button>
            </DialogTrigger>
            {overLimit && (
                <span className="text-xs font-medium text-muted-foreground">
                    Maksimal {FG_BULK_STATUS_MAX_SELECTION} produk per perubahan
                </span>
            )}
            <DialogContent className="sm:max-w-md" showCloseButton={false}>
                <DialogHeader>
                    <DialogTitle>Ubah Status Produk</DialogTitle>
                    <DialogDescription>
                        {slugs.length} produk terpilih. Pilihan dapat mencakup produk dari halaman lain.
                    </DialogDescription>
                </DialogHeader>
                <Form methods={form} onSubmit={form.handleSubmit(submit)} className="space-y-4">
                    <SelectForm
                        name="status"
                        label="Status baru"
                        placeholder="Pilih status"
                        options={STATUS_OPTIONS}
                        error={form.formState.errors.status}
                        onValueChange={() => setBlocked(undefined)}
                        disabled={busy}
                    />
                    {form.formState.errors.root?.server?.message && (
                        <p role="alert" className="text-sm text-destructive">{form.formState.errors.root.server.message}</p>
                    )}
                    {blocked && (
                        <div className="space-y-2 rounded-md border border-border p-3 text-sm">
                            <p role="alert" className="font-medium text-destructive">Status produk terpilih belum diubah.</p>
                            <ul className="max-h-40 space-y-1 overflow-y-auto">
                                {blocked.blocked.map(({ slug, sku, reason }) => (
                                    <li key={slug} className="break-words">
                                        <span className="font-medium">{sku ?? slug}</span>
                                        <span className="block text-xs text-muted-foreground">
                                            {reason === "UNAVAILABLE" ? "Produk tidak tersedia" : "Status produk terkunci"}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={removeBlockers}>
                                Keluarkan dari pilihan
                            </Button>
                        </div>
                    )}
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => handleOpenChange(false)} disabled={busy}>
                            Batal
                        </Button>
                        <Button type="submit" disabled={!open || !status || busy}>
                            {busy ? "Memproses..." : "Ubah Status"}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
