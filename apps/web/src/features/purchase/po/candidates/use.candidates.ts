import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ApiClientError } from "@/lib/api";
import { candidatesKeys, candidatesQueries } from "./candidates.queries";
import { poQueries } from "../po.queries";
import { purchasePoKeys } from "../po.queries";
import * as candidatesService from "./candidates.service";
import { useFormPurchaseOrder } from "../use.po";
import type {
    RequestPurchaseOrderDTO,
    ResponsePurchaseOrderDTO,
} from "@erp/shared/purchase/po/po.schema";
import type { ResponseExchangeRateDTO } from "@erp/shared/master/exchange-rate/exchange-rate.schema";
import type { RequestPurchaseRmCandidateDraftActionDTO } from "@erp/shared/purchase/po/candidates/action.schema";

/** Per-item shape of the PO request contract; the wire schema keeps it inline. */
type PurchaseOrderItemInputDTO = NonNullable<RequestPurchaseOrderDTO["items"]>[number];

/** RM approved-to-order rows for a given month/year; defaults to the current calendar period at the call site. */
export function useRmCandidates(month: number, year: number) {
    return useQuery(candidatesQueries.list({ month, year }));
}

/** RM candidates whose preferred supplier is a fragrance supplier (any source). */
export function useFragranceRmCandidates(month: number, year: number) {
    return useQuery(candidatesQueries.fragrance({ month, year }));
}

/** RM candidates whose preferred supplier is a non-fragrance LOCAL supplier. */
export function useGeneralLocalRmCandidates(month: number, year: number) {
    return useQuery(candidatesQueries.generalLocal({ month, year }));
}

/** RM candidates whose preferred supplier is a non-fragrance IMPORT supplier. */
export function useGeneralImportRmCandidates(month: number, year: number) {
    return useQuery(candidatesQueries.generalImport({ month, year }));
}

/** Supplier comparison for one RM; disabled until an `rmSlug` is selected. */
export function useRmCandidateSuppliers(rmSlug: string | null) {
    const options = candidatesQueries.suppliers(rmSlug ?? "");
    return useQuery({
        queryKey: options.queryKey,
        queryFn: rmSlug === null ? skipToken : options.queryFn,
    });
}

export function useFragranceRmCandidateSuppliers(rmSlug: string | null) {
    const options = candidatesQueries.fragranceSuppliers(rmSlug ?? "");
    return useQuery({
        queryKey: options.queryKey,
        queryFn: rmSlug === null ? skipToken : options.queryFn,
    });
}

type CandidatePoBaseInput = {
    supplier_slug: string;
    rm_slug: string;
    qty: number;
    unit_price: number;
};

type CandidateIdrPoInput = CandidatePoBaseInput & { currency: "IDR" };
type CandidateForeignPoInput = CandidatePoBaseInput & {
    currency: Exclude<NonNullable<RequestPurchaseOrderDTO["currency"]>, "IDR">;
    exchange_rate: ResponseExchangeRateDTO["rates"][Exclude<NonNullable<RequestPurchaseOrderDTO["currency"]>, "IDR">];
    exchange_rate_date: string;
};

export type AddRmCandidateToPoInput = CandidateIdrPoInput | CandidateForeignPoInput;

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
        mutationFn: async (input) => {
            const existing = await queryClient.fetchQuery(
                poQueries.list({ status: "DRAFT", supplier_slug: input.supplier_slug, take: 1, sort_by: "created_at", sort_order: "desc" }),
            );
            const draftRow = existing.items[0];

            if (!draftRow) {
                // This flow never allocates against a Work Order, so the full
                // qty must be declared as manual_qty — the service enforces
                // ordered_qty === manual_qty + sum(allocations) on every item.
                const exchangeFields = input.currency === "IDR"
                    ? {}
                    : {
                          exchange_rate: input.exchange_rate,
                          exchange_rate_date: input.exchange_rate_date,
                      };

                return create.mutateAsync({
                    supplier_slug: input.supplier_slug,
                    po_date: new Date().toISOString(),
                    ...exchangeFields,
                    items: [{
                        rm_slug: input.rm_slug,
                        ordered_qty: input.qty,
                        manual_qty: input.qty,
                        unit_price: input.unit_price,
                        allocations: [],
                    }],
                });
            }

            const detail = await queryClient.fetchQuery(poQueries.detail(draftRow.slug));
            const existingItem = (detail.items ?? []).find((item) => item.rm.slug === input.rm_slug);

            const toRequestItem = (item: NonNullable<ResponsePurchaseOrderDTO["items"]>[number]): PurchaseOrderItemInputDTO => {
                const isMergeTarget = existingItem !== undefined && item.rm.slug === input.rm_slug;
                return {
                    item_slug: item.slug,
                    rm_slug: item.rm.slug,
                    ordered_qty: isMergeTarget ? item.ordered_qty + input.qty : item.ordered_qty,
                    // Bump manual_qty by the same amount as ordered_qty so the
                    // invariant above still holds — allocations are untouched
                    // since this flow never manages Work Order allocation.
                    manual_qty: isMergeTarget ? item.manual_qty + input.qty : item.manual_qty,
                    unit_price: item.unit_price,
                    expected_delivery_date: item.expected_delivery_date?.toISOString() ?? null,
                    notes: item.notes,
                    override_reason: item.override_reason,
                    allocations: item.allocations.map((a) => ({ work_order_id: a.work_order_id, allocated_qty: a.allocated_qty })),
                };
            };

            const items: PurchaseOrderItemInputDTO[] = existingItem
                ? (detail.items ?? []).map(toRequestItem)
                : [...(detail.items ?? []).map(toRequestItem), { rm_slug: input.rm_slug, ordered_qty: input.qty, manual_qty: input.qty, unit_price: input.unit_price, expected_delivery_date: null, notes: null, override_reason: null, allocations: [] }];

            return replace.mutateAsync({
                slug: draftRow.slug,
                body: {
                    supplier_slug: detail.supplier.slug,
                    po_date: detail.po_date.toISOString(),
                    ...(detail.currency === "IDR" ? {} : {
                        exchange_rate: detail.exchange_rate,
                        exchange_rate_date: detail.exchange_rate_date?.toISOString() ?? null,
                    }),
                    expected_version: detail.version,
                    items,
                },
            });
        },
        onSuccess: () => {
            // The RM now has an active PO line, so the BE excludes it from
            // the candidate list — refetch so the card drops the row.
            void queryClient.invalidateQueries({ queryKey: candidatesKeys.all, type: "all" });
        },
    });
}

export function useActionAddFragranceRmCandidateToPo() {
    const queryClient = useQueryClient();
    return useMutation<ResponsePurchaseOrderDTO, ApiClientError, { rmSlug: string; body: RequestPurchaseRmCandidateDraftActionDTO }>({
        mutationFn: ({ rmSlug, body }) => candidatesService.addFragranceCandidateToDraft(rmSlug, body),
        onSuccess: () => {
            void Promise.all([
                queryClient.invalidateQueries({ queryKey: candidatesKeys.all, type: "all" }),
                queryClient.invalidateQueries({ queryKey: purchasePoKeys.all, type: "all" }),
            ]);
        },
    });
}
