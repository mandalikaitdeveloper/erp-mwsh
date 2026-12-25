import { useState } from "react";
import { Printer, Search } from "lucide-react";
import { Can } from "@/components/auth/can";
import { UnitLockHint } from "@/components/signature/unit-lock-hint";
import { isUnitLocked } from "@/components/signature/unit-stage";
import { Button } from "@/components/ui/button";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTablePagination } from "@/components/ui/table/data-table-pagination";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { RecommendationUnitPanel } from "@/features/forecast/recommendation/components/recommendation-unit-panel";
import { RecommendationSignedDialogs } from "@/features/forecast/recommendation/components/recommendation-signed-dialogs";
import { RecommendationMonthSheet } from "@/features/forecast/recommendation/components/recommendation-sheet";
import { useRecommendationUnit } from "@/features/forecast/recommendation/use.recommendation";
import { useActionProdevRecommendationPrint } from "@/features/prodev/sign-off/use.sign-off";
import { useProdevRecommendation, useProdevRecommendationState } from "@/features/prodev/use.projection";
import { TabState } from "../detail/tab-state";
import { CorrectionsDialog } from "./corrections-dialog";
import { RecommendationSignOff } from "./recommendation-sign-off";
import { PriorityFilter, PriorityMenu } from "@/features/forecast/rm/components/priority-controls";
import { RecommendationTable, workOrderOfPeriod } from "./recommendation-table";
import { WorkOrderDialog } from "./work-order-dialog";

interface Props {
    id: string;
    canEdit: boolean;
}

type Dialog = "corrections" | "work-order" | null;

const NO_SELECTION: ReadonlySet<string> = new Set();

/**
 * Rekomendasi Material tab: the Prodev Recommendation per component item, bulk corrections, and draft Work Orders for
 * the chosen period (BR10). Page, take, search, and period live in the route URL (FD04).
 */
