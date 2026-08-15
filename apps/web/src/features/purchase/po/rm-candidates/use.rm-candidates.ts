import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ApiClientError } from "@/lib/api";
import { rmCandidatesKeys, rmCandidatesQueries } from "./rm-candidates.queries";
import { poQueries } from "../po.queries";
import { useFormPurchaseOrder } from "../use.po";
import type { RequestPurchaseOrderDTO, ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

/** `@erp/shared` exports the array-level `RequestPurchaseOrderDTO["items"]` but no per-item DTO alias; derive one locally. */
type PurchaseOrderItemInputDTO = NonNullable<RequestPurchaseOrderDTO["items"]>[number];

/** RM approved-to-order rows for a given month/year; defaults to the current calendar period at the call site. */
export function useRmCandidates(month: number, year: number) {
    return useQuery(rmCandidatesQueries.list({ month, year }));
}

/** Supplier comparison for one RM; disabled until an `rmSlug` is selected. */
export function useRmCandidateSuppliers(rmSlug: string | null) {
    const options = rmCandidatesQueries.suppliers(rmSlug ?? "");
    return useQuery({
        queryKey: options.queryKey,
        queryFn: rmSlug === null ? skipToken : options.queryFn,
    });
}

export type AddRmCandidateToPoInput = {
    supplier_slug: string;
    rm_slug: string;
    qty: number;
    unit_price: number;
};

/**
 * Composes the existing PO list/detail/create/replace hooks: appends to the
 * most-recently-created DRAFT PO for the supplier if one exists (merging into
 * an existing line for the same RM, preserving every other item's existing
 * fields including Work Order allocations), otherwise creates a new draft.
 * `sort_by` has no `updated_at` option on `QueryPurchaseOrderSchema`, so
 * "most recent" here means most recently *created*.
 */
export function useActionAddRmCandidateToPo() {
    const queryClient = useQueryClient();
    const { create, replace } = useFormPurchaseOrder();

    return useMutation<ResponsePurchaseOrderDTO, ApiClientError, AddRmCandidateToPoInput>({
        mutationFn: async ({ supplier_slug, rm_slug, qty, unit_price }) => {
            const existing = await queryClient.fetchQuery(
                poQueries.list({ status: "DRAFT", supplier_slug, take: 1, sort_by: "created_at", sort_order: "desc" }),
            );
            const draftRow = existing.items[0];

            if (!draftRow) {
                // This flow never allocates against a Work Order, so the full
                // qty must be declared as manual_qty — the service enforces
                // ordered_qty === manual_qty + sum(allocations) on every item.
                return create.mutateAsync({
                    supplier_slug,
                    po_date: new Date().toISOString(),
                    items: [{ rm_slug, ordered_qty: qty, manual_qty: qty, unit_price, allocations: [] }],
                });
            }

            const detail = await queryClient.fetchQuery(poQueries.detail(draftRow.slug));
            const existingItem = detail.items.find((item) => item.rm.slug === rm_slug);

            const toRequestItem = (item: (typeof detail.items)[number]): PurchaseOrderItemInputDTO => {
                const isMergeTarget = existingItem !== undefined && item.rm.slug === rm_slug;
                return {
                    item_slug: item.slug,
                    rm_slug: item.rm.slug,
                    ordered_qty: isMergeTarget ? item.ordered_qty + qty : item.ordered_qty,
                    // Bump manual_qty by the same amount as ordered_qty so the
                    // invariant above still holds — allocations are untouched
                    // since this flow never manages Work Order allocation.
                    manual_qty: isMergeTarget ? item.manual_qty + qty : item.manual_qty,
                    unit_price: item.unit_price,
                    allocations: item.allocations.map((a) => ({ work_order_id: a.work_order_id, allocated_qty: a.allocated_qty })),
                };
            };

            const items: PurchaseOrderItemInputDTO[] = existingItem
                ? detail.items.map(toRequestItem)
                : [...detail.items.map(toRequestItem), { rm_slug, ordered_qty: qty, manual_qty: qty, unit_price, allocations: [] }];

            return replace.mutateAsync({
                slug: draftRow.slug,
                body: {
                    supplier_slug: detail.supplier.slug,
                    po_date: detail.po_date.toISOString(),
                    expected_version: detail.version,
                    items,
                },
            });
        },
        onSuccess: () => {
            // The RM now has an active PO line, so the BE excludes it from
            // the candidate list — refetch so the card drops the row.
            void queryClient.invalidateQueries({ queryKey: rmCandidatesKeys.all, type: "all" });
        },
    });
}