import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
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
import { Loader2, AlertTriangle } from "lucide-react";
import { handleApiFormError } from "@/lib/utils/error";
import { ApiClientError } from "@/lib/api";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import {
    RequestIssuanceChannelSchema,
    type RequestIssuanceChannelDTO,
} from "@erp/shared/inventory/issuance/channel/channel.schema";
import { useFormIssuanceChannel } from "../use.channel";
import type { ResponseIssuanceChannelDTO } from "@erp/shared/inventory/issuance/channel/channel.schema";

interface Props {
    channel: ResponseIssuanceChannelDTO | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export function ChannelFormDialog({ channel, open, onOpenChange }: Props) {
    const isEdit = channel !== null;
    const { create, update } = useFormIssuanceChannel();
    const [submitError, setSubmitError] = useState<string | null>(null);

    const form = useForm<RequestIssuanceChannelDTO>({
        resolver: zodResolver(RequestIssuanceChannelSchema),
        defaultValues: { code: "", name: "", is_active: true },
    });

    useEffect(() => {
        if (!open) return;
        if (isEdit) {
            form.reset({ code: channel.code, name: channel.name, is_active: channel.is_active });
        } else {
            form.reset({ code: "", name: "", is_active: true });
        }
        setSubmitError(null);
    }, [open, isEdit, channel, form]);

    const onSubmit = async (body: RequestIssuanceChannelDTO) => {
        setSubmitError(null);
        try {
            if (isEdit) {
                await update.mutateAsync({ id: channel.id, body: { name: body.name, is_active: body.is_active } });
            } else {
                await create.mutateAsync(body);
            }
            onOpenChange(false);
        } catch (e) {
            const handled = handleApiFormError(e, form.setError);
            if (!handled) {
                setSubmitError(e instanceof ApiClientError ? e.message : "Terjadi kesalahan");
            }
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
                            <span className="text-[9px] text-muted-foreground">Kode bersifat permanen.</span>
                        )}
                    </div>
                    <div className="flex flex-col gap-1.5">
                        <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">Nama</Label>
                        <Input {...form.register("name")} placeholder="Offline" />
                        {form.formState.errors.name && (
                            <span className="text-xs text-destructive">{form.formState.errors.name.message}</span>
                        )}
                    </div>
                    <Controller
                        control={form.control}
                        name="is_active"
                        render={({ field }) => (
                            <div className="flex items-center gap-2">
                                <Checkbox
                                    id="channel-is-active"
                                    checked={field.value ?? false}
                                    onCheckedChange={(checked) => field.onChange(checked === true)}
                                />
                                <Label htmlFor="channel-is-active" className="cursor-pointer text-xs font-medium text-foreground">
                                    Aktif
                                </Label>
                            </div>
                        )}
                    />
                    {submitError && (
                        <Alert variant="destructive">
                            <AlertTriangle className="h-4 w-4" />
                            <AlertDescription>{submitError}</AlertDescription>
                        </Alert>
                    )}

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
