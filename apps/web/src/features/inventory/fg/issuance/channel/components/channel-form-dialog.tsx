import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Form } from "@/components/ui/form/main";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2 } from "lucide-react";
import { handleApiFormError } from "@/lib/utils/error";
import {
    RequestChannelSchema,
    type RequestChannelDTO,
} from "@erp/shared/inventory/fg/issuance/channel/channel.schema";
import { useFormIssuanceChannel, useIssuanceChannelList } from "../use.channel";
import type { ResponseChannelDTO } from "@erp/shared/inventory/fg/issuance/channel/channel.schema";

interface Props {
    id: number | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export function ChannelFormDialog({ id, open, onOpenChange }: Props) {
    const isEdit = id !== null;
    const { data } = useIssuanceChannelList({});
    const existing = data?.items.find((c) => c.id === id) as ResponseChannelDTO | undefined;
    const { create, update } = useFormIssuanceChannel();

    const form = useForm<RequestChannelDTO>({
        resolver: zodResolver(RequestChannelSchema),
        defaultValues: { code: "", name: "", is_active: true },
    });

    useEffect(() => {
        if (!open) return;
        if (isEdit && existing) {
            form.reset({ code: existing.code, name: existing.name, is_active: existing.is_active });
        } else {
            form.reset({ code: "", name: "", is_active: true });
        }
    }, [open, isEdit, existing, form]);

    const onSubmit = async (body: RequestChannelDTO) => {
        try {
            if (isEdit && id) {
                await update.mutateAsync({ id, body: { name: body.name, is_active: body.is_active } });
            } else {
                await create.mutateAsync(body);
            }
            onOpenChange(false);
        } catch (e) {
            handleApiFormError(e, form.setError);
        }
    };

    const pending = create.isPending || update.isPending;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle>{isEdit ? "Ubah Channel" : "Tambah Channel"}</DialogTitle>
                    <DialogDescription>
                        Master tipe pengeluaran FG. Kode channel tidak dapat diubah setelah dibuat.
                    </DialogDescription>
                </DialogHeader>
                <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
                    <div className="flex flex-col gap-1.5">
                        <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">Kode</Label>
                        <Input
                            {...form.register("code")}
                            placeholder="OFFLINE"
                            disabled={isEdit}
                            className={isEdit ? "bg-muted text-muted-foreground" : ""}
                        />
                        {form.formState.errors.code && (
                            <span className="text-xs text-destructive">{form.formState.errors.code.message}</span>
                        )}
                        {isEdit && (
                            <span className="text-[9px] text-slate-400">Kode bersifat permanen.</span>
                        )}
                    </div>
                    <div className="flex flex-col gap-1.5">
                        <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">Nama</Label>
                        <Input {...form.register("name")} placeholder="Offline" />
                        {form.formState.errors.name && (
                            <span className="text-xs text-destructive">{form.formState.errors.name.message}</span>
                        )}
                    </div>
                    <label className="flex items-center gap-2 text-xs font-medium text-foreground">
                        <input
                            type="checkbox"
                            {...form.register("is_active")}
                            className="h-4 w-4 rounded border-slate-300"
                        />
                        Aktif
                    </label>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            Batal
                        </Button>
                        <Button type="submit" disabled={pending} className="font-bold">
                            {pending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                            {isEdit ? "Simpan" : "Tambah"}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
