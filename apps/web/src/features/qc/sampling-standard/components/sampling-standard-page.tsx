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
import { QCEmpty, QCError, QCLoading, QCStatusBadge } from "@/features/qc/components/qc-ui";
import { showQCApiError } from "@/features/qc/qc-form";
import { useQCSession } from "@/features/qc/use.qc-session";
import { useRequireSamplingStandardRead } from "../require-sampling-standard-read";
import { samplingStandardIssuePath } from "../sampling-standard-form";
import type { SamplingStandardFormValues, toSamplingStandardRequest } from "../sampling-standard.schema";
import { specialDefaultText, standardNotice, standardStatus, standardText } from "../sampling-standard.labels";
import {
    useActionSamplingStandardArchive, useActionSamplingStandardDelete, useActionSamplingStandardPublish,
    useActionSamplingStandardRestore, useActionSamplingStandardSetDefault, useActionSamplingStandardSetSpecialDefault,
    useFormSamplingStandardSave,
    useSamplingStandardAttemptSlot, useSamplingStandardDetail,
} from "../use.sampling-standard";
import {
    holdsSpecialDefault, SamplingStandardActionDialog, SamplingStandardActions, SamplingStandardRecovery, RecoveryNotice,
    SpecialDefaultConfirm, writeKey,
    type VersionAction, type VersionConfirmation, type VersionTransition,
} from "./sampling-standard-actions";
import { SamplingStandardEditForm } from "./sampling-standard-edit-form";
import { SamplingStandardInfo } from "./sampling-standard-info";
import { SamplingStandardMatrix } from "./sampling-standard-matrix";

