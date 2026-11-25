import { z } from "zod";
import { StockBusinessDateSchema } from "@erp/shared/inventory/stock-condition/stock-condition.schema";
import type { PurchaseTrackingProductionStageDTO } from "@erp/shared/enums";
import {
    PurchaseTrackingQuantitySchema,
    RequestPurchaseTrackingProductionBaseSchema,
    RequestPurchaseTrackingShipmentCreateBaseSchema,
    type RequestPurchaseTrackingProductionDTO,
    type RequestPurchaseTrackingShipmentCreateDTO,
    type RequestPurchaseTrackingShipmentUpdateDTO,
    type ResponsePurchaseTrackingItemDTO,
    type ResponsePurchaseTrackingProductionDTO,
    type ResponsePurchaseTrackingShipmentDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { TRACKING_TRANSPORT_OPTIONS } from "./tracking.labels";

// Form values are strings: a date input holds "YYYY-MM-DD" or "", a quantity input holds text. The wire schemas of
// `@erp/shared` stay the authority for bounds; this file reuses their field schemas and converts the values.
// The form schemas derive from the refinement-free base request schemas of `@erp/shared` with `.omit()` (the wire keys the
// form does not hold) and `.extend()` (the string form fields). The base schemas are strict; `.strip()` keeps the form
// behavior of ignoring unknown keys.

type WithoutKey<T> = Omit<T, "idempotency_key">;
type Allocation = { po_item_slug: string; quantity: number };
const production = RequestPurchaseTrackingProductionBaseSchema.shape;
const shipment = RequestPurchaseTrackingShipmentCreateBaseSchema.shape;
// The wire rules of the allocation list: slug present, no duplicate item, 1 to 100 entries.
const ALLOCATIONS_SCHEMA = shipment.items;

const FormDateSchema = z
    .string()
    .refine((value) => value === "" || StockBusinessDateSchema.safeParse(value).success, "Tanggal tidak valid");

/** Optional text input: "" stays valid (the converter sends null or leaves it out); any other text must pass the wire field. */
const optionalTextFrom = (wire: z.ZodType) =>
    z.string().trim().superRefine((value, ctx) => {
        if (value === "") return;
        const parsed = wire.safeParse(value);
        if (parsed.success) return;
        for (const issue of parsed.error.issues) ctx.addIssue({ code: "custom", message: issue.message });
    });
const FormReasonSchema = optionalTextFrom(production.reason);
const TRANSPORT_CHOICES = TRACKING_TRANSPORT_OPTIONS.map(({ value }) => value) as [
    (typeof TRACKING_TRANSPORT_OPTIONS)[number]["value"],
    ...(typeof TRACKING_TRANSPORT_OPTIONS)[number]["value"][],
];

export const dateInputValue = (date: Date | null): string => (date === null ? "" : date.toISOString().slice(0, 10));
const orNull = (value: string): string | null => (value === "" ? null : value);
const trimmed = (value: string): string | null => value.trim() || null;

// Explicit decimals only: digits with an optional point or comma and one or two fractional digits. `Number()` would
// read "0x10" as 16, "1e3" as 1000 and "1.000" as 1, so the text is checked before it is converted.
const QUANTITY_FORMAT = /^\d+(?:[.,]\d{1,2})?$/;
export const QUANTITY_FORMAT_MESSAGE = "Format kuantitas tidak valid. Tulis angka dengan titik atau koma desimal, maksimal 2 digit.";

/** Parses a quantity input. Returns null for an empty value or any text that is not an explicit decimal. */
function parseQuantity(text: string): number | null {
    const trimmedText = text.trim();
    if (!QUANTITY_FORMAT.test(trimmedText)) return null;
    return Number(trimmedText.replace(",", "."));
}

/* ─── Production ────────────────────────────────────────────────────────── */

export const productionFormSchema = ({ requireReason }: { requireReason: boolean }) =>
    RequestPurchaseTrackingProductionBaseSchema.omit({ idempotency_key: true, expected_revision: true })
        .extend({
            planned_start_date: FormDateSchema,
            planned_finish_date: FormDateSchema,
            actual_start_date: FormDateSchema,
            actual_finish_date: FormDateSchema,
            blocker_note: optionalTextFrom(production.blocker_note),
            reason: FormReasonSchema,
        })
        .strip()
        .superRefine((value, ctx) => {
            const message = "Tanggal selesai tidak boleh sebelum tanggal mulai";
            if (value.planned_start_date && value.planned_finish_date && value.planned_finish_date < value.planned_start_date) {
                ctx.addIssue({ code: "custom", path: ["planned_finish_date"], message });
            }
            if (value.actual_start_date && value.actual_finish_date && value.actual_finish_date < value.actual_start_date) {
                ctx.addIssue({ code: "custom", path: ["actual_finish_date"], message });
            }
            if (requireReason && value.reason === "") ctx.addIssue({ code: "custom", path: ["reason"], message: "Catatan koreksi wajib diisi" });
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
    RequestPurchaseTrackingShipmentCreateBaseSchema.omit({ idempotency_key: true })
        .extend({
            transport_choice: z.enum(TRANSPORT_CHOICES),
            other_transport_method: z.string().trim().max(30, "Maksimal 30 karakter"),
            reference: optionalTextFrom(shipment.reference),
            shipped_on: FormDateSchema,
            eta_date: FormDateSchema,
            items: z.array(z.object({ po_item_slug: z.string(), quantity: z.string() })),
            reason: FormReasonSchema,
        })
        .strip()
        .superRefine((value, ctx) => {
            if (value.transport_choice === "OTHER" && value.other_transport_method === "") {
                ctx.addIssue({ code: "custom", path: ["other_transport_method"], message: "Isi metode pengiriman" });
            }
            // Rows with a quantity text, and the allocations of those whose quantity is valid.
            const populated: number[] = [];
            const valid: Array<{ row: number; allocation: Allocation }> = [];
            value.items.forEach((entry, index) => {
                if (entry.quantity.trim() === "") return;
                populated.push(index);
                const quantity = parseQuantity(entry.quantity);
                if (quantity === null) {
                    ctx.addIssue({ code: "custom", path: ["items", index, "quantity"], message: QUANTITY_FORMAT_MESSAGE });
                    return;
                }
                const parsed = PurchaseTrackingQuantitySchema.safeParse(quantity);
                if (!parsed.success) {
                    ctx.addIssue({ code: "custom", path: ["items", index, "quantity"], message: parsed.error.issues[0]?.message ?? "Kuantitas tidak valid" });
                    return;
                }
                valid.push({ row: index, allocation: { po_item_slug: entry.po_item_slug, quantity } });
            });
            if (populated.length === 0) ctx.addIssue({ code: "custom", path: ["items"], message: "Isi kuantitas minimal satu item PO" });
            // The wire rules of the allocation list (slug present, no duplicate, at most 100) come from the shared schema.
            const shared = ALLOCATIONS_SCHEMA.safeParse(valid.map((entry) => entry.allocation));
            if (!shared.success) {
                for (const issue of shared.error.issues) {
                    const position = issue.path[0];
                    const row = typeof position === "number" ? valid[position]?.row : undefined;
                    const field = issue.path[1];
                    // A quantity problem belongs to its row. A slug problem (blank, duplicate) has no control: the user
                    // never types a slug, so the list-level message explains why the save stopped.
                    ctx.addIssue({
                        code: "custom",
                        path: row !== undefined && field === "quantity" ? ["items", row, "quantity"] : ["items"],
                        message: issue.message,
                    });
                }
            }
            if (requireReason && value.reason === "") ctx.addIssue({ code: "custom", path: ["reason"], message: "Catatan wajib diisi" });
        });
export type ShipmentFormValues = z.input<ReturnType<typeof shipmentFormSchema>>;

function matchingTransportOption(method: string) {
    const normalizedMethod = method.trim().toLowerCase();
    return TRACKING_TRANSPORT_OPTIONS.find(
        (option) => option.label.toLowerCase() === normalizedMethod || option.value.toLowerCase() === normalizedMethod,
    );
}

export function shipmentFormDefaults(
    saved: ResponsePurchaseTrackingShipmentDTO | null,
    items: readonly ResponsePurchaseTrackingItemDTO[],
): ShipmentFormValues {
    const savedMethod = saved?.transport_method ?? "";
    const matchedMethod = matchingTransportOption(savedMethod);
    return {
        transport_method: saved === null ? "Laut (SEA)" : savedMethod,
        transport_choice: matchedMethod?.value ?? (savedMethod ? "OTHER" : "SEA"),
        other_transport_method: matchedMethod ? "" : savedMethod,
        reference: saved?.reference ?? "",
        shipped_on: dateInputValue(saved?.shipped_on ?? null),
        eta_date: dateInputValue(saved?.eta_date ?? null),
        items: items.map((item) => {
            const allocated = saved?.items.find((entry) => entry.po_item_slug === item.slug);
            return { po_item_slug: item.slug, quantity: allocated === undefined ? "" : String(allocated.quantity) };
        }),
        reason: "",
    };
}

/**
 * The form of a restored pending attempt: the defaults with the fields the attempt sent put on top. A restored sheet
 * shows what a resend will send, and a form that unlocks after a rejected resend keeps the user's edits.
 */
export function shipmentFormWithAttempt(
    defaults: ShipmentFormValues,
    body: WithoutKey<RequestPurchaseTrackingShipmentCreateDTO> | WithoutKey<RequestPurchaseTrackingShipmentUpdateDTO>,
): ShipmentFormValues {
    const values: ShipmentFormValues = { ...defaults };
    if (body.transport_method !== undefined) {
        const option = matchingTransportOption(body.transport_method);
        values.transport_method = body.transport_method;
        values.transport_choice = option?.value ?? "OTHER";
        values.other_transport_method = option ? "" : body.transport_method;
    }
    if (body.reference !== undefined) values.reference = body.reference ?? "";
    if (body.shipped_on !== undefined) values.shipped_on = body.shipped_on ?? "";
    if (body.eta_date !== undefined) values.eta_date = body.eta_date ?? "";
    if (body.reason !== undefined) values.reason = body.reason;
    const allocations = body.items;
    if (allocations !== undefined) {
        values.items = defaults.items.map((entry) => {
            const sent = allocations.find((allocation) => allocation.po_item_slug === entry.po_item_slug);
            return { po_item_slug: entry.po_item_slug, quantity: sent === undefined ? "" : String(sent.quantity) };
        });
    }
    return values;
}

function filledAllocations(values: ShipmentFormValues): Allocation[] {
    return values.items.flatMap((entry) => {
        const quantity = parseQuantity(entry.quantity);
        return quantity === null ? [] : [{ po_item_slug: entry.po_item_slug, quantity }];
    });
}

/** Sends the filled fields only. An unknown ETA stays out of the request. The arrival date comes only from Tandai Tiba. */
export function shipmentFormToCreateRequest(values: ShipmentFormValues): WithoutKey<RequestPurchaseTrackingShipmentCreateDTO> {
    const reference = trimmed(values.reference);
    return {
        transport_method: transportMethodValue(values),
        ...(reference === null ? {} : { reference }),
        ...(values.shipped_on === "" ? {} : { shipped_on: values.shipped_on }),
        ...(values.eta_date === "" ? {} : { eta_date: values.eta_date }),
        items: filledAllocations(values),
    };
}

function transportMethodValue(values: ShipmentFormValues): string {
    if (values.transport_choice === "OTHER") return values.other_transport_method.trim();
    return TRACKING_TRANSPORT_OPTIONS.find((option) => option.value === values.transport_choice)?.label ?? values.transport_method.trim();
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
    const savedOption = matchingTransportOption(saved.transport_method);
    const transport = savedOption?.value === values.transport_choice ? saved.transport_method : transportMethodValue(values);
    if (transport !== saved.transport_method) changes.transport_method = transport;
    const reference = trimmed(values.reference);
    if (reference !== saved.reference) changes.reference = reference;
    const dates = [
        ["shipped_on", saved.shipped_on],
        ["eta_date", saved.eta_date],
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

/** Adds the saved allocation back to the live shippable quantity while editing that shipment. */
export function shipmentItemShippableQty(
    item: ResponsePurchaseTrackingItemDTO,
    saved: ResponsePurchaseTrackingShipmentDTO | null,
): number {
    const savedQuantity = saved !== null && saved.arrived_on === null
        ? saved.items.find((entry) => entry.po_item_slug === item.slug)?.quantity ?? 0
        : 0;
    return item.shippable_qty + savedQuantity;
}

/* ─── API error paths ───────────────────────────────────────────────────── */

type ApiPath = string | ReadonlyArray<string | number>;

function pathParts(path: ApiPath): Array<string | number> {
    if (typeof path !== "string") return [...path];
    return path.split(".").filter(Boolean).map((part) => (/^\d+$/.test(part) ? Number(part) : part));
}

const SHIPMENT_FIELDS: readonly string[] = ["transport_method", "reference", "shipped_on", "eta_date", "reason"];
const PRODUCTION_FIELDS: readonly string[] = [
    "stage", "planned_start_date", "planned_finish_date", "actual_start_date", "actual_finish_date", "blocker_note", "reason",
];

/**
 * Form field for an API error path of a shipment write. The request only holds the populated rows, so an item index is
 * read through the submitted slugs, never as a position in the form. A path without a control returns null: show it as
 * a form message.
 */
export function shipmentFieldForApiPath(
    path: ApiPath,
    submittedSlugs: readonly string[],
    rows: ReadonlyArray<{ po_item_slug: string }>,
    transportChoice: ShipmentFormValues["transport_choice"] = "SEA",
): string | null {
    const [head, position] = pathParts(path);
    if (head === "items") {
        if (position === undefined) return "items";
        if (typeof position !== "number") return null;
        const slug = submittedSlugs[position];
        const row = slug === undefined ? -1 : rows.findIndex((entry) => entry.po_item_slug === slug);
        return row === -1 ? null : `items.${row}.quantity`;
    }
    if (head === "transport_method" && pathParts(path).length === 1) {
        return transportChoice === "OTHER" ? "other_transport_method" : "transport_choice";
    }
    return typeof head === "string" && SHIPMENT_FIELDS.includes(head) && pathParts(path).length === 1 ? head : null;
}

/** Form field for an API error path of a production write, or null when the path has no control. */
export function productionFieldForApiPath(path: ApiPath): string | null {
    const parts = pathParts(path);
    const [head] = parts;
    return parts.length === 1 && typeof head === "string" && PRODUCTION_FIELDS.includes(head) ? head : null;
}
