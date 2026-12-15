import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useSetAtom } from "jotai";
import type { ResponseItemStockDisposalDocumentDTO, ResponseItemStockRmDisposalDocumentDTO } from "@erp/shared/warehouse/stock/disposal/disposal.schema";
import { usePageTitle } from "@/components/providers/page-title";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { ApiClientError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";
import { applyDisposalRejection } from "../disposal-errors";
import { disposalFormFromDocument, disposalFormSchema, toDisposalUpdateRequest, type DisposalFormValues } from "../disposal-form.schema";
import { DISPOSAL_SAVED_MESSAGE } from "../disposal-view";
import { DISPOSAL_PATHS } from "../disposal.labels";
import type { ItemStockType } from "../disposal.service";
import { useActionUpdateDisposal, useDisposalDetail } from "../use.disposal";
import { DisposalForm } from "./disposal-form";

const TOO_MANY_REQUESTS = "Terlalu banyak permintaan. Tunggu sebentar, lalu coba lagi.";

function DisposalEditForm({ slug, document, type }: { slug: string; document: ResponseItemStockDisposalDocumentDTO | ResponseItemStockRmDisposalDocumentDTO; type: ItemStockType }) {
    const navigate = useNavigate();
    const update = useActionUpdateDisposal(slug, type);
    const paths = DISPOSAL_PATHS[type];
    const setError = useSetAtom(errorAtom);
    const setNotification = useSetAtom(notificationAtom);
    const [message, setMessage] = useState<string | null>(null);
    const [committed, setCommitted] = useState(false);
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    const form = useForm<DisposalFormValues>({ resolver: zodResolver(disposalFormSchema(type)), defaultValues: disposalFormFromDocument(document) });
    const busy = update.isPending || committed;
    const save = async (values: DisposalFormValues) => {
        if (busy) return;
        setMessage(null);
        try {
            await update.mutateAsync(toDisposalUpdateRequest(values, document.version));
        } catch (error) {
            if (error instanceof ApiClientError && error.status === 429) setError({ message: TOO_MANY_REQUESTS });
            else applyDisposalRejection(error, form, setMessage);
            return;
        }
        setCommitted(true);
        setNotification({ title: "Pemusnahan", message: DISPOSAL_SAVED_MESSAGE });
        void navigate({ to: paths.document, params: { slug } });
    };
    const locations = [{ value: document.location.slug, label: document.location.name }];
    return (
        <Form methods={form} onSubmit={form.handleSubmit(save)} noValidate className="flex flex-col gap-5">
            {message && <Alert variant="destructive"><AlertDescription>{message}</AlertDescription></Alert>}
            <DisposalForm locations={locations} locationsLoading={false} locationLocked today={today} disabled={busy} type={type} />
            <div className="flex justify-end gap-2">
                <Button asChild variant="outline"><Link to={paths.document} params={{ slug }}>Batal</Link></Button>
                <Button type="submit" variant="success" disabled={busy}>{busy ? "Menyimpan..." : "Simpan"}</Button>
            </div>
        </Form>
    );
}

/** Ubah Pemusnahan: the same page as the create page, for a document that still waits for approval (ui.md S7e). The loaded version guards the write. */
export function DisposalEditScreen({ slug, type = "fg" }: { slug: string; type?: ItemStockType }) {
    usePageTitle("Ubah Pemusnahan");
    const query = useDisposalDetail(slug, type);
    const document = query.data?.document;
    const back = <Link to={DISPOSAL_PATHS[type].document} params={{ slug }} className="text-sm text-primary">Kembali ke dokumen</Link>;
    if (query.isLoading) return <TableSkeleton />;
    if (!document) {
        return <div className="flex w-full flex-col gap-5">{back}<h1 className="text-2xl font-bold">Ubah Pemusnahan</h1>
            <Alert variant="destructive"><AlertTitle>Pemusnahan gagal dimuat. Coba lagi.</AlertTitle><AlertDescription><Button type="button" size="sm" variant="outline" onClick={() => void query.refetch()}>Coba Lagi</Button></AlertDescription></Alert></div>;
    }
    return (
        <div className="flex w-full min-w-0 flex-col gap-5">
            {back}
            <h1 className="text-2xl font-bold">Ubah {document.document_number}</h1>
            {document.status === "WAITING_APPROVAL"
                ? <DisposalEditForm key={`${document.slug}-${document.version}`} slug={slug} document={document} type={type} />
                : <Alert><AlertDescription>Pemusnahan ini tidak bisa diubah karena tidak lagi menunggu persetujuan.</AlertDescription></Alert>}
        </div>
    );
}
