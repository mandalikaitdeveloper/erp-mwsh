import { z } from "zod";
import { StockBusinessDateSchema } from "@erp/shared/inventory/stock-condition/stock-condition.schema";
import type { PurchaseTrackingProductionStageDTO } from "@erp/shared/enums";
import {
    PurchaseTrackingQuantitySchema,
    PurchaseTrackingTransportMethodSchema,
    RequestPurchaseTrackingProductionSchema,
    type RequestPurchaseTrackingProductionDTO,
    type RequestPurchaseTrackingShipmentCreateDTO,
    type RequestPurchaseTrackingShipmentUpdateDTO,
    type ResponsePurchaseTrackingItemDTO,
    type ResponsePurchaseTrackingProductionDTO,
    type ResponsePurchaseTrackingShipmentDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";

// Form values are strings: a date input holds "YYYY-MM-DD" or "", a quantity input holds text. The wire schemas of
// `@erp/shared` stay the authority for bounds; this file reuses their field schemas and converts the values.

type WithoutKey<T> = Omit<T, "idempotency_key">;
const production = RequestPurchaseTrackingProductionSchema.shape;

const FormDateSchema = z
    .string()
    .refine((value) => value === "" || StockBusinessDateSchema.safeParse(value).success, "Tanggal tidak valid");
const FormReasonSchema = z.string().trim().max(500, "Alasan maksimal 500 karakter");

export const dateInputValue = (date: Date | null): string => (date === null ? "" : date.toISOString().slice(0, 10));
const orNull = (value: string): string | null => (value === "" ? null : value);
const trimmed = (value: string): string | null => value.trim() || null;

/** Parses a quantity input. A decimal comma is accepted. Returns null for an empty or non-numeric value. */
function parseQuantity(text: string): number | null {
    const normalized = text.trim().replace(",", ".");
    if (normalized === "") return null;
    const value = Number(normalized);
    return Number.isNaN(value) ? null : value;
}

/* ─── Production ────────────────────────────────────────────────────────── */

export const productionFormSchema = ({ requireReason }: { requireReason: boolean }) =>
    z
        .object({
            stage: production.stage,
            planned_start_date: FormDateSchema,
            planned_finish_date: FormDateSchema,
            actual_start_date: FormDateSchema,
            actual_finish_date: FormDateSchema,
            blocker_note: z.string().trim().max(500, "Catatan kendala maksimal 500 karakter"),
            reason: FormReasonSchema,
        })
        .superRefine((value, ctx) => {
            const message = "Tanggal selesai tidak boleh sebelum tanggal mulai";
            if (value.planned_start_date && value.planned_finish_date && value.planned_finish_date < value.planned_start_date) {
                ctx.addIssue({ code: "custom", path: ["planned_finish_date"], message });
            }
            if (value.actual_start_date && value.actual_finish_date && value.actual_finish_date < value.actual_start_date) {
                ctx.addIssue({ code: "custom", path: ["actual_finish_date"], message });
            }
            if (requireReason && value.reason === "") ctx.addIssue({ code: "custom", path: ["reason"], message: "Alasan koreksi wajib diisi" });
        });
export type ProductionFormValues = z.input<ReturnType<typeof productionFormSchema>> & { stage: PurchaseTrackingProductionStageDTO };

export function productionFormDefaults(saved: ResponsePurchaseTrackingProductionDTO | null): ProductionFormValues {
    return {
        stage: saved?.stage ?? "WAITING",
        planned_start_date: dateInputValue(saved?.planned_start_date ?? null),
        planned_finish_date: dateInputValue(saved?.planned_finish_date ?? null),
        actual_start_date: dateInputValue(saved?.actual_start_date ?? null),
        actual_finish_date: dateInputValue(saved?.actual_finish_date ?? null),
        blocker_note: saved?.blocker_note ?? "",
        reason: "",
    };
}

/** Empty dates and note become null, so a saved value can be cleared. `expectedRevision` is 0 for the first save. */
export function productionFormToRequest(values: ProductionFormValues, expectedRevision: number): WithoutKey<RequestPurchaseTrackingProductionDTO> {
    const reason = trimmed(values.reason);
    return {
        expected_revision: expectedRevision,
        stage: values.stage,
        planned_start_date: orNull(values.planned_start_date),
        planned_finish_date: orNull(values.planned_finish_date),
        actual_start_date: orNull(values.actual_start_date),
        actual_finish_date: orNull(values.actual_finish_date),
        blocker_note: trimmed(values.blocker_note),
        ...(reason === null ? {} : { reason }),
    };
}

/* ─── Shipment ──────────────────────────────────────────────────────────── */

export const shipmentFormSchema = ({ requireReason }: { requireReason: boolean }) =>
    z
        .object({
            transport_method: PurchaseTrackingTransportMethodSchema,
            reference: z.string().trim().max(100, "Referensi maksimal 100 karakter"),
            shipped_on: FormDateSchema,
            eta_date: FormDateSchema,
            arrived_on: FormDateSchema,
            items: z.array(z.object({ po_item_slug: z.string(), quantity: z.string() })),
            reason: FormReasonSchema,
        })
        .superRefine((value, ctx) => {
            let filled = 0;
            value.items.forEach((entry, index) => {
                if (entry.quantity.trim() === "") return;
                filled += 1;
                const parsed = PurchaseTrackingQuantitySchema.safeParse(parseQuantity(entry.quantity));
                if (!parsed.success) {
                    ctx.addIssue({ code: "custom", path: ["items", index, "quantity"], message: parsed.error.issues[0]?.message ?? "Kuantitas tidak valid" });
                }
            });
            if (filled === 0) ctx.addIssue({ code: "custom", path: ["items"], message: "Isi kuantitas minimal satu item PO" });
            if (value.shipped_on && value.arrived_on && value.arrived_on < value.shipped_on) {
                ctx.addIssue({ code: "custom", path: ["arrived_on"], message: "Tanggal tiba tidak boleh sebelum tanggal konfirmasi pengiriman" });
            }
            if (requireReason && value.reason === "") ctx.addIssue({ code: "custom", path: ["reason"], message: "Alasan wajib diisi" });
        });
export type ShipmentFormValues = z.input<ReturnType<typeof shipmentFormSchema>>;

type Allocation = { po_item_slug: string; quantity: number };

export function shipmentFormDefaults(
    saved: ResponsePurchaseTrackingShipmentDTO | null,
    items: readonly ResponsePurchaseTrackingItemDTO[],
): ShipmentFormValues {
    return {
        transport_method: saved?.transport_method ?? "",
        reference: saved?.reference ?? "",
        shipped_on: dateInputValue(saved?.shipped_on ?? null),
        eta_date: dateInputValue(saved?.eta_date ?? null),
        arrived_on: dateInputValue(saved?.arrived_on ?? null),
        items: items.map((item) => {
            const allocated = saved?.items.find((entry) => entry.po_item_slug === item.slug);
            return { po_item_slug: item.slug, quantity: allocated === undefined ? "" : String(allocated.quantity) };
        }),
        reason: "",
    };
}

function filledAllocations(values: ShipmentFormValues): Allocation[] {
    return values.items.flatMap((entry) => {
        const quantity = parseQuantity(entry.quantity);
        return quantity === null ? [] : [{ po_item_slug: entry.po_item_slug, quantity }];
    });
}

/** Sends the filled fields only. An unknown ETA or arrival stays out of the request. */
export function shipmentFormToCreateRequest(values: ShipmentFormValues): WithoutKey<RequestPurchaseTrackingShipmentCreateDTO> {
    const reference = trimmed(values.reference);
    const reason = trimmed(values.reason);
    return {
        transport_method: values.transport_method.trim(),
        ...(reference === null ? {} : { reference }),
        ...(values.shipped_on === "" ? {} : { shipped_on: values.shipped_on }),
        ...(values.eta_date === "" ? {} : { eta_date: values.eta_date }),
        ...(values.arrived_on === "" ? {} : { arrived_on: values.arrived_on }),
        items: filledAllocations(values),
        ...(reason === null ? {} : { reason }),
    };
}

const allocationsEqual = (next: readonly Allocation[], saved: readonly ResponsePurchaseTrackingShipmentDTO["items"][number][]): boolean =>
    next.length === saved.length &&
    next.every((entry) => saved.some((item) => item.po_item_slug === entry.po_item_slug && item.quantity === entry.quantity));

/**
 * Sends only the changed fields; a null clears an optional field and a changed item list replaces the whole set.
 * Returns null when nothing changed. The reason alone is not a change.
 */
export function shipmentFormToUpdateRequest(
    values: ShipmentFormValues,
    saved: ResponsePurchaseTrackingShipmentDTO,
): WithoutKey<RequestPurchaseTrackingShipmentUpdateDTO> | null {
    const changes: Partial<WithoutKey<RequestPurchaseTrackingShipmentUpdateDTO>> = {};
    const transport = values.transport_method.trim();
    if (transport !== saved.transport_method) changes.transport_method = transport;
    const reference = trimmed(values.reference);
    if (reference !== saved.reference) changes.reference = reference;
    const dates = [
        ["shipped_on", saved.shipped_on],
        ["eta_date", saved.eta_date],
        ["arrived_on", saved.arrived_on],
    ] as const;
    for (const [field, savedDate] of dates) {
        const next = orNull(values[field]);
        if (next !== orNull(dateInputValue(savedDate))) changes[field] = next;
    }
    const allocations = filledAllocations(values);
    if (!allocationsEqual(allocations, saved.items)) changes.items = allocations;
    if (Object.keys(changes).length === 0) return null;
    const reason = trimmed(values.reason);
    return { expected_revision: saved.revision, ...changes, ...(reason === null ? {} : { reason }) };
}

const cents = (value: number): number => Math.round(value * 100);

/**
 * Items whose confirmed quantity would pass the net ordered quantity. This only decides whether the form asks for a
 * reason; the server stays the authority. An unchanged confirmed quantity, an unconfirmed shipment and unavailable
 * shipped data (counted as zero) follow the write rule of the API.
 */
export function overShippedItemSlugs(
    values: ShipmentFormValues,
    items: readonly ResponsePurchaseTrackingItemDTO[],
    saved: ResponsePurchaseTrackingShipmentDTO | null,
): string[] {
    if (values.shipped_on === "") return [];
    return filledAllocations(values).flatMap((entry) => {
        const item = items.find((candidate) => candidate.slug === entry.po_item_slug);
        if (item === undefined) return [];
        const ownQuantity = saved?.is_shipped ? (saved.items.find((candidate) => candidate.po_item_slug === entry.po_item_slug)?.quantity ?? 0) : 0;
        if (saved?.is_shipped && cents(ownQuantity) === cents(entry.quantity)) return [];
        const shippedByOthers = cents(item.shipped_qty ?? 0) - cents(ownQuantity);
        return shippedByOthers + cents(entry.quantity) > cents(item.net_ordered_qty) ? [entry.po_item_slug] : [];
    });
}
