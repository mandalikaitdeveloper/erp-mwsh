import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { chargeCategoryQueries } from "./charge-category.queries";
import { CHARGE_BILLED_BY_LABELS, CHARGE_TREATMENT_LABELS } from "./charge-category.labels";
import type { ResponseChargeCategoryDTO } from "@erp/shared/master/charge-category/charge-category.schema";
import type { PurchaseChargeBilledByDTO, PurchaseChargeTreatmentDTO } from "@erp/shared";

export type ChargeCategoryOption = { value: string; label: string; description: string };

export type ChargeCategoryExtra = { slug: string; name: string; treatment: PurchaseChargeTreatmentDTO; billed_by: PurchaseChargeBilledByDTO };
type PickerCategory = Pick<ResponseChargeCategoryDTO, "slug" | "name" | "treatment" | "billed_by"> & Partial<Pick<ResponseChargeCategoryDTO, "default_charge_type" | "default_percent_value">>;

// Picker for the PO editors: active categories (sorted by name; the server caps active categories at
// 200 — ACTIVE_CHARGE_CATEGORY_LIMIT — so one page of 500 is complete) plus the categories the PO
// already carries, taken from its own charge rows, so a retired category never blocks an amend.
// A category the PO carries shows the PO's snapshot classification, matching what the server keeps. Exception
// (po-discount BR8): when the master or the snapshot treatment is DISCOUNT, the server takes the master pair.
export function useChargeCategorySelector({ extraOptions = [] }: { extraOptions?: readonly ChargeCategoryExtra[] } = {}) {
    const query = useQuery({ ...chargeCategoryQueries.list({ is_active: true, sortBy: "name", sortOrder: "asc", take: 500 }), staleTime: 5 * 60_000 });
    const items = useMemo<PickerCategory[]>(() => {
        const own = new Map(extraOptions.map((extra) => [extra.slug, extra]));
        const active: PickerCategory[] = (query.data?.items ?? []).map((item) => {
            const snapshot = own.get(item.slug);
            const keepSnapshot = snapshot !== undefined && item.treatment !== "DISCOUNT" && snapshot.treatment !== "DISCOUNT";
            return keepSnapshot ? { ...item, treatment: snapshot.treatment, billed_by: snapshot.billed_by } : item;
        });
        const known = new Set(active.map((item) => item.slug));
        return [...active, ...extraOptions.filter((extra) => !known.has(extra.slug))];
    }, [query.data, extraOptions]);
    const bySlug = useMemo(() => new Map<string, PickerCategory>(items.map((item) => [item.slug, item])), [items]);
    const options = useMemo<ChargeCategoryOption[]>(() => items.map((item) => ({
        value: item.slug, label: item.name,
        description: `${CHARGE_TREATMENT_LABELS[item.treatment].label} · ${CHARGE_BILLED_BY_LABELS[item.billed_by].label}`,
    })), [items]);
    return { options, bySlug, isLoading: query.isLoading, error: query.error };
}
