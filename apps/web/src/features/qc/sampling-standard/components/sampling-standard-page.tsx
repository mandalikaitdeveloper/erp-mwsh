import { useEffect, useState } from "react";
import type { UseFormSetError } from "react-hook-form";
import type { ResponseQCSamplingStandardDTO } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { Link, useLocation, useRouter } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { ArrowLeft } from "lucide-react";
import { LIST_TAKE_DEFAULT } from "@erp/shared/lib/boundary";
import { usePageTitle } from "@/components/providers/page-title";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { usePermissions } from "@/features/auth/use.permissions";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import { notificationAtom } from "@/shared/store";
import { QCEmpty, QCError, QCLoading, QCStatusBadge } from "../../components/qc-ui";
import { showQCApiError } from "../../qc-form";
import { useQCSession } from "../../use.qc-session";
import { useRequireSamplingStandardRead } from "../require-sampling-standard-read";
import { samplingStandardIssuePath } from "../sampling-standard-form";
import type { SamplingStandardFormValues, toSamplingStandardRequest } from "../sampling-standard.schema";
import { standardNotice, standardStatus } from "../sampling-standard.labels";
import { useActionSamplingStandardDelete, useActionSamplingStandardPublish, useFormSamplingStandardSave, useSamplingStandardAttemptSlot, useSamplingStandardDetail } from "../use.sampling-standard";
import { RecoveryNotice, SamplingStandardActionDialog, SamplingStandardActions, SamplingStandardRecovery, type VersionAction, type VersionConfirmation } from "./sampling-standard-actions";
import { SamplingStandardEditForm } from "./sampling-standard-edit-form";
import { SamplingStandardInfo } from "./sampling-standard-info";
import { SamplingStandardMatrix } from "./sampling-standard-matrix";

