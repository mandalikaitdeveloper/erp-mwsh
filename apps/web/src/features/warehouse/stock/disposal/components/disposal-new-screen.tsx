import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useSetAtom } from "jotai";
import type { ResponseItemStockDisposalDTO, ResponseItemStockRmDisposalDTO } from "@erp/shared/warehouse/stock/disposal/disposal.schema";
import { usePageTitle } from "@/components/providers/page-title";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { ApiClientError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";
import { adjustOutcomeDescription } from "@/features/warehouse/stock/stock/components/stock-adjust-form";
import { LeaveGuard } from "./leave-guard";
import { applyDisposalRejection } from "../disposal-errors";
import { disposalFormSchema, toDisposalRequest, type DisposalFormValues } from "../disposal-form.schema";
import { validateDisposalSearch } from "../disposal-search";
import { DISPOSAL_SAVED_MESSAGE } from "../disposal-view";
import { DISPOSAL_PATHS } from "../disposal.labels";
import type { ItemStockType } from "../disposal.service";
import { useActionDisposalFG, useActionDisposalRM } from "../use.disposal";
import { useDisposalLocations } from "../use.disposal-locations";
import { DisposalForm } from "./disposal-form";

const TOO_MANY_REQUESTS = "Terlalu banyak permintaan. Tunggu sebentar, lalu coba lagi.";

/**
 * Buat Pemusnahan (ui.md S7e): a create page with line items (DS-F04). "Simpan" saves the document and reserves Reject at
 * once (A31), without a confirmation, because the stock does not move until the approval. One hook instance holds one
 * idempotency key per page open (FS10).
 */
export function DisposalNewScreen({ type = "fg" }: { type?: ItemStockType }) {
    // One hook per type; only the hook of this type runs, so only one idempotency slot exists.
    // The key remounts the body on a type change, so the two hooks never mix their order at one position.
    return type === "rm" ? <DisposalNewBody key="rm" type="rm" useOutcome={useActionDisposalRM} /> : <DisposalNewBody key="fg" type="fg" useOutcome={useActionDisposalFG} />;
}

function DisposalNewBody({ type, useOutcome }: { type: ItemStockType; useOutcome: typeof useActionDisposalFG }) {
    usePageTitle("Buat Pemusnahan");
    const navigate = useNavigate();
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    const form = useForm<DisposalFormValues>({ resolver: zodResolver(disposalFormSchema(type)), defaultValues: { location_slug: "", occurred_on: today, reason: "", notes: "", lines: [] } });
    const outcome = useOutcome();
    const locations = useDisposalLocations(type);
    const paths = DISPOSAL_PATHS[type];
    const setError = useSetAtom(errorAtom);
    const setNotification = useSetAtom(notificationAtom);
    const [message, setMessage] = useState<string | null>(null);
    const [committed, setCommitted] = useState(false);
    // A ref, not state: the own navigation after a commit runs before the next render (FS12).
    const leaving = useRef(false);
    const { isDirty } = form.formState;
    const uncertain = outcome.status === "uncertain" || outcome.resending;
    const busy = outcome.isSaving || committed;
    const rejection = outcome.firstSendFailure ?? outcome.postReplayRejection;
    const initialError = useRef(outcome.error);
    useEffect(() => {
        if (outcome.error !== initialError.current && outcome.error instanceof ApiClientError && outcome.error.status === 429) setError({ message: TOO_MANY_REQUESTS });
    }, [outcome.error, setError]);
    useEffect(() => {
        if (!rejection) return;
        if (rejection.error instanceof ApiClientError && rejection.error.status === 429) {
            if (rejection.error !== outcome.error) setError({ message: TOO_MANY_REQUESTS });
        } else applyDisposalRejection(rejection.error, form, setMessage);
        outcome.acknowledge(rejection.key);
    }, [rejection?.key]);

    const finish = (response: ResponseItemStockDisposalDTO | ResponseItemStockRmDisposalDTO) => {
        setCommitted(true);
        leaving.current = true;
        setNotification({ title: "Pemusnahan", message: DISPOSAL_SAVED_MESSAGE });
        void navigate({ to: paths.document, params: { slug: response.document.slug } });
    };
    const save = useSingleFlight(async (values: DisposalFormValues) => {
        if (busy || uncertain) return;
        setMessage(null);
        try {
            const result = await outcome.submit(toDisposalRequest(values));
            if (result.sent) finish(result.response);
        } catch {
            // The outcome layer holds the error.
        }
    });
    const resend = useSingleFlight(async () => {
        if (busy || !outcome.canResend) return;
        setMessage(null);
        try {
            const result = await outcome.resend();
            if (result.sent) finish(result.response);
        } catch {
            // The outcome layer holds the error.
        }
    });

    const locationOptions = (locations.data?.locations ?? []).map((item) => ({ value: item.slug, label: item.name }));
    return (
        <div className="flex w-full min-w-0 flex-col gap-5">
            <Link to={paths.list} search={validateDisposalSearch({})} className="text-sm text-primary">Kembali ke Pemusnahan</Link>
            <h1 className="text-2xl font-bold">Buat Pemusnahan</h1>
            <LeaveGuard shouldBlock={() => !leaving.current && (isDirty || uncertain || outcome.isSaving)} uncertain={uncertain} subject="pemusnahan" />
            <Form methods={form} onSubmit={form.handleSubmit((values) => save(values))} noValidate className="flex flex-col gap-5">
                {uncertain && (
                    <MutationOutcomeNotice title="Status penyimpanan belum pasti"
                        description={adjustOutcomeDescription(null, outcome.error instanceof ApiClientError && outcome.error.status === 429 ? null : outcome.error)}
                        actionLabel="Periksa Data" onAction={() => { window.open(paths.list, "_blank", "noopener,noreferrer"); }} />
                )}
                {message && <Alert variant="destructive"><AlertDescription>{message}</AlertDescription></Alert>}
                {outcome.status === "failure" && outcome.error !== null && !(outcome.error instanceof ApiClientError) && (
                    <Alert variant="destructive"><AlertDescription>Pemusnahan belum tersimpan. Periksa isian lalu coba lagi.</AlertDescription></Alert>
                )}
                {locations.isError && (
                    <Alert variant="destructive"><AlertDescription>Daftar gudang gagal dimuat. Coba lagi.
                        <Button type="button" variant="outline" size="sm" onClick={() => void locations.refetch()}>Coba Lagi</Button></AlertDescription></Alert>
                )}
                <DisposalForm locations={locationOptions} locationsLoading={locations.isLoading} locationLocked={false} today={today} disabled={uncertain || busy} type={type} />
                <div className="flex justify-end gap-2">
                    <Button asChild variant="outline"><Link to={paths.list} search={validateDisposalSearch({})}>Batal</Link></Button>
                    {uncertain ? (
                        outcome.canResend && <Button type="button" variant="success" disabled={busy} onClick={() => void resend()}>{busy ? "Menyimpan..." : "Kirim Ulang"}</Button>
                    ) : (
                        <Button type="submit" variant="success" disabled={busy || locations.isLoading}>{busy ? "Menyimpan..." : "Simpan"}</Button>
                    )}
                </div>
            </Form>
        </div>
    );
}
