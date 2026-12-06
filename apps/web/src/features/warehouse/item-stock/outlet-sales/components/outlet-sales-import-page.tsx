import { useState } from "react";
import type { ResponseEnqueueItemStockSalesImportDTO } from "@erp/shared/warehouse/item-stock/outlet-sales/outlet-sales.schema";
import { Link } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { ArrowLeft } from "lucide-react";
import { ImportPreviewErrorAlert, ImportStatusErrorAlert, isApiStatus } from "@/components/import/import-run-alerts";
import { ImportSteps } from "@/components/import/import-steps";
import { usePageTitle } from "@/components/providers/page-title";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { errorAtom } from "@/shared/store";
import { IMPORT_RATE_LIMIT_MESSAGE } from "@/features/warehouse/item-stock/import/import-view";
import { OUTLET_SALES_IMPORT_TAB_SEARCH } from "@/features/warehouse/item-stock/outlet/outlet-state";
import { outletSalesExecuteErrorMessage, outletSalesUploadErrorMessage } from "../outlet-sales-wizard";
import { useActionOutletSalesImport, useOutletSalesImport, useOutletSalesImportPreview, useOutletSalesImportSearch, useOutletSalesImportStatus } from "../use.outlet-sales";
import { OutletSalesPreviewSection } from "./outlet-sales-preview-section";
import { OutletSalesProgressSection } from "./outlet-sales-progress-section";
import { OutletSalesResultSection } from "./outlet-sales-result-section";
import { OutletSalesUploadSection } from "./outlet-sales-upload-section";

const TITLE = "Impor Penjualan Outlet";

/** The link back to the tab "Impor Penjualan". It is a page action, so it sits in the header at the right (DS-B02). */
function BackLink() {
    return (
        <Button asChild variant="outline" size="sm" className="self-start sm:self-auto">
            <Link to="/outlet/item-stock" search={OUTLET_SALES_IMPORT_TAB_SEARCH}>
                <ArrowLeft aria-hidden="true" className="size-4" />
                Kembali ke Daftar
            </Link>
        </Button>
    );
}

/**
 * The wizard "Impor Penjualan Outlet" (ui.md S7g, DS-F05): step 1 picks the sales date and uploads a file, step 2 shows its preview,
 * step 3 follows the job, and step 4 shows the posted import or the failure. The step comes from the URL and the job, not from a copy
 * in state (FT05). The import id lives in the URL, so a reload reads the preview again (AC174).
 */
export function OutletSalesImportPage() {
    usePageTitle(TITLE);

    const { preview, template, execute } = useActionOutletSalesImport();
    const { importId, setImportId } = useOutletSalesImportSearch();
    const previewQuery = useOutletSalesImportPreview(importId);
    const [started, setStarted] = useState<ResponseEnqueueItemStockSalesImportDTO | null>(null);
    // A started job counts only while the URL still holds its import id.
    const activeExecute = started && started.import_id === importId ? started : null;
    const statusQuery = useOutletSalesImportStatus(activeExecute?.import_id ?? "");
    const statusDone = Boolean(activeExecute) && statusQuery.done;
    const statusFailed = Boolean(activeExecute) && statusQuery.failed;
    const posted = useOutletSalesImport(statusDone ? (statusQuery.data?.slug ?? "") : "");
    const setError = useSetAtom(errorAtom);
    // The Alert of a refused upload or execute. Row errors never go here: they show in the preview table.
    const [message, setMessage] = useState<string | null>(null);

    const step = statusDone || statusFailed ? 4 : activeExecute ? 3 : importId ? 2 : 1;

    const upload = async (file: File, salesDate: string) => {
        setMessage(null);
        setStarted(null);
        // A new file drops the old preview first. A refused file leaves no import id in the URL.
        setImportId(undefined);
        try {
            const result = await preview.mutateAsync({ file, request: { sales_date: salesDate } });
            setImportId(result.import_id);
        } catch (error) {
            if (isApiStatus(error, 429)) setError({ message: IMPORT_RATE_LIMIT_MESSAGE });
            else setMessage(outletSalesUploadErrorMessage(error));
        }
    };

    const runImport = async () => {
        setMessage(null);
        try {
            setStarted(await execute.mutateAsync(importId));
        } catch (error) {
            if (isApiStatus(error, 429)) setError({ message: IMPORT_RATE_LIMIT_MESSAGE });
            else setMessage(outletSalesExecuteErrorMessage(error));
        }
    };

    const resetPreview = () => {
        setMessage(null);
        setImportId(undefined);
    };

    return (
        <section className="flex w-full flex-col gap-5">
            <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <h1 className="text-2xl font-bold tracking-tight text-foreground">{TITLE}</h1>
                {!statusFailed && <BackLink />}
            </header>
            <ImportSteps current={step} />
            {activeExecute && statusQuery.isLoading && (
                <div role="status" aria-label="Memuat status impor">
                    <Skeleton className="h-24 w-full" />
                </div>
            )}
            {activeExecute && statusQuery.isError && <ImportStatusErrorAlert error={statusQuery.error} onRetry={() => void statusQuery.refetch()} />}
            {activeExecute && statusQuery.data && !(statusDone || statusFailed) && <OutletSalesProgressSection status={statusQuery.data} />}
            {activeExecute && statusQuery.data && (statusDone || statusFailed) && (
                <OutletSalesResultSection
                    status={statusQuery.data}
                    posted={{ data: posted.data, isLoading: posted.isLoading }}
                    backLink={statusFailed ? <BackLink /> : undefined}
                />
            )}
            {message && (
                <Alert variant="destructive">
                    <AlertDescription>{message}</AlertDescription>
                </Alert>
            )}
            {!importId && (
                <OutletSalesUploadSection
                    pending={preview.isPending}
                    templatePending={template.isPending}
                    onTemplate={() => template.mutate()}
                    onFile={(file, salesDate) => void upload(file, salesDate)}
                />
            )}
            {importId && !activeExecute && previewQuery.isLoading && (
                <div role="status" aria-label="Memuat pratinjau">
                    <Skeleton className="h-24 w-full" />
                </div>
            )}
            {importId && !activeExecute && previewQuery.isError && <ImportPreviewErrorAlert error={previewQuery.error} onRetry={() => void previewQuery.refetch()} />}
            {importId && !activeExecute && previewQuery.data && (
                <OutletSalesPreviewSection preview={previewQuery.data} pending={execute.isPending} onExecute={() => void runImport()} />
            )}
            {importId && !activeExecute && (
                <Button type="button" variant="outline" className="self-start" disabled={execute.isPending} onClick={resetPreview}>
                    Unggah file lain
                </Button>
            )}
        </section>
    );
}
