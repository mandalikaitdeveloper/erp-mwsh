import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { QCSamplingStandardStatus } from "@erp/shared/enums";
import type { QueryQCSamplingStandardDTO } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { usePageTitle } from "@/components/providers/page-title";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { usePermissions } from "@/features/auth/use.permissions";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import { notificationAtom } from "@/shared/store";
import { QCEmpty, QCError } from "../../components/qc-ui";
import { useQCSession } from "../../use.qc-session";
import { standardNotice, standardStatus } from "../sampling-standard.labels";
import { samplingStandardQueries } from "../sampling-standard.queries";
import { useActionSamplingStandardCreate, useSamplingStandardAttemptSlot } from "../use.sampling-standard";
import { SamplingStandardCreateButton, SamplingStandardCreateRecovery } from "./sampling-standard-create";
import { SamplingStandardListTable } from "./sampling-standard-list-table";

export function SamplingStandardListPage({ search }: { search: QueryQCSamplingStandardDTO }) {
    usePageTitle("Standar Sampling");
    const navigate = useNavigate({ from: "/qc/sampling-standard/" });
    const { has } = usePermissions();
    const canManage = has(PERMISSIONS.qc.samplingStandardManage);
    const list = useQuery(samplingStandardQueries.list(search));
    const probe = useQuery({ ...samplingStandardQueries.draftProbe(), enabled: canManage });
    const slot = useSamplingStandardAttemptSlot();
    const create = useActionSamplingStandardCreate({ query: search, slot });
    const notify = useSetAtom(notificationAtom);
    const [failure, setFailure] = useState<string | null>(null);
    const [source, setSource] = useState<"header" | "empty">("header");
    const { revision } = useQCSession();
    const [pageRevision, setPageRevision] = useState(revision);
    if (pageRevision !== revision) {
        setPageRevision(revision);
        setFailure(null);
        setSource("header");
    }
    if (list.error instanceof ApiClientError && [401, 403].includes(list.error.status)) throw list.error;

    const uncertain = create.status === "uncertain" || create.resending;
    const canStart = canManage && probe.isSuccess && probe.data.items.length === 0 && !uncertain
        && create.status !== "success" && create.status !== "refresh-failed";
    const patchSearch = (patch: Partial<QueryQCSamplingStandardDTO>) => {
        void navigate({ search: previous => ({ ...previous, ...patch }) });
    };
    const runCreate = async (action: "header" | "empty" | "resend") => {
        const resend = action === "resend";
        if (!canManage || (resend ? !create.canResend : !canStart)) return;
        if (!resend) setSource(action);
        setFailure(null);
        try {
            const result = await (resend ? create.resend() : create.submit());
            if (!result.sent) return;
            const slug = result.response.slug;
            notify({ title: "Draft standar sampling dibuat", message: "" });
            void navigate({ to: "/qc/sampling-standard/$slug", params: { slug }, state: { samplingStandardCreatedSlug: slug } });
        } catch (error) {
            const held = slot.get();
            if (!held || !create.acknowledge(held.key)) return;
            if (apiErrorCode(error) === "SAMPLING_STANDARD_DRAFT_EXISTS") {
                setFailure("Draft standar sampling sudah ada.");
                void create.checkData();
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
                <h1 className="text-2xl font-bold tracking-tight text-foreground">Standar Sampling</h1>
                {canStart && <SamplingStandardCreateButton busy={source === "header" && create.isSaving}
                    disabled={create.isSaving} onCreate={() => void runCreate("header")} />}
            </header>
            {uncertain && <SamplingStandardCreateRecovery outcome={create} onResend={() => void runCreate("resend")} />}
            {failure && <MutationOutcomeNotice title={failure} />}
            {create.status === "refresh-failed" && <MutationOutcomeNotice title={standardNotice.saved} actionLabel="Muat Ulang"
                onAction={() => void create.checkData()} disabled={list.isFetching || probe.isFetching} />}
            <div className="space-y-1">
                <label htmlFor="sampling-standard-status" className="text-xs font-semibold">Status</label>
                <Select value={search.status ?? "all"} onValueChange={value => patchSearch({
                    status: QCSamplingStandardStatus.find(status => status === value), page: 1,
                })}>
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
                <QCEmpty title={noVersions ? "Belum ada standar sampling" : "Standar sampling tidak ditemukan"}
                    hint={noVersions ? undefined : search.status ? "Ubah filter." : "Pilih halaman lain."} />
                {noVersions && canStart && <SamplingStandardCreateButton secondary busy={source === "empty" && create.isSaving}
                    disabled={create.isSaving} onCreate={() => void runCreate("empty")} />}
            </section>}
            {data && data.total > 0 && <SamplingStandardListTable data={data} search={search} onPatch={patchSearch} />}
        </div>
    );
}
