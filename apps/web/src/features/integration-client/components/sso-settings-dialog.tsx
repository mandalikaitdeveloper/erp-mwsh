import { useEffect, useRef } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, ShieldCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { CheckboxForm } from "@/components/ui/form/checkbox";
import { handleApiFormError } from "@/lib/utils/error";
import { isReservedSsoClientCode } from "@erp/shared/rbac/satellite";
import { MAX_SSO_REDIRECT_URIS, type ResponseIntegrationClientDetailDTO } from "@erp/shared/integration/client/client.schema";
import {
    IntegrationSsoFormSchema, formErrorMessage, toIntegrationSsoFormValues, toIntegrationSsoRequest, type IntegrationSsoFormValues,
} from "../integration-client-form.schema";
import { useFormIntegrationClient } from "../use.integration-client";

interface Props {
    client: ResponseIntegrationClientDetailDTO;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export function SsoSettingsDialog({ client, open, onOpenChange }: Props) {
    const { updateSso } = useFormIntegrationClient();
    const form = useForm<IntegrationSsoFormValues>({ resolver: zodResolver(IntegrationSsoFormSchema), defaultValues: toIntegrationSsoFormValues(client) });
    const redirectUris = useWatch({ control: form.control, name: "sso_redirect_uris" });

    // Reset only when the dialog opens: a background refetch must not overwrite what the admin typed.
    const wasOpen = useRef(false);
    useEffect(() => {
        if (open && !wasOpen.current) form.reset(toIntegrationSsoFormValues(client));
        wasOpen.current = open;
    }, [open, client, form]);

    const onSubmit = async (values: IntegrationSsoFormValues) => {
        try {
            await updateSso.mutateAsync({ code: client.code, body: toIntegrationSsoRequest(values) });
            onOpenChange(false);
        } catch (error) {
            if (handleApiFormError(error, form.setError)) return;
            form.setError("root", { type: "server", message: formErrorMessage(error) });
        }
    };

    // BR23 applies only while the client has no key: a bound key stays valid (BR6).
    const reservedCodeNote = !client.sso_access_permission && isReservedSsoClientCode(client.code)
        ? `Kode client ${client.code} dipakai modul ERP. Buat client dengan kode lain untuk SSO.`
        : null;
    const uriErrors = form.formState.errors.sso_redirect_uris;
    const listError = uriErrors?.message ?? uriErrors?.root?.message;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5"><ShieldCheck className="size-5 text-primary" /></div>
                    <div className="text-left">
                        <DialogTitle className="text-base font-bold text-foreground">Atur SSO</DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">Aplikasi ini masuk lewat ERP. Hanya URL https yang diterima.</DialogDescription>
                    </div>
                </DialogHeader>
                <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
                    <div>
                        <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Kunci akses</p>
                        {reservedCodeNote
                            ? <p className="text-sm text-muted-foreground">{reservedCodeNote}</p>
                            : <p className="font-mono text-sm">{client.sso_access_permission ?? `Dibuat otomatis: sso:${client.code}:access`}</p>}
                    </div>
                    <CheckboxForm name="sso_enabled" control={form.control} label="Aktifkan SSO" error={form.formState.errors.sso_enabled} />
                    <fieldset className="flex flex-col gap-2">
                        <legend className="mb-1 text-[10px] font-extrabold uppercase text-muted-foreground">Redirect URI</legend>
                        {redirectUris.map((_, row) => (
                            <div key={row} className="flex items-start gap-2">
                                <div className="flex-1">
                                    <InputForm
                                        name={`sso_redirect_uris.${row}`} control={form.control} label="Redirect URI" placeholder="https://drp.contoh.co.id/callback"
                                        error={uriErrors?.[row]}
                                    />
                                </div>
                                {redirectUris.length > 1 && (
                                    <Button type="button" size="icon" variant="ghost" className="mt-6" aria-label={`Keluarkan URI ${row + 1}`}
                                        onClick={() => form.setValue("sso_redirect_uris", redirectUris.filter((__, index) => index !== row), { shouldDirty: true })}>
                                        <X className="size-4" aria-hidden />
                                    </Button>
                                )}
                            </div>
                        ))}
                        {listError && <p role="alert" className="text-[11px] text-destructive">{listError}</p>}
                        <div>
                            <Button type="button" size="sm" variant="outline" disabled={redirectUris.length >= MAX_SSO_REDIRECT_URIS}
                                onClick={() => form.setValue("sso_redirect_uris", [...redirectUris, ""], { shouldDirty: true })}>
                                <Plus className="mr-1 size-3.5" aria-hidden /> Tambah URI
                            </Button>
                        </div>
                    </fieldset>
                    <InputForm name="sso_backchannel_logout_uri" control={form.control} label="Logout URI (opsional)" placeholder="https://drp.contoh.co.id/oidc/logout" error={form.formState.errors.sso_backchannel_logout_uri} />
                    <InputForm name="sso_launch_url" control={form.control} label="URL aplikasi (opsional)" placeholder="https://drp.contoh.co.id/" error={form.formState.errors.sso_launch_url} />
                    {form.formState.errors.root?.message && <p role="alert" className="text-[11px] text-destructive">{form.formState.errors.root.message}</p>}
                    <DialogFooter>
                        <Button type="button" variant="outline" disabled={updateSso.isPending} onClick={() => onOpenChange(false)}>Batal</Button>
                        <Button type="submit" variant="success" disabled={updateSso.isPending}>{updateSso.isPending ? "Menyimpan..." : "Simpan"}</Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
