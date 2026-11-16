import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Copy, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { cn } from "@/lib/utils";
import { handleApiFormError } from "@/lib/utils/error";
import {
    RequestIntegrationSsoSecretSchema, type RequestIntegrationSsoSecretDTO, type ResponseIntegrationSsoSecretCreatedDTO,
} from "@erp/shared/integration/client/client.schema";
import { formErrorMessage } from "../integration-client-form.schema";
import { useActionIntegrationClient } from "../use.integration-client";

interface Props {
    code: string;
    open: boolean;
    onClose: () => void;
}

const EMPTY: RequestIntegrationSsoSecretDTO = { label: "" };

// Same pattern as ApiKeyCreateDialog: the plain secret stays in this dialog's state only (DS-M02).
export function SsoSecretCreateDialog({ code, open, onClose }: Props) {
    const { createSsoSecret } = useActionIntegrationClient();
    const form = useForm<RequestIntegrationSsoSecretDTO>({ resolver: zodResolver(RequestIntegrationSsoSecretSchema), defaultValues: EMPTY });
    const [created, setCreated] = useState<ResponseIntegrationSsoSecretCreatedDTO | null>(null);
    const [copied, setCopied] = useState(false);
    const [copyFailed, setCopyFailed] = useState(false);
    const copiedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    useEffect(() => () => clearTimeout(copiedTimer.current), []);
    // The dialog stays open while the request runs: a late secret must not land in a closed dialog.
    const pending = createSsoSecret.isPending;

    const close = () => {
        clearTimeout(copiedTimer.current);
        setCopyFailed(false);
        createSsoSecret.reset();
        setCreated(null);
        setCopied(false);
        form.reset(EMPTY);
        onClose();
    };

    const onSubmit = async (values: RequestIntegrationSsoSecretDTO) => {
        try {
            setCreated(await createSsoSecret.mutateAsync({ code, body: values }));
            createSsoSecret.reset();
        } catch (error) {
            if (handleApiFormError(error, form.setError)) return;
            form.setError("root", { type: "server", message: formErrorMessage(error) });
        }
    };

    const copy = async () => {
        if (!created) return;
        try {
            await navigator.clipboard.writeText(created.client_secret);
            setCopyFailed(false);
            setCopied(true);
            clearTimeout(copiedTimer.current);
            copiedTimer.current = setTimeout(() => setCopied(false), 1500);
        } catch {
            // The Clipboard API needs a secure context and permission; the admin can still copy the text by hand.
            setCopyFailed(true);
        }
    };

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!next && !created && !pending) close(); }}>
            <DialogContent
                className="sm:max-w-lg"
                showCloseButton={!created && !pending}
                onInteractOutside={(event) => { if (created || pending) event.preventDefault(); }}
                onEscapeKeyDown={(event) => { if (created || pending) event.preventDefault(); }}
            >
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className={cn("rounded-md p-2.5", created ? "bg-warning/10" : "bg-primary/10")}>
                        <KeyRound className={cn("size-5", created ? "text-warning" : "text-primary")} />
                    </div>
                    <div className="text-left">
                        <DialogTitle className="text-base font-bold text-foreground">{created ? "Secret SSO dibuat" : "Buat secret SSO"}</DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">
                            {created
                                ? <>Salin secret ini sekarang dan simpan di server aplikasi. <strong>Secret ini tidak akan ditampilkan lagi.</strong></>
                                : <>Maksimal 2 secret aktif per client. Pakai secret kedua untuk rotasi tanpa downtime.</>}
                        </DialogDescription>
                    </div>
                </DialogHeader>

                {created ? (
                    <>
                        <dl className="flex flex-col gap-2 text-sm">
                            <div><dt className="text-[11px] uppercase text-muted-foreground">Client ID</dt><dd className="font-mono">{created.client_id}</dd></div>
                            <div>
                                <dt className="text-[11px] uppercase text-muted-foreground">Client secret</dt>
                                <dd className="mt-1 flex items-center gap-2 rounded-md border border-warning/25 bg-warning/10 p-3">
                                    <code className="flex-1 break-all font-mono text-xs font-bold text-warning">{created.client_secret}</code>
                                    <Button type="button" size="icon" variant="ghost" onClick={copy} aria-label="Salin secret SSO">
                                        {copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
                                    </Button>
                                </dd>
                            </div>
                        </dl>
                        <p role="status" aria-live="polite" className={copyFailed ? "text-[11px] text-destructive" : "sr-only"}>
                            {copyFailed ? "Gagal menyalin otomatis. Pilih teks secret lalu salin manual." : copied ? "Secret tersalin." : ""}
                        </p>
                        <DialogFooter>
                            <Button type="button" onClick={close}>Tutup</Button>
                        </DialogFooter>
                    </>
                ) : (
                    <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
                        <InputForm name="label" control={form.control} label="Label" placeholder="production" error={form.formState.errors.label} />
                        {form.formState.errors.root?.message && <p role="alert" className="text-[11px] text-destructive">{form.formState.errors.root.message}</p>}
                        <DialogFooter>
                            <Button type="button" variant="outline" disabled={pending} onClick={close}>Batal</Button>
                            <Button type="submit" variant="success" disabled={pending}>{pending ? "Membuat..." : "Buat"}</Button>
                        </DialogFooter>
                    </Form>
                )}
            </DialogContent>
        </Dialog>
    );
}