export function RecommendationTab({ id, canEdit }: Props) {
    const { search: searchInput, setSearch, queryParams, period, setPeriod, setPage, setPageSize, priority, setPriority } =
        useProdevRecommendationState();
    // The selection belongs to the period that it was made in: a change of the URL period (the picker, Back, or Forward)
    // makes the old selection void, so the Priority menu never takes a WO of another month (R1-R2-F2, FD04, BR2).
    const periodKey = `${period.year}-${period.month}`;
    const [selection, setSelection] = useState<{ periodKey: string; ids: ReadonlySet<string> }>({ periodKey, ids: NO_SELECTION });
    const selected = selection.periodKey === periodKey ? selection.ids : NO_SELECTION;
    // Every change of the URL period empties the selection for good, so Forward never brings the first visit back (S1-R3-F5).
    if (selection.periodKey !== periodKey) setSelection({ periodKey, ids: NO_SELECTION });
    const setSelected = (update: ReadonlySet<string> | ((previous: ReadonlySet<string>) => ReadonlySet<string>)) =>
        setSelection((previous) => ({
            periodKey,
            ids: typeof update === "function" ? update(previous.periodKey === periodKey ? previous.ids : NO_SELECTION) : update,
        }));
    const canPriority = usePermissions().has(PERMISSIONS.forecastRm.submit);
    const [dialog, setDialog] = useState<Dialog>(null);

    const recommendation = useProdevRecommendation(id, queryParams);
    const print = useActionProdevRecommendationPrint(id);
    // The same query as the unit panel: one request. A submitted or approved unit refuses the WO writers (BR22).
    const unit = { kind: "PRODEV", key: id, month: period.month, year: period.year } as const;
    const unitStage = useRecommendationUnit(unit).data?.stage;
    const locked = isUnitLocked(unitStage);
    const rows = recommendation.data?.items ?? [];
    const total = recommendation.data?.total ?? 0;
    // A selection never outlives its page: only the rows on screen can be edited (S22).
    const selectedRows = rows.filter((row) => selected.has(row.item_id));
    const hasSelection = selectedRows.length > 0;
    // "Atur Priority" of the selection menu: the WO of the chosen period of each selected row (ui.md:142).
    const priorityTargets = selectedRows.flatMap((row) => {
        const workOrder = workOrderOfPeriod(row, period);
        return workOrder ? [{ work_order_id: workOrder.id, expected_version: workOrder.version }] : [];
    });

    const reload = () => void recommendation.refetch();
    const closeDialog = () => setDialog(null);
    const changePage = (next: number) => {
        setSelected(new Set());
        setPage(next);
    };
    const toggle = (itemId: string) =>
        setSelected((prev) => {
            const next = new Set(prev);
            if (!next.delete(itemId)) next.add(itemId);
            return next;
        });

    return (
        <>
            <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-3 md:flex-row md:items-center">
                    <InputGroup className="w-full bg-card md:w-72">
                        <InputGroupAddon>
                            <Search className="size-4 text-muted-foreground" />
                        </InputGroupAddon>
                        <InputGroupInput
                            placeholder="Cari SKU atau nama..."
                            value={searchInput}
                            className="h-9 text-xs font-medium"
                            aria-label="Cari SKU atau nama"
                            onChange={(event) => {
                                setSearch(event.target.value);
                                setSelected(new Set());
                            }}
                        />
                    </InputGroup>
                    <div className="w-full md:w-44">
                        <PriorityFilter
                            value={priority}
                            onChange={(next) => {
                                setSelected(new Set());
                                setPriority(next);
                            }}
                        />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 md:ml-auto">
                        {/* The Priority menu follows `forecast:rm:submit` and the stage (it gates itself), not `prodev:manage` (FS01, BR3). */}
                        {hasSelection && (
                            <PriorityMenu
                                variant="bulk"
                                unit={{ kind: "PRODEV", key: id, ...period }}
                                targets={priorityTargets}
                                noWorkOrderCount={selectedRows.length - priorityTargets.length}
                                onDone={() => setSelected(new Set())}
                            />
                        )}
                        {canEdit && (
                            <Button size="sm" variant="outline" disabled={!hasSelection || locked} onClick={() => setDialog("corrections")}>
                                Bulk koreksi
                            </Button>
                        )}
                        {/* The period of the WO is also the period of the Priority: its holder must reach it (R1-R2-F1). */}
                        {(canEdit || canPriority) && (
                            <div className="flex items-center gap-2">
                                <span className="text-[10px] font-extrabold uppercase text-muted-foreground">Periode WO</span>
                                <MonthPicker value={period} onChange={(next) => { setSelected(new Set()); setPeriod(next); }} className="w-44" />
                            </div>
                        )}
                        <RecommendationMonthSheet readMonth={period} />
                        <Can perm={PERMISSIONS.prodev.read}>
                            <Button size="sm" variant="outline" disabled={print.isPending || recommendation.isLoading} onClick={() => void print.printPdf(queryParams, period)}>
                                <Printer className="mr-2 size-4" aria-hidden />Cetak / PDF
                            </Button>
                        </Can>
                        {canEdit && (
                            <Button size="sm" className="font-bold" disabled={!hasSelection || locked} onClick={() => setDialog("work-order")}>
                                Buat Draft WO
                            </Button>
                        )}
                    </div>
                </div>
                <UnitLockHint locked={locked} stage={unitStage} />
                {/* The toolbar stays mounted while a new search loads, so the input keeps its focus. */}
                <TabState isLoading={recommendation.isLoading} isError={recommendation.isError} onRetry={reload}>
                    {rows.length === 0 ? (
                        <p className="py-10 text-center text-sm text-muted-foreground">
                            {queryParams.search || priority ? "Tidak ada material yang cocok" : "Belum ada rekomendasi material"}
                        </p>
                    ) : (
                        <>
                            <RecommendationTable
                                id={id}
                                rows={rows}
                                canEdit={canEdit}
                                locked={locked}
                                selected={selected}
                                onToggle={toggle}
                                onConflict={reload}
                                period={period}
                            />
                            <DataTablePagination
                                page={queryParams.page ?? 1}
                                take={queryParams.take ?? 25}
                                total={total}
                                onPageChange={changePage}
                                onPageSizeChange={(next) => {
                                    setSelected(new Set());
                                    setPageSize(next);
                                }}
                            />
                        </>
                    )}
                </TabState>
                <RecommendationUnitPanel
                    unit={unit}
                    renderLegacy={(legacyFinished) => <RecommendationSignOff id={id} period={period} legacyFinished={legacyFinished} />}
                    renderDialog={(context) => <RecommendationSignedDialogs {...context} />}
                />
            </div>
            {dialog === "corrections" && (
                <CorrectionsDialog id={id} rows={selectedRows} onClose={closeDialog} onConflict={reload} />
            )}
            {dialog === "work-order" && (
                <WorkOrderDialog id={id} rows={selectedRows} period={period} onClose={closeDialog} onConflict={reload} />
            )}
        </>
    );
}