const firstListPage = { page: 1, take: LIST_TAKE_DEFAULT } as const;
type Notice = { text: string; reload?: boolean };
// ui.md → Elements: the toast of each reversible action names the version.
const transitionToast: Record<VersionTransition, (name: string) => string> = {
    "set-default": name => `${name} sekarang menjadi default`,
    "set-special-default": specialDefaultText.toast,
    archive: name => `${name} diarsipkan`,
    restore: name => `${name} dipulihkan`,
};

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
    const { has, hasAny } = usePermissions();
    const canWrite = has(PERMISSIONS.qc.samplingStandardWrite);
    const readOnly = !hasAny([PERMISSIONS.qc.samplingStandardWrite, PERMISSIONS.qc.samplingStandardPublish]);
    const slot = useSamplingStandardAttemptSlot();
    const save = useFormSamplingStandardSave({ slug, slot });
    const publish = useActionSamplingStandardPublish({ slug, slot });
    const remove = useActionSamplingStandardDelete({ slug, slot });
    const setDefault = useActionSamplingStandardSetDefault({ slug, slot });
    const setSpecialDefault = useActionSamplingStandardSetSpecialDefault({ slug, slot });
    const archive = useActionSamplingStandardArchive({ slug, slot });
    const restore = useActionSamplingStandardRestore({ slug, slot });
    const notify = useSetAtom(notificationAtom);
    const [confirmation, setConfirmation] = useState<VersionConfirmation | null>(null);
    // special-test AC45: the first mark "Default Uji Khusus" asks with the version shown at the click (L461).
    const [specialQuestion, setSpecialQuestion] = useState<{ name: string; expectedVersion: number; scope: string } | null>(null);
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
        setSpecialQuestion(null);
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
    usePageTitle(version?.name ?? "Standar Sampling");
    if (status === 403 || status === 401) throw detail.error;
    // ui.md → Buat Versi Baru: a new draft opens in display mode.
    if (fromCreate && version && !createHandled && pageRevision === revision) setCreateHandled(true);
    if (edit && (edit.scope !== scope || !canWrite)) setEdit(null);
    if (edit?.scope === scope && version?.status === "PUBLISHED" && !saveUncertain && !save.isSaving) {
        setEdit(null);
        setNotice({ text: standardNotice.published });
    }
    const editing = canWrite && edit?.scope === scope && (status !== 404 || saveUncertain || save.isSaving) ? edit : null;

    const commands = { publish, delete: remove, "set-default": setDefault, "set-special-default": setSpecialDefault, archive, restore };
    const kinds = ["publish", "delete", "set-default", "set-special-default", "archive", "restore"] as const;
    const uncertainKind = kinds.find(kind => commands[kind].status === "uncertain" || commands[kind].resending) ?? null;
    const activeDialog = confirmation && has(writeKey(confirmation.kind)) && confirmation.scope === scope
        && (uncertainKind || slot.attempt || version?.status === "DRAFT") ? confirmation : null;
    const refreshFailed = [save, publish, setDefault, setSpecialDefault, archive, restore].find(command => command.status === "refresh-failed");
    const savedRefreshFailed = refreshFailed !== undefined || (fromCreate && detail.isError && status !== 404 && !createHandled);
    const externallyPublished = version?.status === "PUBLISHED" && fromCreate && !publishedHere;
    const pageNotice = savedRefreshFailed ? { text: standardNotice.saved, reload: true }
        : notice ?? (externallyPublished && !saveUncertain ? { text: standardNotice.published } : null);

    const open = (kind: VersionAction) => {
        if (version?.status !== "DRAFT" || !has(writeKey(kind)) || slot.get() || uncertainKind) return;
        setNotice(null);
        setConfirmation({ kind, expectedVersion: version.version, scope });
    };
    const reload = async () => {
        const fresh = refreshFailed ? await refreshFailed.checkData() : (await detail.refetch()).isSuccess;
        if (fresh) {
            if (notice?.text === standardNotice.stale) setEdit(null);
            setNotice(null);
        }
    };
    const runSave = async (body: ReturnType<typeof toSamplingStandardRequest> | undefined, setError: UseFormSetError<SamplingStandardFormValues>) => {
        if (!canWrite || !editing || (body && notice?.text === standardNotice.stale)) return;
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
                case "SAMPLING_STANDARD_NAME_TAKEN":
                    // AC7: the name is unique without regard to case and spaces.
                    setError("name", { type: "server", message: "Nama versi sudah dipakai" });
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
    /** Maps a refusal that ends the attempt to the page notice. Returns true when it reads the version again. */
    const refuse = (error: unknown, stale: string): boolean => {
        const reread = (text?: string) => {
            if (text) setNotice({ text });
            void detail.refetch();
            return true;
        };
        switch (apiErrorCode(error)) {
            case "STALE_VERSION":
                setNotice({ text: stale, reload: true });
                return false;
            case "SAMPLING_STANDARD_PUBLISHED":
                return reread(standardNotice.published);
            case "SAMPLING_STANDARD_IS_DEFAULT":
                return reread(standardNotice.isDefault);
            case "SAMPLING_STANDARD_IS_SPECIAL_DEFAULT":
                return reread(standardNotice.isSpecialDefault);
            case "SAMPLING_STANDARD_NOT_PUBLISHED":
            case "SAMPLING_STANDARD_NOT_ARCHIVED":
                return reread(standardNotice.changed);
            case "SAMPLING_STANDARD_NOT_FOUND":
                return reread();
            case "SAMPLING_STANDARD_INCOMPLETE":
                if (error instanceof ApiClientError) setNotice({ text: `Standar tidak dapat diterbitkan. ${publishCause(error)}` });
                return false;
            default:
                setNotice({ text: error instanceof ApiClientError ? error.message : "Permintaan tidak dapat diproses." });
                return false;
        }
    };
    const run = async (kind: VersionAction, expectedVersion?: number) => {
        const command = commands[kind];
        if (!has(writeKey(kind))) return;
        try {
            const result = expectedVersion === undefined
                ? await command.resend()
                : await command.submit({ expected_version: expectedVersion });
            if (!result.sent) return;
            setConfirmation(null);
            setNotice(null);
            if (kind === "publish") {
                setPublishedHere(true);
                notify({ title: `${result.response.name} diterbitkan`, message: "" });
            } else {
                notify({ title: "Draft dihapus", message: "" });
                void router.navigate(listRoute);
            }
        } catch (error) {
            const held = slot.get();
            // Only an acknowledged refusal ends the attempt. A read or an access block keeps it.
            if (!held || !command.acknowledge(held.key)) return;
            setConfirmation(null);
            refuse(error, standardNotice.stale);
        }
    };
    // Set default, archive, and restore are reversible: no confirmation, a toast after success (DS-M03).
    const runTransition = async (kind: VersionTransition, expectedVersion?: number) => {
        const command = commands[kind];
        if (!has(writeKey(kind))) return;
        if (expectedVersion !== undefined) setNotice(null);
        try {
            const result = expectedVersion === undefined
                ? await command.resend()
                : await command.submit({ expected_version: expectedVersion });
            if (!result.sent) return;
            setNotice(null);
            notify({ title: transitionToast[kind](result.response.name), message: "" });
        } catch (error) {
            const held = slot.get();
            if (!held || !command.acknowledge(held.key)) return;
            // special-test ui.md: after a definite refusal of the mark, the page shows the current mark.
            if (!refuse(error, standardNotice.staleVersion) && kind === "set-special-default") void detail.refetch();
        }
    };
    const transition = (kind: VersionTransition) => {
        if (!version || slot.get()) return;
        if (kind === "set-special-default" && !version.special_default_slug) {
            setNotice(null);
            setSpecialQuestion({ name: version.name, expectedVersion: version.version, scope });
            return;
        }
        void runTransition(kind, version.version);
    };
    const resend = (kind: VersionAction | VersionTransition) =>
        void (kind === "publish" || kind === "delete" ? run(kind) : runTransition(kind));
    const canStartWrite = version !== undefined && !editing && !saveUncertain && !uncertainKind && !slot.attempt && !savedRefreshFailed
        && !(publishedHere && version.status === "DRAFT") && !notice?.reload && notice?.text !== standardNotice.published;
    return (
        <div className="flex w-full min-w-0 flex-col gap-5">
            <Link {...listRoute} className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:underline">
                <ArrowLeft className="size-4" aria-hidden />Standar Sampling
            </Link>
            <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b bg-background py-3">
                <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <h1 className="text-2xl font-bold tracking-tight text-foreground">{version?.name ?? "Standar Sampling"}</h1>
                        {version && <QCStatusBadge {...standardStatus[version.status]} />}
                        {version?.is_default && <QCStatusBadge label="Default" tone="success" />}
                        {version && holdsSpecialDefault(version) && <QCStatusBadge label={specialDefaultText.pill} tone="success" />}
                    </div>
                    {readOnly && <p className="text-sm text-muted-foreground">{standardText.maintainer}</p>}
                </div>
                {canStartWrite && <SamplingStandardActions version={version} onOpen={open}
                    onTransition={transition}
                    onEdit={() => {
                        if (!canWrite || slot.get() || version.status !== "DRAFT") return;
                        setNotice(null);
                        setEdit({ version, scope });
                    }} />}
            </header>
            {uncertainKind && !activeDialog && <SamplingStandardRecovery outcome={commands[uncertainKind]}
                perm={writeKey(uncertainKind)} onResend={() => resend(uncertainKind)} />}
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
            {specialQuestion?.scope === scope && has(writeKey("set-special-default")) && <SpecialDefaultConfirm
                name={specialQuestion.name} onClose={() => setSpecialQuestion(null)}
                onConfirm={() => runTransition("set-special-default", specialQuestion.expectedVersion)} />}
        </div>
    );
}
