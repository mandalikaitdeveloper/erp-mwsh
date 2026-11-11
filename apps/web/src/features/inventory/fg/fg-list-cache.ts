import type { QueryClient } from "@tanstack/react-query";
import { QueryFGSchema, type ResponseFGDTO } from "@erp/shared/inventory/fg/fg.schema";
import { INVENTORY_FG_KEY } from "./fg.queries";
import type { FGListResult } from "./fg.service";

export function updateFGListRows(
    client: QueryClient,
    slugs: readonly string[],
    changes: Partial<Pick<ResponseFGDTO, "status" | "is_others" | "updated_at" | "updated_by">>,
) {
    const selected = new Set(slugs);
    const pages = client.getQueriesData<FGListResult>({
        queryKey: [INVENTORY_FG_KEY],
        predicate: ({ queryKey: [, params] }) => typeof params === "object" && params !== null,
    });

    for (const [key, page] of pages) {
        if (!page?.items.some((row) => selected.has(row.slug))) continue;
        const params = QueryFGSchema.safeParse(key[1]);
        if (!params.success || params.data.trash) continue;
        const { status, exclude_status, is_others } = params.data;
        const items = page.items.flatMap((row) => {
            if (!selected.has(row.slug)) return [row];
            const updated = { ...row, ...changes };
            const matchesStatus = status ? updated.status === status : updated.status !== exclude_status;
            const matchesOthers = is_others === undefined || updated.is_others === is_others;
            return matchesStatus && matchesOthers ? [updated] : [];
        });
        // Revalidation supplies the page order, replacement rows, and total.
        client.setQueryData(key, { ...page, items });
    }
}
