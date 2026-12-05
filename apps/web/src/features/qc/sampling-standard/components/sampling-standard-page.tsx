import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { ArrowLeft } from "lucide-react";
import { LIST_TAKE_DEFAULT } from "@erp/shared/lib/boundary";
import { usePageTitle } from "@/components/providers/page-title";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { useAuthScope } from "@/features/auth/auth-scope";
import { usePermissions } from "@/features/auth/use.permissions";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import { notificationAtom } from "@/shared/store";
import { QCEmpty, QCError, QCLoading, QCStatusBadge } from "../../components/qc-ui";
import { standardNotice, standardStatus } from "../sampling-standard.labels";
import { samplingStandardQueries } from "../sampling-standard.queries";
import { useActionSamplingStandardDelete, useActionSamplingStandardPublish, useSamplingStandardAttemptSlot } from "../use.sampling-standard";
import { SamplingStandardActionDialog, SamplingStandardActions, SamplingStandardRecovery, type VersionAction, type VersionConfirmation } from "./sampling-standard-actions";
import { SamplingStandardInfo } from "./sampling-standard-info";
import { SamplingStandardMatrix } from "./sampling-standard-matrix";

declare module "@tanstack/react-router" {
    interface HistoryState {
        samplingStandardCreatedSlug?: string;
    }
}

const listRoute = { to: "/qc/sampling-standard", search: { page: 1, take: LIST_TAKE_DEFAULT } } as const;
type Notice = { text: string; reload?: boolean };

function publishCause(error: ApiClientError) {
    const body = error.body;
    if (typeof body === "object" && body !== null && "details" in body && Array.isArray(body.details)) {
        const first: unknown = body.details[0];
        if (typeof first === "string") return first;
        if (first && typeof first === "object" && "message" in first && typeof first.message === "string") return first.message;
    }
    return error.message;
}

