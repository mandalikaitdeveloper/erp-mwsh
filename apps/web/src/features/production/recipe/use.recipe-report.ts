import { useAtomValue } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { useActionTableReport } from "@/hooks/use-table-report-actions";
import { useTableReportSelection } from "@/hooks/use-table-report-selection";
import {
    PRODUCTION_RECIPE_REPORT_COLUMN_KEYS,
    RequestProductionRecipeReportSchema,
    type QueryProductionRecipeDTO,
    type RequestProductionRecipeReportDTO,
} from "@erp/shared/production/recipe/recipe.schema";
import { printTableReportInHost } from "@/lib/utils/print-host";
import * as recipeService from "./recipe.service";
import { renderProductionRecipePrint } from "./recipe-print";

// The report query keeps filters and sort only: paging and the period are not part of the export (BR15).
export function buildRecipeReportRequest(
    params: QueryProductionRecipeDTO,
    scope: "ALL" | "SELECTED",
    selectedIds: readonly string[],
): RequestProductionRecipeReportDTO {
    const { page: _page, take: _take, start_month: _startMonth, start_year: _startYear, horizon: _horizon, ...query } = params;
    return RequestProductionRecipeReportSchema.parse({
        scope,
        query,
        columns: [...PRODUCTION_RECIPE_REPORT_COLUMN_KEYS],
        ...(scope === "SELECTED" ? { selected_ids: [...new Set(selectedIds)] } : {}),
    });
}

export function useRecipeReport(query: QueryProductionRecipeDTO, dataset: string) {
    const user = useAtomValue(currentUserAtom);
    const selection = useTableReportSelection({ actor: user?.id ?? null, dataset: `production.recipe.${dataset}`, query });
    const actions = useActionTableReport({
        csv: recipeService.exportCsv,
        report: recipeService.report,
        filename: "resep-bom.csv",
        render: renderProductionRecipePrint,
        print: printTableReportInHost,
    });
    const preparedBy = user
        ? {
            fullName: `${user.profile.first_name} ${user.profile.last_name ?? ""}`.trim(),
            position: user.position?.name ?? "",
            division: user.division?.name ?? "",
        }
        : undefined;

    return {
        ...selection,
        isPending: actions.isPending,
        exportCsv: (scope: "ALL" | "SELECTED") =>
            actions.exportCsvSnapshot(() => buildRecipeReportRequest(query, scope, selection.selectedIds)),
        printSingle: (itemId: string) =>
            actions.printPdfSnapshot(() => buildRecipeReportRequest(query, "SELECTED", [itemId]), preparedBy),
        printPdf: (scope: "ALL" | "SELECTED") =>
            actions.printPdfSnapshot(() => buildRecipeReportRequest(query, scope, selection.selectedIds), preparedBy),
    };
}
