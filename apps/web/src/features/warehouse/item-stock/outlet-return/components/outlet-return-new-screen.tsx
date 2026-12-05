import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useSetAtom } from "jotai";
import type { ResponseItemStockOutletReturnDTO } from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return.schema";
import { usePageTitle } from "@/components/providers/page-title";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Form } from "@/components/ui/form/main";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { ApiClientError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";
import { adjustOutcomeDescription } from "../../stock/components/stock-adjust-form";
import { useItemStockLocations } from "../../stock/use.stock";
import { ItemLinesTable } from "../../shared/components/item-lines-table";
import { LeaveGuard } from "../../shared/components/leave-guard";
import { applyOutletReturnRejection } from "../outlet-return-errors";
import { OutletReturnFormSchema, toOutletReturnRequest, type OutletReturnFormValues } from "../outlet-return-form.schema";
import { validateOutletReturnSearch } from "../outlet-return-search";
import { outletReturnCheckUrl, outletReturnConfirmText, outletReturnTotals } from "../outlet-return-view";
import { useActionOutletReturnFG, useOutletReturnOutletOptions } from "../use.outlet-return";
import { OutletReturnForm } from "./outlet-return-form";
import { OutletReturnItemPicker } from "./outlet-return-item-picker";
import { OUTLET_RETURN_POSTED_MESSAGE, OutletReturnUpload } from "./outlet-return-upload";

const TOO_MANY_REQUESTS = "Terlalu banyak permintaan. Tunggu sebentar, lalu coba lagi.";

/**
 * Terima Retur Outlet (ui.md S7e): a create page with line items (DS-F04). "Simpan" asks for a confirmation with the
 * total, because a receipt changes stock, then posts at once (A31). One hook instance holds one idempotency key per page open (FS10).
 */
export function OutletReturnNewScreen() {
    usePageTitle("Terima Retur Outlet");
    const navigate = useNavigate();
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    const form = useForm<OutletReturnFormValues>({ resolver: zodResolver(OutletReturnFormSchema), defaultValues: {
        location_slug: "", outlet_slug: "", occurred_on: today, reason: "", notes: "", lines: [], file: null,
    } });
    const outcome = useActionOutletReturnFG();
    const locations = useItemStockLocations("fg");
    const location = form.watch("location_slug");
    const outlets = useOutletReturnOutletOptions(location);
    const setError = useSetAtom(errorAtom);
    const setNotification = useSetAtom(notificationAtom);
    const [confirming, setConfirming] = useState<OutletReturnFormValues | null>(null);
    const [message, setMessage] = useState<string | null>(null);
    const [upload, setUpload] = useState<{ slug: string; file: File } | null>(null);
    const [committed, setCommitted] = useState(false);
    // A ref, not state: the own navigation after a commit runs before the next render (FS12).
    const leaving = useRef(false);
    const { isDirty } = form.formState;
    const uncertain = outcome.status === "uncertain" || outcome.resending;
    const busy = outcome.isSaving || upload !== null || committed;
    const rejection = outcome.firstSendFailure ?? outcome.postReplayRejection;
    const initialError = useRef(outcome.error);
    useEffect(() => {
        if (outcome.error !== initialError.current && outcome.error instanceof ApiClientError && outcome.error.status === 429) setError({ message: TOO_MANY_REQUESTS });
    }, [outcome.error, setError]);
    useEffect(() => {
        if (!rejection) return;
        if (rejection.error instanceof ApiClientError && rejection.error.status === 429) {
            if (rejection.error !== outcome.error) setError({ message: TOO_MANY_REQUESTS });
        } else applyOutletReturnRejection(rejection.error, form, setMessage);
        outcome.acknowledge(rejection.key);
    }, [rejection?.key]);

    const open = (slug: string) => void navigate({ to: "/warehouse/item-stock/fg/outlet-return/$slug", params: { slug } });
    const finish = (response: ResponseItemStockOutletReturnDTO, file: File | null) => {
        setCommitted(true);
        leaving.current = true;
        if (file) {
            setUpload({ slug: response.document.slug, file });
            return;
        }
        setNotification({ title: "Retur Outlet", message: OUTLET_RETURN_POSTED_MESSAGE });
        open(response.document.slug);
    };
    const post = useSingleFlight(async (values: OutletReturnFormValues) => {
        if (busy || uncertain) return;
        setMessage(null);
        try {
            const result = await outcome.submit(toOutletReturnRequest(values));
            if (result.sent) finish(result.response, values.file);
        } catch {
            // The outcome layer holds the error.
        }
    });
    const resend = useSingleFlight(async () => {
        if (busy || !outcome.canResend) return;
        setMessage(null);
        try {
            const result = await outcome.resend();
            if (result.sent) finish(result.response, form.getValues("file"));
        } catch {
            // The outcome layer holds the error.
        }
    });

    const locationOptions = (locations.data?.locations ?? []).map((item) => ({ value: item.slug, label: item.name }));
    const outletOptions = (outlets.data ?? []).map((item) => ({ value: item.slug, label: `${item.code} — ${item.name}` }));
    const locationName = locationOptions.find((item) => item.value === confirming?.location_slug)?.label ?? "";
    return (
        <div className="flex w-full min-w-0 flex-col gap-5">
            <Link to="/warehouse/item-stock/fg/outlet-return" search={validateOutletReturnSearch({})} className="text-sm text-primary">Kembali ke Retur Outlet</Link>
            <h1 className="text-2xl font-bold">Terima Retur Outlet</h1>
            <LeaveGuard shouldBlock={() => !leaving.current && (isDirty || uncertain || outcome.isSaving)} uncertain={uncertain} subject="retur outlet" />
            <Form methods={form} onSubmit={form.handleSubmit((values) => setConfirming(values))} noValidate className="flex flex-col gap-5">
                {uncertain && (
                    <MutationOutcomeNotice title="Status penyimpanan belum pasti"
                        description={adjustOutcomeDescription(null, outcome.error instanceof ApiClientError && outcome.error.status === 429 ? null : outcome.error)}
                        actionLabel="Periksa Data" onAction={() => { window.open(outletReturnCheckUrl(outlets.data?.find((item) => item.slug === form.getValues("outlet_slug"))?.code), "_blank", "noopener,noreferrer"); }} />
                )}
                {message && <Alert variant="destructive"><AlertDescription>{message}</AlertDescription></Alert>}
                {outcome.status === "failure" && outcome.error !== null && !(outcome.error instanceof ApiClientError) && (
                    <Alert variant="destructive"><AlertDescription>Retur outlet belum tersimpan. Periksa isian lalu coba lagi.</AlertDescription></Alert>
                )}
                {locations.isError && (
                    <Alert variant="destructive"><AlertDescription>Daftar gudang gagal dimuat. Coba lagi.
                        <Button type="button" variant="outline" size="sm" onClick={() => void locations.refetch()}>Coba Lagi</Button></AlertDescription></Alert>
                )}
                {outlets.isError && <Alert variant="destructive"><AlertDescription>Daftar outlet gagal dimuat. Pilih gudang lagi.</AlertDescription></Alert>}
                <OutletReturnForm locations={locationOptions} locationsLoading={locations.isLoading} outlets={outletOptions} outletsLoading={outlets.isLoading}
                    outletsEmpty={!!location && outlets.data?.length === 0} today={today} disabled={uncertain || busy} onFileChange={() => undefined} />
                <p className="text-sm text-muted-foreground">Semua barang masuk ke Gudang Return.</p>
                <ItemLinesTable disabled={uncertain || busy} renderPicker={(picker) => <OutletReturnItemPicker taken={picker.taken} disabled={picker.disabled} onPick={picker.onPick} />} />
                <div className="flex justify-end gap-2">
                    <Button asChild variant="outline"><Link to="/warehouse/item-stock/fg/outlet-return" search={validateOutletReturnSearch({})}>Batal</Link></Button>
                    {uncertain ? (
                        outcome.canResend && <Button type="button" variant="success" disabled={busy} onClick={() => void resend()}>{busy ? "Menyimpan..." : "Kirim Ulang"}</Button>
                    ) : (
                        <Button type="submit" variant="success" disabled={busy || locations.isLoading}>{busy ? "Menyimpan..." : "Simpan"}</Button>
                    )}
                </div>
            </Form>
            <ConfirmDialog open={confirming !== null} onOpenChange={(next) => { if (!next && !outcome.isSaving) setConfirming(null); }}
                title="Terima retur outlet?" description={confirming ? outletReturnConfirmText(outletReturnTotals(confirming.lines), locationName) : ""}
                confirmLabel="Terima Retur" cancelLabel="Batal" isPending={outcome.isSaving}
                onConfirm={async () => { if (confirming) await post(confirming); }} />
            {upload && <OutletReturnUpload slug={upload.slug} file={upload.file} onDone={() => open(upload.slug)} />}
        </div>
    );
}
