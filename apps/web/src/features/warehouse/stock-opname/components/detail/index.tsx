import { useCallback, useMemo, useState } from "react";
import { Link, useBlocker } from "@tanstack/react-router";
import { useAtomValue, useSetAtom } from "jotai";
import { AlertTriangle, ArrowLeft } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { usePageTitle } from "@/components/providers/page-title";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { errorAtom } from "@/shared/store";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { downloadBlob } from "@/lib/utils";
import type {
    RequestCancelStockOpnameDTO,
    RequestReturnStockOpnameDTO,
    ResponseStockOpnameItemDTO,
    StockOpnameCountRowDTO,
} from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import {
    useActionStockOpname,
    useStockOpname,
    useStockOpnameItems,
    useStockOpnameItemTableState,
} from "../../use.stock-opname";
import { formatYearMonthLabel, parseCountInput } from "../../stock-opname.schema";
import { StockOpnameDetailHeader } from "./header";
import { StockOpnameDetailSummary } from "./summary-cards";
import { StockOpnameItemTable } from "./item-table";
import type { CountDraftMap } from "./item-columns";
import { StockOpnameDetailDialogs } from "./dialogs";
import { StockOpnameDecisions } from "./decisions";

interface Props {
    slug: string;
}

function extractUncountedMessages(error: ApiClientError): string[] {
    const body = error.body;
    if (typeof body !== "object" || body === null || !("details" in body) || !Array.isArray(body.details)) {
        return [];
    }
    return body.details
        .map((entry: unknown) => {
            if (typeof entry === "string") return entry;
            if (typeof entry === "object" && entry !== null && "message" in entry && typeof entry.message === "string") {
                return entry.message;
            }
            return null;
        })
        .filter((item): item is string => item !== null);
}