const firstListPage = { page: 1, take: LIST_TAKE_DEFAULT } as const;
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
    useRequireSamplingStandardRead();
    const router = useRouter();
    const createdSlug = useLocation({ select: location => location.state.samplingStandardCreatedSlug });
    const [fromCreate] = useState(() => createdSlug === slug);
    // QA Q11: return to the list page, filter, and page size that opened this version.
    const listSearch = useLocation({ select: location => location.state.samplingStandardListSearch });
    const [listRoute] = useState(() => ({ to: "/qc/sampling-standard", search: listSearch ?? firstListPage }) as const);
    useEffect(() => {
        if (createdSlug !== slug) return;
        void router.navigate({
            to: ".", search: true, hash: true, replace: true, resetScroll: false,
            state: ({ samplingStandardCreatedSlug: _, ...rest }) => rest,
        });
    }, [createdSlug, router, slug]);
    const detail = useSamplingStandardDetail(slug, fromCreate);
    const { scope, revision } = useQCSession();
    const [pageRevision, setPageRevision] = useState(revision);
    const { hasAll } = usePermissions();
    const canManage = hasAll([PERMISSIONS.qc.samplingStandardWrite, PERMISSIONS.qc.samplingStandardPublish]);
    const slot = useSamplingStandardAttemptSlot();
    const save = useFormSamplingStandardSave({ slug, slot });
    const publish = useActionSamplingStandardPublish({ slug, slot });
    const remove = useActionSamplingStandardDelete({ slug, slot });
    const notify = useSetAtom(notificationAtom);
    const [confirmation, setConfirmation] = useState<VersionConfirmation | null>(null);
    const [notice, setNotice] = useState<Notice | null>(null);
    const [publishedHere, setPublishedHere] = useState(false);
    const [edit, setEdit] = useState<{ version: ResponseQCSamplingStandardDTO; scope: string } | null>(null);
    const [createHandled, setCreateHandled] = useState(false);
    const [savedVersion, setSavedVersion] = useState<{ version: ResponseQCSamplingStandardDTO; scope: string } | null>(null);
    if (pageRevision !== revision) {
        setPageRevision(revision);
        setEdit(null);
        setSavedVersion(null);
        setConfirmation(null);
        setNotice(null);
        setPublishedHere(false);
        setCreateHandled(true);
    }

    const waitingForCreatedVersion = fromCreate && !detail.isFetchedAfterMount && !detail.isError;
    const status = detail.error instanceof ApiClientError ? detail.error.status : undefined;
    const saveUncertain = save.status === "uncertain" || save.resending;
    const confirmed = savedVersion?.scope === scope ? savedVersion.version : undefined;
    if (savedVersion && (!confirmed || (detail.isSuccess && !detail.isFetching && detail.data.version >= confirmed.version))) {
        setSavedVersion(null);
    }
    // A replay can be older than a published version already returned by a read.
    const latest = confirmed && (!detail.data || confirmed.version > detail.data.version) ? confirmed : detail.data;
    const version = waitingForCreatedVersion || status === 404 || status === 403 || status === 401
        || (detail.isError && !confirmed) ? undefined : latest;
    const title = version
        ? `Standar Sampling: ${version.status === "DRAFT" ? "Draft" : `Versi ${version.version_number}`}`
        : "Standar Sampling";
    usePageTitle(title);
    if (status === 403 || status === 401) throw detail.error;
    if (fromCreate && version && !createHandled && pageRevision === revision) {
        setCreateHandled(true);
        if (version.status === "DRAFT" && canManage) setEdit({ version, scope });
    }
    if (edit && (edit.scope !== scope || !canManage)) setEdit(null);
    if (edit?.scope === scope && version?.status === "PUBLISHED" && !saveUncertain && !save.isSaving) {
        setEdit(null);
        setNotice({ text: standardNotice.published });
    }
    const editing = canManage && edit?.scope === scope && (status !== 404 || saveUncertain || save.isSaving) ? edit : null;

    const commands = { publish, delete: remove };
    const uncertainKind = publish.status === "uncertain" || publish.resending ? "publish"
        : remove.status === "uncertain" || remove.resending ? "delete" : null;
    const activeDialog = confirmation && canManage && confirmation.scope === scope
        && (uncertainKind || slot.attempt || version?.status === "DRAFT") ? confirmation : null;
    const savedRefreshFailed = save.status === "refresh-failed" || publish.status === "refresh-failed" || (fromCreate && detail.isError && status !== 404 && !createHandled);
    const externallyPublished = version?.status === "PUBLISHED" && fromCreate && !publishedHere;
    const pageNotice = savedRefreshFailed ? { text: standardNotice.saved, reload: true }
        : notice ?? (externallyPublished && !saveUncertain ? { text: standardNotice.published } : null);

    const open = (kind: VersionAction) => {
        if (version?.status !== "DRAFT" || !canManage || slot.get() || uncertainKind) return;
        setNotice(null);
        setConfirmation({ kind, expectedVersion: version.version, effectiveFrom: version.effective_from, scope });
    };
    const reload = async () => {
        const failed = [save, publish].find(command => command.status === "refresh-failed");
        const fresh = failed ? await failed.checkData() : (await detail.refetch()).isSuccess;
        if (fresh) {
            if (notice?.text === standardNotice.stale) setEdit(null);
            setNotice(null);
        }
    };
    const runSave = async (body: ReturnType<typeof toSamplingStandardRequest> | undefined, setError: UseFormSetError<SamplingStandardFormValues>) => {
        if (!canManage || !editing || (body && notice?.text === standardNotice.stale)) return;
        try {
            const result = body ? await save.submit(body) : await save.resend();
            if (!result.sent) return;
            setSavedVersion({ scope, version: result.response });
            setEdit(null);
            setNotice(null);
            notify({ title: "Perubahan disimpan", message: "" });
        } catch (error) {
            const held = slot.get();
            if (!held || !save.acknowledge(held.key)) return;
            switch (apiErrorCode(error)) {
                case "STALE_VERSION":
                    setNotice({ text: standardNotice.stale, reload: true });
                    break;
                case "SAMPLING_STANDARD_PUBLISHED":
                case "SAMPLING_STANDARD_NOT_FOUND":
                    setEdit(null);
                    if (apiErrorCode(error) === "SAMPLING_STANDARD_PUBLISHED") setNotice({ text: standardNotice.published });
                    void detail.refetch();
                    break;
                default:
                    showQCApiError(error, setError, samplingStandardIssuePath);
            }
        }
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
    const canStartWrite = version?.status === "DRAFT" && !editing && !saveUncertain && !uncertainKind && !slot.attempt && !savedRefreshFailed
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
                    {version?.is_default && <QCStatusBadge label="Default" tone="success" />}
                </div>
                {canStartWrite && <SamplingStandardActions onOpen={open} onEdit={() => {
                    if (!canManage || slot.get()) return;
                    setNotice(null);
                    setEdit({ version, scope });
                }} />}
            </header>
            {uncertainKind && !activeDialog && <SamplingStandardRecovery outcome={commands[uncertainKind]} onResend={() => void run(uncertainKind)} />}
            {saveUncertain && <RecoveryNotice outcome={save} />}
            {pageNotice && <MutationOutcomeNotice title={pageNotice.text} actionLabel={pageNotice.reload ? "Muat Ulang" : undefined}
                onAction={() => void reload()} disabled={detail.isFetching} />}
            {(detail.isLoading || waitingForCreatedVersion) && <QCLoading />}
            {status === 404 && <QCEmpty title="Standar sampling tidak ditemukan" />}
            {detail.isError && status !== 404 && !savedRefreshFailed && <QCError message="Standar sampling tidak dapat dimuat" onRetry={() => void detail.refetch()} />}
            {editing ? <SamplingStandardEditForm version={editing.version} uncertain={saveUncertain} busy={save.isSaving}
                canResend={save.canResend} stale={notice?.text === standardNotice.stale}
                onCancel={() => setEdit(null)} onSave={runSave} /> : version && <>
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
