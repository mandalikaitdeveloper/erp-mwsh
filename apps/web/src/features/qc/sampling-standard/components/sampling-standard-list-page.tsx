import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { QCSamplingStandardStatus } from "@erp/shared/enums";
import { usePageTitle } from "@/components/providers/page-title";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { usePermissions } from "@/features/auth/use.permissions";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import { notificationAtom } from "@/shared/store";
import { QCEmpty, QCError } from "@/features/qc/components/qc-ui";
import { showQCApiError } from "@/features/qc/qc-form";
import { useQCSession } from "@/features/qc/use.qc-session";
import { useRequireSamplingStandardRead } from "../require-sampling-standard-read";
import { standardNotice, standardStatus, standardText } from "../sampling-standard.labels";
import type { SamplingStandardCreateFormValues } from "../sampling-standard.schema";
import {
    useActionSamplingStandardCreate, useSamplingStandardAttemptSlot, useSamplingStandardDraftProbe,
    useSamplingStandardList, useSamplingStandardTableState,
} from "../use.sampling-standard";
import { SamplingStandardRecovery, writeKey } from "./sampling-standard-actions";
import { SamplingStandardCreateButton, SamplingStandardCreateDialog, type CreateBody, type CreateSetError } from "./sampling-standard-create";
import { SamplingStandardListTable } from "./sampling-standard-list-table";

const createIssuePath = (path: string): "name" | "aql" | "default_level" | null =>
    path === "name" || path === "aql" || path === "default_level" ? path : null;

export function SamplingStandardListPage() {
    useRequireSamplingStandardRead();
    usePageTitle("Standar Sampling");
    const navigate = useNavigate({ from: "/qc/sampling-standard/" });
    const { has, hasAny } = usePermissions();
    const canManage = has(PERMISSIONS.qc.samplingStandardWrite);
    const readOnly = !hasAny([PERMISSIONS.qc.samplingStandardWrite, PERMISSIONS.qc.samplingStandardPublish]);
    const { search, setStatus, setPage, setPageSize } = useSamplingStandardTableState();
    const list = useSamplingStandardList(search);
    const probe = useSamplingStandardDraftProbe(canManage);
    const slot = useSamplingStandardAttemptSlot();
    const create = useActionSamplingStandardCreate({ query: search, slot });
    const notify = useSetAtom(notificationAtom);
    const [failure, setFailure] = useState<string | null>(null);
    const [dialogOpen, setDialogOpen] = useState(false);
    const { revision } = useQCSession();
    const [pageRevision, setPageRevision] = useState(revision);
    if (pageRevision !== revision) {
        setPageRevision(revision);
        setFailure(null);
        setDialogOpen(false);
    }
    if (list.error instanceof ApiClientError && [401, 403].includes(list.error.status)) throw list.error;

    const uncertain = create.status === "uncertain" || create.resending;
    const canStart = canManage && probe.isSuccess && probe.data.items.length === 0 && !uncertain
        && create.status !== "success" && create.status !== "refresh-failed";
    // The dialog holds its attempt until a confirmed close; an attempt the session dropped moves to the page (FS01).
    const showDialog = dialogOpen && canManage && !(uncertain && !create.attempt);
    const openDialog = () => {
        if (!canStart) return;
        setFailure(null);
        setDialogOpen(true);
    };
    // A first send carries the dialog body. A resend sends the stored body again (FS10).
    const runCreate = async (body: CreateBody | undefined, setError?: CreateSetError) => {
        if (!canManage || (body ? !canStart : !create.canResend)) return;
        setFailure(null);
        try {
            const result = await (body ? create.submit(body) : create.resend());
            if (!result.sent) return;
            const slug = result.response.slug;
            setDialogOpen(false);
            notify({ title: `Draft ${result.response.name} dibuat`, message: "" });
            void navigate({ to: "/qc/sampling-standard/$slug", params: { slug }, state: { samplingStandardCreatedSlug: slug } });
        } catch (error) {
            const held = slot.get();
            if (!held || !create.acknowledge(held.key)) return;
            const code = apiErrorCode(error);
            if (code === "SAMPLING_STANDARD_DRAFT_EXISTS") {
                setDialogOpen(false);
                setFailure("Draft standar sampling sudah ada.");
                void create.checkData();
            } else if (code === "SAMPLING_STANDARD_NAME_TAKEN" && setError) {
                // AC7: the name is unique without regard to case and spaces. The user picks another name in the dialog.
                setError("name", { type: "server", message: "Nama versi sudah dipakai" });
            } else if (setError) {
                showQCApiError<SamplingStandardCreateFormValues>(error, setError, createIssuePath);
            } else {
                setFailure(error instanceof ApiClientError ? error.message : "Draft standar sampling gagal dibuat. Coba lagi.");
            }
        }
    };
    const retryReads = () => {
        if (list.isError) void list.refetch();
        if (canManage && probe.isError) void probe.refetch();
    };
    const data = list.isSuccess ? list.data : undefined;
    const noVersions = data?.items.length === 0 && data.total === 0 && !search.status;
    return (
        <div className="flex w-full min-w-0 flex-col gap-5">
            <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b bg-background py-3">
                <div className="space-y-1">
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">Standar Sampling</h1>
                    {readOnly && <p className="text-sm text-muted-foreground">{standardText.maintainer}</p>}
                </div>
                {canStart && <SamplingStandardCreateButton onOpen={openDialog} />}
            </header>
            {uncertain && !showDialog && <SamplingStandardRecovery outcome={create} perm={writeKey("create")} onResend={() => void runCreate(undefined)} />}
            {failure && <MutationOutcomeNotice title={failure} />}
            {create.status === "refresh-failed" && <MutationOutcomeNotice title={standardNotice.saved} actionLabel="Muat Ulang"
                onAction={() => void create.checkData()} disabled={list.isFetching || probe.isFetching} />}
            <div className="space-y-1">
                <label htmlFor="sampling-standard-status" className="text-xs font-semibold">Status</label>
                <Select value={search.status ?? "all"} onValueChange={value => setStatus(QCSamplingStandardStatus.find(status => status === value))}>
                    <SelectTrigger id="sampling-standard-status" aria-label="Status" className="w-full sm:w-48"><SelectValue /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">Semua status</SelectItem>
                        {QCSamplingStandardStatus.map(status => <SelectItem key={status} value={status}>{standardStatus[status].label}</SelectItem>)}
                    </SelectContent>
                </Select>
            </div>
            {list.isLoading && <div aria-busy="true" aria-label="Memuat data"><TableSkeleton /></div>}
            {(list.isError || (canManage && probe.isError)) && <QCError message="Standar sampling tidak dapat dimuat" onRetry={retryReads} />}
            {data?.items.length === 0 && <section aria-label="Daftar versi kosong" className="flex flex-col items-center">
                <QCEmpty title={noVersions ? "Belum ada standar sampling." : "Standar sampling tidak ditemukan"}
                    hint={noVersions ? undefined : search.status ? "Ubah filter." : "Pilih halaman lain."} />
                {noVersions && canStart && <SamplingStandardCreateButton secondary onOpen={openDialog} />}
            </section>}
            {data && data.total > 0 && <SamplingStandardListTable data={data} search={search} onPageChange={setPage} onPageSizeChange={setPageSize} />}
            {showDialog && <SamplingStandardCreateDialog outcome={create} onSubmit={runCreate}
                onResend={setError => void runCreate(undefined, setError)} onClose={() => setDialogOpen(false)} />}
        </div>
    );
}