export function StockOpnameDetail({ slug }: Props) {
    const user = useAtomValue(currentUserAtom);
    const permissions = usePermissions();
    const setError = useSetAtom(errorAtom);

    const { opname, isLoading, isError, refetch } = useStockOpname(undefined, slug);
    usePageTitle(opname ? `Stock Opname — ${opname.document_number}` : "Detail Stock Opname");

    const [editOpen, setEditOpen] = useState(false);
    const [startOpen, setStartOpen] = useState(false);
    const [finishOpen, setFinishOpen] = useState(false);
    const [postOpen, setPostOpen] = useState(false);
    const [approveOpen, setApproveOpen] = useState(false);
    const [returnOpen, setReturnOpen] = useState(false);
    const [cancelOpen, setCancelOpen] = useState(false);
    const [uploadOpen, setUploadOpen] = useState(false);

    const [drafts, setDrafts] = useState<CountDraftMap>({});
    const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
    const [uncountedAlert, setUncountedAlert] = useState<{ message: string; items: string[] } | null>(null);

    const actions = useActionStockOpname({ postOpen, approveOpen });
    const itemState = useStockOpnameItemTableState(slug);

    const isStarted = opname !== undefined && opname.started_at !== null && opname.status !== "PLANNED";
    const isBlindRound =
        opname === undefined ||
        opname.status === "PLANNED" ||
        (opname.status === "COUNTING" && opname.count_round === 1) ||
        (opname.status === "CANCELLED" && opname.finished_at === null) ||
        (opname.summary.outside_count === null && opname.summary.accuracy_pct === null);
    const showResults = !isBlindRound;

    const effectiveItemParams = useMemo(
        () => ({
            ...itemState.queryParams,
            outside_only: showResults ? itemState.queryParams.outside_only : false,
        }),
        [itemState.queryParams, showResults],
    );

    const itemsQuery = useStockOpnameItems(slug, effectiveItemParams, {
        enabled: isStarted,
        counting: opname?.status === "COUNTING",
    });

    const unsavedCount = Object.keys(drafts).length;
    const hasUnsaved = unsavedCount > 0;

    const blocker = useBlocker({
        shouldBlockFn: () => true,
        enableBeforeUnload: hasUnsaved,
        disabled: !hasUnsaved,
        withResolver: true,
    });

    const handleActionError = useCallback(
        (err: unknown, fallback: string) => {
            if (err instanceof ApiClientError) {
                if (err.status === 409 && apiErrorCode(err) === "STOCK_OPNAME_STATUS_CONFLICT") {
                    setError({ message: err.message });
                    void refetch();
                    return;
                }
                setError({ message: err.message });
                return;
            }
            setError({ message: fallback });
        },
        [refetch, setError],
    );

    const handleCountChange = useCallback((row: ResponseStockOpnameItemDTO, raw: string) => {
        setRowErrors((prev) => {
            if (!(row.id in prev)) return prev;
            const next = { ...prev };
            delete next[row.id];
            return next;
        });
        const savedText = row.counted_qty !== null ? String(row.counted_qty) : "";
        setDrafts((prev) => {
            if (raw.trim() === savedText) {
                const next = { ...prev };
                delete next[row.id];
                return next;
            }
            return { ...prev, [row.id]: { raw, entity_type: row.entity_type } };
        });
    }, []);

    const handleSaveCounts = useCallback(async () => {
        const entries = Object.entries(drafts);
        if (entries.length === 0) return;

        const nextErrors: Record<string, string> = {};
        const validRows: StockOpnameCountRowDTO[] = [];

        for (const [itemId, draft] of entries) {
            const parsed = parseCountInput(draft.raw, draft.entity_type);
            if (!parsed.ok) {
                nextErrors[itemId] = parsed.message;
                continue;
            }
            validRows.push({ item_id: itemId, entity_type: draft.entity_type, counted_qty: parsed.value });
        }

        if (Object.keys(nextErrors).length > 0) {
            setRowErrors(nextErrors);
            return;
        }

        try {
            await actions.saveCounts.mutateAsync({ slug, body: { items: validRows } });
            setDrafts({});
            setRowErrors({});
            setUncountedAlert(null);
            await itemsQuery.refetch();
        } catch (err: unknown) {
            if (err instanceof ApiClientError && err.status === 422 && typeof err.body === "object" && err.body !== null && "details" in err.body && Array.isArray(err.body.details)) {
                const mapped: Record<string, string> = {};
                for (const issue of err.body.details) {
                    if (typeof issue !== "object" || issue === null || !("path" in issue) || !("message" in issue) || typeof issue.message !== "string") continue;
                    const path = Array.isArray(issue.path) ? issue.path.join(".") : String(issue.path);
                    const idxMatch = /^items\.(\d+)/.exec(path);
                    if (idxMatch) {
                        const row = validRows[Number(idxMatch[1])];
                        if (row) mapped[row.item_id] = issue.message;
                    }
                }
                if (Object.keys(mapped).length > 0) {
                    setRowErrors(mapped);
                    return;
                }
            }
            handleActionError(err, "Gagal menyimpan hitungan");
        }
    }, [actions.saveCounts, drafts, handleActionError, itemsQuery, slug]);

    const handleDownloadTemplate = useCallback(async () => {
        if (!opname) return;
        try {
            const blob = await actions.downloadTemplate.mutateAsync(slug);
            downloadBlob(blob, `template-${opname.document_number.toLowerCase()}.csv`);
        } catch (err: unknown) {
            handleActionError(err, "Gagal mengunduh template CSV");
        }
    }, [actions.downloadTemplate, handleActionError, opname, slug]);

    const handleStart = useCallback(async () => {
        try {
            await actions.start.mutateAsync(slug);
        } catch (err: unknown) {
            handleActionError(err, "Gagal memulai hitung");
            throw err;
        }
    }, [actions.start, handleActionError, slug]);

    const handleFinish = useCallback(async () => {
        setUncountedAlert(null);
        try {
            await actions.finish.mutateAsync(slug);
            await itemsQuery.refetch();
        } catch (err: unknown) {
            if (err instanceof ApiClientError && err.status === 422 && apiErrorCode(err) === "STOCK_OPNAME_UNCOUNTED") {
                setUncountedAlert({ message: err.message, items: extractUncountedMessages(err) });
                return;
            }
            handleActionError(err, "Gagal menyelesaikan hitung");
            throw err;
        }
    }, [actions.finish, handleActionError, itemsQuery, slug]);

    const handlePost = useCallback(async () => {
        try {
            await actions.post.mutateAsync({ slug });
        } catch (err: unknown) {
            handleActionError(err, "Gagal memposting stock opname");
            throw err;
        }
    }, [actions.post, handleActionError, slug]);

    const handleApprove = useCallback(async () => {
        try {
            await actions.approve.mutateAsync({ slug });
        } catch (err: unknown) {
            handleActionError(err, "Gagal menyetujui stock opname");
            throw err;
        }
    }, [actions.approve, handleActionError, slug]);

    const handleReturn = useCallback(
        async (body: RequestReturnStockOpnameDTO) => {
            try {
                await actions.returnOpname.mutateAsync({ slug, body });
            } catch (err: unknown) {
                if (err instanceof ApiClientError && err.status === 409 && apiErrorCode(err) === "STOCK_OPNAME_STATUS_CONFLICT") {
                    setError({ message: err.message });
                    void refetch();
                }
                throw err;
            }
        },
        [actions.returnOpname, refetch, setError, slug],
    );

    const handleCancel = useCallback(
        async (body: RequestCancelStockOpnameDTO) => {
            try {
                await actions.cancel.mutateAsync({ slug, body });
                setDrafts({});
            } catch (err: unknown) {
                if (err instanceof ApiClientError && err.status === 409 && apiErrorCode(err) === "STOCK_OPNAME_STATUS_CONFLICT") {
                    setError({ message: err.message });
                    void refetch();
                }
                throw err;
            }
        },
        [actions.cancel, refetch, setError, slug],
    );

    if (isLoading) {
        return (
            <div className="flex w-full flex-col gap-5">
                <Skeleton className="h-4 w-36" />
                <Card className="rounded-md border-border shadow-none">
                    <CardContent className="flex flex-col gap-3 p-6">
                        <Skeleton className="h-7 w-64" />
                        <Skeleton className="h-4 w-48" />
                    </CardContent>
                </Card>
            </div>
        );
    }

    if (isError || !opname) {
        return (
            <div className="flex w-full flex-col gap-4">
                <Link
                    to="/warehouse/stock-opname"
                    className="inline-flex w-fit items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground"
                >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Kembali ke Daftar
                </Link>
                <Alert variant="destructive">
                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                    <AlertTitle>Stock opname tidak ditemukan</AlertTitle>
                    <AlertDescription>
                        Dokumen tidak tersedia atau berada di luar cakupan gudang Anda.
                    </AlertDescription>
                </Alert>
            </div>
        );
    }

    const isPjAccount = Boolean(user && opname.pj.id === user.id);
    const isPjActor = isPjAccount || permissions.isSuperAdmin;
    const hasWrite = permissions.has(PERMISSIONS.warehouse.opnameWrite);
    const hasApprove = permissions.has(PERMISSIONS.warehouse.opnameApprove);
    const canActAsPj = hasWrite && isPjActor;
    const canApproveOrReturn = hasApprove && !isPjAccount;

    const latestReturnDecision = [...opname.decisions]
        .reverse()
        .find((decision) => decision.type === "RETURN");

    const showEntityType =
        opname.warehouse.type.length > 1 ||
        new Set(itemsQuery.items.map((item) => item.entity_type)).size > 1;

    const pendingAction = actions.start.isPending
        ? "start"
        : actions.finish.isPending
          ? "finish"
          : actions.post.isPending
            ? "post"
            : actions.approve.isPending
              ? "approve"
              : null;

    const diffItemCount =
        opname.summary.accuracy_pct !== null
            ? Math.round(opname.summary.item_count * (1 - opname.summary.accuracy_pct / 100))
            : 0;
    const countMonthLabel = opname.count_month
        ? formatYearMonthLabel(opname.count_month)
        : formatYearMonthLabel(opname.stock_period);

    return (
        <div className="flex w-full flex-col gap-5">
            <Link
                to="/warehouse/stock-opname"
                className="inline-flex w-fit items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground"
            >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Kembali ke Daftar
            </Link>

            <StockOpnameDetailHeader
                opname={opname}
                hasWrite={hasWrite}
                hasApprove={hasApprove}
                canActAsPj={canActAsPj}
                canApproveOrReturn={canApproveOrReturn}
                unsavedCount={unsavedCount}
                pendingAction={pendingAction}
                onEditPlan={() => setEditOpen(true)}
                onStartClick={() => setStartOpen(true)}
                onFinishClick={() => setFinishOpen(true)}
                onPostClick={() => setPostOpen(true)}
                onApproveClick={() => setApproveOpen(true)}
                onReturnClick={() => setReturnOpen(true)}
                onCancelClick={() => setCancelOpen(true)}
            />

            <StockOpnameDetailSummary
                showReturnAlert={opname.status === "COUNTING"}
                latestReturnDecision={latestReturnDecision}
                uncountedAlert={uncountedAlert}
                isStarted={isStarted}
                showResults={showResults}
                summary={opname.summary}
            />

            {isStarted && (
                <StockOpnameItemTable
                    slug={slug}
                    items={itemsQuery.items}
                    total={itemsQuery.total}
                    loadedPages={itemsQuery.loadedPages}
                    hasNextPage={itemsQuery.hasNextPage}
                    isFetchingNextPage={itemsQuery.isFetchingNextPage}
                    onLoadMore={() => void itemsQuery.fetchNextPage()}
                    isLoading={itemsQuery.isLoading}
                    isError={itemsQuery.isError}
                    onRetry={() => void itemsQuery.refetch()}
                    showEntityType={showEntityType}
                    showResults={showResults}
                    canEditCount={opname.status === "COUNTING" && canActAsPj}
                    canDownloadTemplate={opname.status === "COUNTING" && hasWrite}
                    search={itemState.search}
                    onSearchChange={itemState.setSearch}
                    outsideOnly={itemState.outsideOnly}
                    onOutsideOnlyChange={itemState.setOutsideOnly}
                    uncountedOnly={itemState.uncountedOnly}
                    onUncountedOnlyChange={itemState.setUncountedOnly}
                    sortBy={itemState.sortBy}
                    sortOrder={itemState.sortOrder}
                    onSort={itemState.onSort}
                    drafts={drafts}
                    rowErrors={rowErrors}
                    onCountChange={handleCountChange}
                    onSaveCounts={() => void handleSaveCounts()}
                    isSavingCounts={actions.saveCounts.isPending}
                    onDownloadTemplate={() => void handleDownloadTemplate()}
                    isDownloadingTemplate={actions.downloadTemplate.isPending}
                    onOpenUpload={() => setUploadOpen(true)}
                />
            )}

            <StockOpnameDecisions decisions={opname.decisions} />

            <StockOpnameDetailDialogs
                slug={slug}
                opname={opname}
                diffItemCount={diffItemCount}
                countMonthLabel={countMonthLabel}
                editOpen={editOpen}
                onEditOpenChange={setEditOpen}
                startOpen={startOpen}
                onStartOpenChange={setStartOpen}
                finishOpen={finishOpen}
                onFinishOpenChange={setFinishOpen}
                postOpen={postOpen}
                onPostOpenChange={setPostOpen}
                approveOpen={approveOpen}
                onApproveOpenChange={setApproveOpen}
                returnOpen={returnOpen}
                onReturnOpenChange={setReturnOpen}
                cancelOpen={cancelOpen}
                onCancelOpenChange={setCancelOpen}
                uploadOpen={uploadOpen}
                onUploadOpenChange={setUploadOpen}
                isStartPending={actions.start.isPending}
                isFinishPending={actions.finish.isPending}
                isPostPending={actions.post.isPending}
                isApprovePending={actions.approve.isPending}
                isReturnPending={actions.returnOpname.isPending}
                isCancelPending={actions.cancel.isPending}
                onStart={handleStart}
                onFinish={handleFinish}
                onPost={handlePost}
                onApprove={handleApprove}
                onReturn={handleReturn}
                onCancel={handleCancel}
                onUploadApplied={() => {
                    setDrafts({});
                    setRowErrors({});
                    setUncountedAlert(null);
                    void itemsQuery.refetch();
                }}
                blockerStatus={blocker.status}
                onBlockerReset={() => blocker.reset?.()}
                onBlockerProceed={() => blocker.proceed?.()}
            />
        </div>
    );
}
