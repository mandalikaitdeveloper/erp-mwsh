import type { Path } from "react-hook-form";
import type { PurchaseOrderFormValues } from "./po.form.schema";

const INDEX = /^(0|[1-9]\d*)$/;
const scalar = new Set(["supplier_slug", "po_date", "expected_delivery_date", "currency", "exchange_rate", "exchange_rate_date", "notes", "expected_version", "reason", "change_reason"]);
const item = new Set(["priority", "item_slug", "item_id", "unit_id", "ordered_qty", "manual_qty", "manual_reason", "unit_price", "expected_delivery_date", "notes", "override_reason", "sync_master_price", "allocations"]);
const allocation = new Set(["work_order_id", "allocated_qty"]);
const cancellation = new Set(["item_slug", "cancel_qty", "manual_cancel_qty", "allocation_cancellations"]);
const cancellationAllocation = new Set(["work_order_id", "cancel_qty"]);
const charge = new Set(["label", "charge_type", "percent_value", "fixed_amount"]);
const term = new Set(["slug", "percent_of_total", "due_date"]);

export function purchaseOrderFormPath(path: string | readonly (string | number)[]): Path<PurchaseOrderFormValues> | null {
    const segments = (typeof path === "string" ? path.split(".") : path).map(String);
    const [root, first, second, third, fourth] = segments;
    const valid =
        (segments.length === 1 && (scalar.has(root ?? "") || ["items", "cancellations", "charges", "payment_terms"].includes(root ?? ""))) ||
        (root === "items" && INDEX.test(first ?? "") && segments.length === 3 && item.has(second ?? "")) ||
        (root === "items" && INDEX.test(first ?? "") && second === "allocations" && INDEX.test(third ?? "") && segments.length === 5 && allocation.has(fourth ?? "")) ||
        (root === "cancellations" && INDEX.test(first ?? "") && segments.length === 3 && cancellation.has(second ?? "")) ||
        (root === "cancellations" && INDEX.test(first ?? "") && second === "allocation_cancellations" && INDEX.test(third ?? "") && segments.length === 5 && cancellationAllocation.has(fourth ?? "")) ||
        (root === "charges" && INDEX.test(first ?? "") && segments.length === 3 && charge.has(second ?? "")) ||
        (root === "payment_terms" && INDEX.test(first ?? "") && segments.length === 3 && term.has(second ?? ""));
    if (!valid) return null;
    // reason: runtime allowlist above is the sole narrowing point into RHF Path.
    return segments.join(".") as Path<PurchaseOrderFormValues>;
}
