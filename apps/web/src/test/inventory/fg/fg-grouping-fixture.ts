import type { ResponseFGDTO } from "@erp/shared/inventory/fg/fg.schema";

export function fgGroupingFixture(): ResponseFGDTO {
    return { slug: "fg-a", code: "FG-A", name: "Product", gender: "UNISEX", status: "ACTIVE", size: 100, category: "EDP", unit: "PCS", forecast_group: null, forecast_param: null, paired_rm: null, description: null, is_others: false, updated_by: null, created_at: new Date("2026-10-04T00:00:00Z"), updated_at: new Date("2026-10-04T00:00:00Z"), deleted_at: null };
}
