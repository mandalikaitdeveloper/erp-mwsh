// term-documents/pay-term-dialog.tsx
import { useEffect, useState } from "react";
import { Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatCurrencyAmount } from "@/lib/utils";
import type { SupplierCurrencyDTO } from "@erp/shared";
import type { PurchaseOrderTermDocumentTypeDTO } from "@erp/shared/enums";
import type { PurchaseOrderPaymentTermResponseDTO } from "@erp/shared/purchase/po/po.schema";
import { useActionPurchaseOrderPayTerm, useActionPurchaseOrderTermDocument } from "@/features/purchase/po/use.po";
import { defaultTermDocumentTitle } from "@/features/purchase/po/term-document-files";
import { TermDocumentDropzone } from "./term-document-dropzone";
import { Can } from "@/components/auth/can";
import type { PermissionKey } from "@/shared/permissions";
import { TERM_DOCUMENT_TYPE_OPTIONS } from "./term-document-upload-dialog";

type Stage = "confirm" | "upload-failed";

export function PayTermDialog({ open, onOpenChange, poSlug, version, term, index, currency, documentPermission }: {
    open: boolean; onOpenChange: (open: boolean) => void; poSlug: string; version: number;
    term: PurchaseOrderPaymentTermResponseDTO; index: number; currency: SupplierCurrencyDTO;
    documentPermission: PermissionKey;
}) {
    const { payTerm } = useActionPurchaseOrderPayTerm();
    const { upload } = useActionPurchaseOrderTermDocument();
    const [file, setFile] = useState<File | null>(null);
    const [documentType, setDocumentType] = useState<PurchaseOrderTermDocumentTypeDTO>("PAYMENT_PROOF");
    const [title, setTitle] = useState("");
    const [stage, setStage] = useState<Stage>("confirm");
    const [message, setMessage] = useState<string | null>(null);
    useEffect(() => { if (open) { setFile(null); setDocumentType("PAYMENT_PROOF"); setTitle(""); setStage("confirm"); setMessage(null); } }, [open]);

    const uploadDocument = () => {
        if (!file) { onOpenChange(false); return; }
        upload.mutate({ slug: poSlug, termSlug: term.slug, file, document_type: documentType, title: title.trim() || defaultTermDocumentTitle(file.name) }, {
            onSuccess: () => onOpenChange(false),
            onError: (error) => { setStage("upload-failed"); setMessage(`Termin sudah lunas, tetapi dokumen gagal diunggah: ${error.message}`); },
        });
    };
    const pay = () => {
        setMessage(null);
        payTerm.mutate({ slug: poSlug, termSlug: term.slug, body: { expected_version: version } }, {
            onSuccess: uploadDocument,
            onError: (error) => setMessage(error.message),
        });
    };
    const busy = payTerm.isPending || upload.isPending;
    return <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-md">
            <DialogHeader className="flex flex-row items-center gap-3">
                <div className="rounded-md bg-success/10 p-2.5"><Wallet className="size-5 text-success" aria-hidden /></div>
                <div>
                    <DialogTitle className="text-base font-bold text-foreground">Bayar Termin {index + 1}</DialogTitle>
                    <DialogDescription className="text-[11px] text-muted-foreground">{formatCurrencyAmount(term.amount, currency)} · jatuh tempo {new Date(term.due_date).toLocaleDateString("id-ID")}</DialogDescription>
                </div>
            </DialogHeader>
            <div className="flex flex-col gap-3">
                <Can perm={documentPermission}>
                <>
                <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Dokumen (opsional)</p>
                <div className="flex flex-col gap-1.5">
                    <Label className="text-[10px] font-extrabold uppercase text-muted-foreground" htmlFor="pay-doc-type">Jenis dokumen</Label>
                    <Select value={documentType} onValueChange={(value) => setDocumentType(value as PurchaseOrderTermDocumentTypeDTO)} disabled={busy}>
                        <SelectTrigger id="pay-doc-type" className="h-9 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>{TERM_DOCUMENT_TYPE_OPTIONS.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
                    </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                    <Label className="text-[10px] font-extrabold uppercase text-muted-foreground" htmlFor="pay-doc-title">Judul</Label>
                    <Input id="pay-doc-title" value={title} maxLength={120} disabled={busy} onChange={(event) => setTitle(event.target.value)} className="h-9 text-xs" />
                </div>
                <TermDocumentDropzone file={file} onFileChange={(next) => { setFile(next); if (next && !title) setTitle(defaultTermDocumentTitle(next.name)); }} />
                </>
                </Can>
                {message && <p role="alert" className="text-xs text-destructive">{message}</p>}
                <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>{stage === "upload-failed" ? "Tutup" : "Batal"}</Button>
                    {stage === "confirm"
                        ? <Button type="button" size="sm" onClick={pay} disabled={busy}>{payTerm.isPending ? "Memproses..." : upload.isPending ? "Mengunggah..." : "Tandai Lunas"}</Button>
                        : <Button type="button" size="sm" onClick={uploadDocument} disabled={busy || !file}>{upload.isPending ? "Mengunggah..." : "Coba unggah lagi"}</Button>}
                </div>
            </div>
        </DialogContent>
    </Dialog>;
}
