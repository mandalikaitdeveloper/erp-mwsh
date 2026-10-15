import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Copy, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { cn } from "@/lib/utils";
import { handleApiFormError } from "@/lib/utils/error";
import { ApiKeyFormSchema, formErrorMessage, mapApiKeyErrorPath, toApiKeyRequest, type ApiKeyFormValues } from "../integration-client-form.schema";
import { useActionIntegrationClient } from "../use.integration-client";

interface Props {
    code: string;
    open: boolean;
    onClose: () => void;
}

const EMPTY: ApiKeyFormValues = { label: "", expires_on: "" };

export function ApiKeyCreateDialog({ code, open, onClose }: Props) {
    const { createKey } = useActionIntegrationClient();
    const form = useForm<ApiKeyFormValues>({ resolver: zodResolver(ApiKeyFormSchema), defaultValues: EMPTY });
    // Plaintext key hanya di state lokal; reset() + gcTime 0 pada mutation membuang hasilnya dari mutation cache.
    const [secret, setSecret] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);
    const [copyFailed, setCopyFailed] = useState(false);
    const copiedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    useEffect(() => () => clearTimeout(copiedTimer.current), []);
    // Selama request berjalan dialog tidak boleh ditutup: respons yang tiba kemudian akan menyimpan secret
    // di dialog yang sudah tertutup dan key yatim memakan kuota tanpa pernah terlihat admin (review C1).
    const pending = createKey.isPending;

    const close = () => {
        clearTimeout(copiedTimer.current);
        setCopyFailed(false);
        createKey.reset();
        setSecret(null);
        setCopied(false);
        form.reset(EMPTY);
        onClose();
    };

    const onSubmit = async (values: ApiKeyFormValues) => {
        try {
            const created = await createKey.mutateAsync({ code, body: toApiKeyRequest(ApiKeyFormSchema.parse(values)) });
            setSecret(created.api_key);
            createKey.reset();
        } catch (error) {
            const handled = handleApiFormError(error, form.setError, { mapPath: mapApiKeyErrorPath });
            if (!handled) form.setError("root", { type: "server", message: formErrorMessage(error) });
        }
    };

    const copy = async () => {
        if (!secret) return;
        try {
            await navigator.clipboard.writeText(secret);
            setCopyFailed(false);
            setCopied(true);
            clearTimeout(copiedTimer.current);
            copiedTimer.current = setTimeout(() => setCopied(false), 1500);
        } catch {
            // Clipboard API butuh konteks aman (HTTPS) dan izin; admin masih bisa menyalin teks secara manual.
            setCopyFailed(true);
        }
    };

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!next && !secret && !pending) close(); }}>
            <DialogContent
                className="sm:max-w-lg"
                showCloseButton={!secret && !pending}
                onInteractOutside={(event) => { if (secret || pending) event.preventDefault(); }}
                onEscapeKeyDown={(event) => { if (secret || pending) event.preventDefault(); }}
            >
                <DialogHeader className="flex flex-row items-center gap-3">
                    {/* Key yang baru dibuat hanya tampil sekali: ikon berganti ke nada peringatan (DS-C05). */}
                    <div className={cn("rounded-md p-2.5", secret ? "bg-warning/10" : "bg-primary/10")}>
                        <KeyRound className={cn("size-5", secret ? "text-warning" : "text-primary")} />
                    </div>
                    <div className="text-left">
                        <DialogTitle className="text-base font-bold text-foreground">{secret ? "API Key Dibuat" : "Buat API Key"}</DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">
                            {secret
                                ? <>Salin key ini sekarang dan simpan di secret manager server. <strong>Key ini tidak akan ditampilkan lagi.</strong></>
                                : <>Maksimal 2 key aktif per client. Gunakan key kedua untuk rotasi tanpa downtime.</>}
                        </DialogDescription>
                    </div>
                </DialogHeader>

                {secret ? (
                    <>
                        <div className="flex items-center gap-2 rounded-md border border-warning/25 bg-warning/10 p-3">
                            <code className="flex-1 break-all font-mono text-xs font-bold text-warning">{secret}</code>
                            <Button type="button" size="icon" variant="ghost" onClick={copy} aria-label="Salin API key">
                                {copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
                            </Button>
                        </div>
                        <p role="status" aria-live="polite" className={copyFailed ? "text-[11px] text-destructive" : "sr-only"}>
                            {copyFailed ? "Gagal menyalin otomatis; pilih teks key lalu salin manual." : copied ? "API key tersalin." : ""}
                        </p>
                        <DialogFooter>
                            <Button type="button" onClick={close}>Saya sudah menyimpan key ini</Button>
                        </DialogFooter>
                    </>
                ) : (
                    <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
                        <InputForm name="label" control={form.control} label="Label" placeholder="production" error={form.formState.errors.label} />
                        <DatePickerForm name="expires_on" control={form.control} label="Kedaluwarsa (opsional)" placeholder="Tanpa kedaluwarsa" clearable
                            error={form.formState.errors.expires_on} />
                        {form.formState.errors.root?.message && <p role="alert" className="text-[11px] text-destructive">{form.formState.errors.root.message}</p>}
                        <DialogFooter>
                            <Button type="button" variant="outline" disabled={pending} onClick={close}>Batal</Button>
                            <Button type="submit" variant="success" disabled={pending}>{pending ? "Membuat..." : "Buat Key"}</Button>
                        </DialogFooter>
                    </Form>
                )}
            </DialogContent>
        </Dialog>
    );
}
