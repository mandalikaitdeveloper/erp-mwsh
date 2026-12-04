import type { ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { ResponseProductionRecipeListItemDTO } from "@erp/shared/production/recipe/recipe.schema";
import { Can } from "@/components/auth/can";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/table/data";
import { ListReportToolbar } from "@/components/ui/table/list-report-toolbar";
import { ReportButtons } from "@/components/ui/table/report-buttons";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { PERMISSIONS } from "@/shared/permissions";
import { formatNumber } from "@/lib/utils";
import { countRecipeFilters, type RecipeTableScope } from "../recipe-search";
import { RECIPE_MAX_PAGES, type useRecipeList, type useRecipeTableState } from "../use.recipe";
import { useRecipeReport } from "../use.recipe-report";
import { RECIPE_PAGE_SIZE } from "../recipe.queries";
import { recipeColumns } from "./recipe-columns";
import { RecipeItemRow } from "./recipe-item-row";
import { RecipeToolbar } from "./recipe-toolbar";

type RecipeTableState = ReturnType<typeof useRecipeTableState>;
type RecipeListState = ReturnType<typeof useRecipeList>;

const noop = () => undefined;

function EmptyBlock({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-md border border-dashed border-border p-8 text-center">
      <p className="text-sm font-bold text-foreground">{title}</p>
      {text && <p className="text-xs text-muted-foreground">{text}</p>}
      {action}
    </div>
  );
}

/** The four empty cases of a tab (ui.md, List, empty states). */
function EmptyState({ scope, filtered, onReset }: { scope: RecipeTableScope; filtered: boolean; onReset: () => void }) {
  const navigate = useNavigate();
  if (filtered) {
    return <EmptyBlock title="Resep tidak ditemukan" text="Ubah pencarian atau filter." action={<Button type="button" variant="outline" size="sm" onClick={onReset}>Atur Ulang</Button>} />;
  }
  if (scope === "missing") return <EmptyBlock title="Semua produk sudah punya resep" />;
  return (
    <EmptyBlock
      title="Belum ada resep"
      text="Buat resep dari tab Belum Ada Resep atau import CSV."
      action={(
        <Can perm={PERMISSIONS.production.recipeWrite}>
          <Button type="button" size="sm" onClick={() => void navigate({ to: "/production/recipe/import" })}>Import CSV</Button>
        </Can>
      )}
    />
  );
}

/** One tab of the list: its filter row, the toolbar, and the infinite table (BR13, BR14, BR28). */
export function RecipeTable({ scope, state, list, horizon, onEdit, onDelete }: {
  scope: RecipeTableScope;
  state: RecipeTableState;
  list: RecipeListState;
  horizon: number;
  onEdit: (row: ResponseProductionRecipeListItemDTO) => void;
  onDelete: (row: ResponseProductionRecipeListItemDTO) => void;
}) {
  const report = useRecipeReport(state.query, scope);
  const missing = scope === "missing";
  const title = missing ? "FG Tanpa Resep" : "Resep";
  const filtered = countRecipeFilters(state.filters) > 0 || state.search.value !== "";
  const columns = recipeColumns(scope, {
    sort: {
      sortBy: state.query.sortBy ?? "updated_at",
      sortOrder: state.query.sortOrder ?? "desc",
      onSort: state.onSort,
    },
    actions: { onPrintOne: report.printSingle, printDisabled: report.isPending, onEdit, onDelete },
    horizon,
  });
  const loadMore = {
    total: list.total,
    // The cap stops the batches; the screen then asks the user to narrow the filter (BR13).
    hasNextPage: list.hasNextPage && !list.atCap,
    isFetchingNextPage: list.isFetchingNextPage,
    onLoadMore: list.loadMore,
  };

  const toolbar = (columnSettings: ReactNode) => (
    <ListReportToolbar
      entityLabel={title}
      title={title}
      total={list.total}
      selectedCount={report.selectedCount}
      columnSettings={columnSettings}
      reloadLabel="Muat Ulang Daftar"
      onClearSelection={report.clearSelection}
      reports={(
        <ReportButtons
          selectedCount={report.selectedCount}
          isPending={report.isPending}
          onCsv={report.exportCsv}
          onPrint={report.printPdf}
        />
      )}
      isFetching={list.isFetchingNextPage}
      onRefresh={() => void list.refetch()}
    />
  );

  const showTable = !list.isLoading && !list.isError && list.items.length > 0;
  return (
    <div className="flex min-w-0 w-full flex-col gap-4">
      <RecipeToolbar
        title={title}
        search={state.search}
        filters={state.filters}
        onApplyFilters={state.applyFilters}
        onResetFilters={state.resetFilters}
      />
      {showTable ? (
        <div className="min-w-0 px-3 pb-3 sm:px-4">
          <DataTable
            tableId={`production-recipe-${scope}`}
            columns={columns}
            data={list.items}
            page={1}
            pageSize={RECIPE_PAGE_SIZE}
            total={list.total}
            onPageChange={noop}
            onPageSizeChange={noop}
            showPagination={false}
            virtualize={false}
            enableMultiSelect
            getRowId={(row) => row.item_id}
            rowSelection={report.rowSelection}
            onRowSelectionChange={report.onRowSelectionChange}
            selectedCount={report.selectedCount}
            renderSubComponent={missing ? undefined : (row) => <RecipeItemRow item={row} />}
            renderToolbar={toolbar}
            loadMore={loadMore}
          />
          {list.atCap && (
            <p className="pt-2 text-xs text-muted-foreground">
              {`Batas ${formatNumber(RECIPE_MAX_PAGES * RECIPE_PAGE_SIZE)} baris tercapai. Persempit filter untuk melihat data lain.`}
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4 px-3 pb-3 sm:px-4">
          {toolbar(null)}
          {list.isLoading && <TableSkeleton />}
          {!list.isLoading && list.isError && (
            <Alert variant="destructive">
              <AlertTitle>Resep tidak dapat dimuat</AlertTitle>
              <AlertDescription>
                <Button type="button" variant="outline" size="sm" onClick={() => void list.refetch()}>Muat Ulang Daftar</Button>
              </AlertDescription>
            </Alert>
          )}
          {!list.isLoading && !list.isError && (
            <EmptyState scope={scope} filtered={filtered} onReset={() => { state.resetFilters(); state.search.setValue(""); }} />
          )}
        </div>
      )}
    </div>
  );
}
