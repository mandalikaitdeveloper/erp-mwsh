import { useEffect, useRef } from "react";
import { Loader2, Save } from "lucide-react";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { usePageTitle } from "@/components/providers/page-title";
import { PERMISSIONS } from "@/shared/permissions";
import type { OutletUploadKindDTO } from "@erp/shared/outlet/upload/upload.schema";
import { useOutletUploadState } from "../use.upload";
import { UploadPanel } from "./upload-panel";
import { PreviewSummary } from "./preview-summary";
import { InvalidTable } from "./invalid-table";
import { SaveResult } from "./save-result";

export function OutletJsonUpload({ kind }: { kind: OutletUploadKindDTO }) {
    const label = kind === "SALES" ? "Sales" : "BARDAT";
    const permission = kind === "SALES" ? PERMISSIONS.outlet.salesUpload : PERMISSIONS.outlet.bardatUpload;
    usePageTitle(`Upload ${label} Outlet`);
    const flow = useOutletUploadState(kind);
    const { state } = flow;
    const title = useRef<HTMLHeadingElement>(null);
    useEffect(() => { title.current?.focus(); }, [state.preview, state.result]);
    const error = flow.error?.message ?? state.fileError;
    return <div className="flex w-full flex-col gap-5">
        <div><h1 ref={title} tabIndex={-1} className="text-2xl font-bold tracking-tight text-foreground focus:outline-none">Upload {label} Outlet</h1>
            <p className="mt-1 text-sm text-muted-foreground">Unggah data bulanan, periksa preview, lalu simpan baris valid.</p></div>
        <Can perm={permission}>
            {state.result ? <SaveResult result={state.result} label={label} onRestart={flow.reset} /> : state.preview ? <>
                <PreviewSummary preview={state.preview} label={label} />
                <InvalidTable key={state.preview.upload_id} kind={kind} uploadId={state.preview.upload_id} count={state.preview.summary.invalid_rows} busy={flow.busy} onSessionInvalid={flow.invalidateSession} />
                {error && <p role="alert" className="rounded-md border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
                {(flow.expired || state.requiresPreview) && <p role="alert" className="rounded-md border border-warning/25 bg-warning/10 p-3 text-sm text-foreground">{flow.expired ? "Sesi preview sudah kedaluwarsa." : "Sesi atau data bulanan sudah berubah."} Buat preview ulang sebelum menyimpan.</p>}
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                    <Button type="button" variant="outline" disabled={flow.busy} onClick={flow.reset}>Batal / Ganti file</Button>
                    {(flow.expired || state.requiresPreview) && <Button type="button" disabled={flow.busy} onClick={() => void flow.createPreview()}>{flow.previewPending && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />}Preview ulang</Button>}
                    <Button type="button" disabled={!flow.canSave} className="bg-success text-success-foreground hover:bg-success/90" onClick={() => void flow.save()}>
                        {flow.savePending ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : <Save className="mr-2 size-4" aria-hidden />}{flow.savePending ? "Menyimpan…" : "Simpan"}
                    </Button>
                </div>
            </> : <UploadPanel label={label} file={state.file} busy={flow.busy} error={error} onFile={flow.selectFile} onPreview={flow.createPreview} />}
        </Can>
    </div>;
}