export function SamplingStandardPage({ slug }: { slug: string }) {
    const router = useRouter({ warn: false });
    const fromCreate = router?.state.location.state.samplingStandardCreatedSlug === slug;
    const detail = useQuery({
        ...samplingStandardQueries.detail(slug),
        refetchOnMount: fromCreate ? "always" : true,
    });
    const scope = useAuthScope();
    const { has } = usePermissions();
    const canManage = has(PERMISSIONS.qc.samplingStandardManage);
    const slot = useSamplingStandardAttemptSlot();
    const publish = useActionSamplingStandardPublish({ slug, slot });
    const remove = useActionSamplingStandardDelete({ slug, slot });
    const notify = useSetAtom(notificationAtom);
    const [confirmation, setConfirmation] = useState<VersionConfirmation | null>(null);
    const [notice, setNotice] = useState<Notice | null>(null);
    const [publishedHere, setPublishedHere] = useState(false);

    const waitingForCreatedVersion = fromCreate && !detail.isFetchedAfterMount && !detail.isError;
    const version = detail.isError || waitingForCreatedVersion ? undefined : detail.data;
    const title = version
        ? `Standar Sampling: ${version.status === "DRAFT" ? "Draft" : `Versi ${version.version_number}`}`
        : "Standar Sampling";
    usePageTitle(title);
    const status = detail.error instanceof ApiClientError ? detail.error.status : undefined;
    if (status === 403 || status === 401) throw detail.error;

    const commands = { publish, delete: remove };
    const uncertainKind = publish.status === "uncertain" || publish.resending ? "publish"
        : remove.status === "uncertain" || remove.resending ? "delete" : null;
    const activeDialog = confirmation && canManage && confirmation.scope === scope
        && (uncertainKind || slot.attempt || version?.status === "DRAFT") ? confirmation : null;
    const savedRefreshFailed = publish.status === "refresh-failed" || (fromCreate && detail.isError && status !== 404);
    const externallyPublished = version?.status === "PUBLISHED" && fromCreate && !publishedHere;
    const pageNotice = savedRefreshFailed ? { text: standardNotice.saved, reload: true }
        : notice ?? (externallyPublished ? { text: standardNotice.published } : null);

    const open = (kind: VersionAction) => {
        if (version?.status !== "DRAFT" || !canManage || slot.get() || uncertainKind) return;
        setNotice(null);
        setConfirmation({ kind, expectedVersion: version.version, effectiveFrom: version.effective_from, scope });
    };
    const reload = async () => {
        const fresh = publish.status === "refresh-failed"
            ? await publish.checkData()
            : (await detail.refetch()).isSuccess;
        if (fresh) setNotice(null);
    };
    const run = async (kind: VersionAction, expectedVersion?: number) => {
        const command = commands[kind];
        if (!canManage) return;
        try {
            const result = expectedVersion === undefined
                ? await command.resend()
                : await command.submit({ expected_version: expectedVersion });
            if (!result.sent) return;
            setConfirmation(null);
            setNotice(null);
            if (kind === "publish") {
                setPublishedHere(true);
                notify({ title: `Standar sampling versi ${result.response.version_number} diterbitkan`, message: "" });
            } else {
                notify({ title: "Draft dihapus", message: "" });
                void router.navigate(listRoute);
            }
        } catch (error) {
            const held = slot.get();
            // Only an acknowledged refusal ends the attempt. A read or an access block keeps it.
            if (!held || !command.acknowledge(held.key)) return;
            setConfirmation(null);
            switch (apiErrorCode(error)) {
                case "STALE_VERSION":
                    setNotice({ text: standardNotice.stale, reload: true });
                    break;
                case "SAMPLING_STANDARD_PUBLISHED":
                    setNotice({ text: standardNotice.published });
                    void detail.refetch();
                    break;
                case "SAMPLING_STANDARD_NOT_FOUND":
                    void detail.refetch();
                    break;
                case "SAMPLING_STANDARD_EFFECTIVE_DATE_PAST":
                    setNotice({ text: standardNotice.past });
                    break;
                case "SAMPLING_STANDARD_INCOMPLETE":
                    if (error instanceof ApiClientError) setNotice({ text: `Standar tidak dapat diterbitkan. ${publishCause(error)}` });
                    break;
                default:
                    setNotice({ text: error instanceof ApiClientError ? error.message : "Permintaan tidak dapat diproses." });
            }
        }
    };
    const canStartWrite = version?.status === "DRAFT" && !uncertainKind && !slot.attempt
        && !publishedHere && !notice?.reload && notice?.text !== standardNotice.published;
    return (
        <div className="flex w-full min-w-0 flex-col gap-5">
            <Link {...listRoute} className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:underline">
                <ArrowLeft className="size-4" aria-hidden />Standar Sampling
            </Link>
            <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b bg-background py-3">
                <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
                    {version && <QCStatusBadge {...standardStatus[version.status]} />}
                    {version?.is_active && <QCStatusBadge label="Aktif" tone="success" />}
                </div>
                {canStartWrite && <SamplingStandardActions onOpen={open} />}
            </header>
            {uncertainKind && !activeDialog && <SamplingStandardRecovery outcome={commands[uncertainKind]} onResend={() => void run(uncertainKind)} />}
            {pageNotice && <MutationOutcomeNotice title={pageNotice.text} actionLabel={pageNotice.reload ? "Muat Ulang" : undefined}
                onAction={() => void reload()} disabled={detail.isFetching} />}
            {(detail.isLoading || waitingForCreatedVersion) && <QCLoading />}
            {status === 404 && <QCEmpty title="Standar sampling tidak ditemukan" />}
            {detail.isError && status !== 404 && !savedRefreshFailed && <QCError message="Standar sampling tidak dapat dimuat" onRetry={() => void detail.refetch()} />}
            {version && <>
                <SamplingStandardInfo version={version} />
                <SamplingStandardMatrix version={version} />
            </>}
            {activeDialog && <SamplingStandardActionDialog confirmation={activeDialog} outcome={commands[activeDialog.kind]}
                uncertain={uncertainKind === activeDialog.kind} onSubmit={() => void run(activeDialog.kind, activeDialog.expectedVersion)}
                onResend={() => void run(activeDialog.kind)}
                onClose={() => { if (slot.get()?.phase !== "sending") setConfirmation(null); }} />}
        </div>
    );
}
