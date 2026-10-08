import { useAtomValue } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { useActionTableReport } from "@/hooks/use-table-report-actions";
import { useTableReportSelection } from "@/hooks/use-table-report-selection";
import { RequestFGRecipeTableReportSchema, type QueryFGRecipeDTO, type RequestFGRecipeTableReportDTO } from "@erp/shared/forecast/recipe/recipe.schema";
import * as service from "./recipe.service";

export function buildRecipeReportRequest(params: QueryFGRecipeDTO, scope: "ALL" | "SELECTED", selectedIds: readonly string[]): RequestFGRecipeTableReportDTO {
    const { page: _page, take: _take, ...query } = params;
    return RequestFGRecipeTableReportSchema.parse({ scope, query, ...(scope === "SELECTED" ? { selected_ids: [...new Set(selectedIds)] } : {}) });
}
export function useRecipeReport(query: QueryFGRecipeDTO, dataset: string) {
    const user = useAtomValue(currentUserAtom);
    const selection = useTableReportSelection({ actor: user?.id ?? null, dataset: `recipe.${dataset}`, query });
    const actions = useActionTableReport({ csv: service.exportReportCsv, report: service.report, filename: "recipes.csv" });
    const preparedBy = user ? { fullName: `${user.profile.first_name} ${user.profile.last_name ?? ""}`.trim(), position: user.position?.name ?? "", division: user.division?.name ?? "" } : undefined;
    return { ...selection, isPending: actions.isPending,
        exportCsv: (scope: "ALL" | "SELECTED") => actions.exportCsvSnapshot(() => buildRecipeReportRequest(query, scope, selection.selectedIds)),
        printPdf: (scope: "ALL" | "SELECTED") => actions.printPdfSnapshot(() => buildRecipeReportRequest(query, scope, selection.selectedIds), preparedBy),
    };
}
