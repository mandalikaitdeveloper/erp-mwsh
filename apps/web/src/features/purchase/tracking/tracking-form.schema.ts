import { z } from "zod";
import { StockBusinessDateSchema } from "@erp/shared/inventory/stock-condition/stock-condition.schema";
import type { PurchaseTrackingProductionStageDTO } from "@erp/shared/enums";
import {
    PurchaseTrackingQuantitySchema,
    RequestPurchaseTrackingProductionBaseSchema,
    RequestPurchaseTrackingShipmentCreateBaseSchema,
    type RequestPurchaseTrackingProductionDTO,
    type RequestPurchaseTrackingBatchCreateDTO,
    type RequestPurchaseTrackingBatchUpdateDTO,
    type RequestPurchaseTrackingShipmentCreateDTO,
    type RequestPurchaseTrackingShipmentUpdateDTO,
    type ResponsePurchaseTrackingBatchDTO,
    type ResponsePurchaseTrackingItemDTO,
    type ResponsePurchaseTrackingProductionDTO,
    type ResponsePurchaseTrackingShipmentDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { QC_ARRIVAL_MAX_FILES } from "@erp/shared/qc/incoming/incoming.schema";
import { ARRIVAL_DOCUMENT_KINDS, MAX_FILES_MESSAGE, type ArrivalDocument } from "@/features/qc/incoming/incoming-forms";
import type { QCFileSelection } from "@/features/qc/qc-file-selection";
import { todayInJakarta } from "@/features/purchase/po/payment-form.schema";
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

export const PRODUCTION_DAYS_MESSAGE = "Isi bilangan bulat 1 sampai 999.";

/** Whole days as typed text, or null when the text is empty or not a whole number from 1 to 999 (the wire bounds). */
function parseProductionDays(text: string): number | null {
    const trimmedText = text.trim();
    if (!/^\d+$/.test(trimmedText)) return null;
    const parsed = production.production_days.safeParse(Number(trimmedText));
    return parsed.success ? (parsed.data ?? null) : null;
}

/** The start of the production the dialog shows: the stored start, or today (Asia/Jakarta) while the system has not set one. */
export function productionStartDay(saved: ResponsePurchaseTrackingProductionDTO | null, today: string = todayInJakarta()): string {
    return saved?.planned_start_date ? dateInputValue(saved.planned_start_date) : today;
}

/** BR17: the estimated finish is start + days. Returns "YYYY-MM-DD", or null when the start or the days are missing or invalid. */
export function productionEstimatedFinish(start: string, days: string): string | null {
    const count = parseProductionDays(days);
    if (start === "" || count === null || !StockBusinessDateSchema.safeParse(start).success) return null;
    const finish = new Date(`${start}T00:00:00.000Z`);
    finish.setUTCDate(finish.getUTCDate() + count);
    return finish.toISOString().slice(0, 10);
}

/**
 * BR35: the form holds no date. The system sets the start and the actual start; `Tandai Selesai` and `Batalkan Selesai`
 * send `finished` (not a form value: it is the action of a button).
 */
export const productionFormSchema = ({ requireReason }: { requireReason: boolean }) =>
    RequestPurchaseTrackingProductionBaseSchema.omit({ idempotency_key: true, expected_revision: true, finished: true, stage: true })
        .extend({
            production_days: z.string().trim(),
            blocker_note: optionalTextFrom(production.blocker_note),
            reason: FormReasonSchema,
        })
        .strip()
        .superRefine((value, ctx) => {
            if (value.production_days !== "" && parseProductionDays(value.production_days) === null) {
                ctx.addIssue({ code: "custom", path: ["production_days"], message: PRODUCTION_DAYS_MESSAGE });
            }
            if (requireReason && value.reason === "") ctx.addIssue({ code: "custom", path: ["reason"], message: "Catatan koreksi wajib diisi" });
        });
export type ProductionFormValues = z.input<ReturnType<typeof productionFormSchema>>;

export function productionFormDefaults(saved: ResponsePurchaseTrackingProductionDTO | null): ProductionFormValues {
    return {
        production_days: saved?.production_days == null ? "" : String(saved.production_days),
        blocker_note: saved?.blocker_note ?? "",
        reason: "",
    };
}

/**
 * IP-BR6: the form has no stage field, so the stage follows from the action. `Tandai Selesai` is `READY_TO_SHIP` and
 * `Batalkan Selesai` is `IN_PRODUCTION` (the server decides again on `finished`). A plain save keeps `READY_TO_SHIP` for a
 * finished item, and otherwise is `IN_PRODUCTION` with days and `WAITING` without.
 */
function derivedProductionStage(days: number | null, finished: boolean | undefined, savedFinished: boolean): PurchaseTrackingProductionStageDTO {
    if (finished === true) return "READY_TO_SHIP";
    if (finished === false) return "IN_PRODUCTION";
    if (savedFinished) return "READY_TO_SHIP";
    return days === null ? "WAITING" : "IN_PRODUCTION";
}

/**
 * A cleared note becomes null, so a saved value can be cleared. `expectedRevision` is 0 for the first save. `finished` is
 * `true` for `Tandai Selesai`, `false` for `Batalkan Selesai`, and left out for a plain save. `savedFinished` tells a plain
 * save that the item already has an actual finish.
 */
export function productionFormToRequest(
    values: ProductionFormValues,
    expectedRevision: number,
    finished?: boolean,
    savedFinished = false,
): WithoutKey<RequestPurchaseTrackingProductionDTO> {
    const reason = trimmed(values.reason);
    const days = parseProductionDays(values.production_days);
    return {
        expected_revision: expectedRevision,
        stage: derivedProductionStage(days, finished, savedFinished),
        // BR17: the server computes the finish from the start and the days; the form sends no date at all (BR35).
        production_days: days,
        blocker_note: trimmed(values.blocker_note),
        ...(finished === undefined ? {} : { finished }),
        ...(reason === null ? {} : { reason }),
    };
}

/**
 * IP-BR2: the request of the row button `Tandai Selesai` (`finished` true) or `Batalkan Selesai` (false). It carries the saved
 * days and note unchanged and the saved revision. It sends no reason: a completed PO has no inline button (IP-BR5).
 */
export function finishProductionRequest(saved: ResponsePurchaseTrackingProductionDTO, finished: boolean): WithoutKey<RequestPurchaseTrackingProductionDTO> {
    return productionFormToRequest(productionFormDefaults(saved), saved.revision, finished, saved.actual_finish_date !== null);
}

/* ─── Production batches ────────────────────────────────────────────────── */

const BATCH_QUANTITY_MESSAGE = "Isi kuantitas lebih dari 0, maksimal 2 angka desimal.";

/** The batch dialog: the typed quantity, days, note, and (on a completed PO) the correction note. The stage and the dates are the server's. */
export const batchFormSchema = ({ requireReason }: { requireReason: boolean }) =>
    z
        .object({
            quantity: z.string().trim(),
            production_days: z.string().trim(),
            blocker_note: optionalTextFrom(production.blocker_note),
            reason: FormReasonSchema,
        })
        .superRefine((value, ctx) => {
            const quantity = parseQuantity(value.quantity);
            if (quantity === null || !PurchaseTrackingQuantitySchema.safeParse(quantity).success) {
                ctx.addIssue({ code: "custom", path: ["quantity"], message: BATCH_QUANTITY_MESSAGE });
            }
            if (value.production_days !== "" && parseProductionDays(value.production_days) === null) {
                ctx.addIssue({ code: "custom", path: ["production_days"], message: PRODUCTION_DAYS_MESSAGE });
            }
            if (requireReason && value.reason === "") ctx.addIssue({ code: "custom", path: ["reason"], message: "Catatan koreksi wajib diisi" });
        });
export type BatchFormValues = z.input<ReturnType<typeof batchFormSchema>>;

/** A new batch starts with the unallocated quantity (empty at 0); a saved batch fills the form from its values. */
export function batchFormDefaults(saved: ResponsePurchaseTrackingBatchDTO | null, unallocated: number): BatchFormValues {
    return {
        quantity: saved === null ? (unallocated > 0 ? String(unallocated) : "") : String(saved.quantity),
        production_days: saved?.production_days == null ? "" : String(saved.production_days),
        blocker_note: saved?.blocker_note ?? "",
        reason: "",
    };
}

export function batchFormToCreateRequest(values: BatchFormValues): WithoutKey<RequestPurchaseTrackingBatchCreateDTO> {
    return {
        quantity: parseQuantity(values.quantity) ?? 0,
        production_days: parseProductionDays(values.production_days),
        blocker_note: trimmed(values.blocker_note),
    };
}

/** `finished` is `true` for `Tandai Selesai`, `false` for `Batalkan Selesai`, and left out for a plain save (PB-BR2). */
export function batchFormToUpdateRequest(values: BatchFormValues, expectedRevision: number, finished?: boolean): WithoutKey<RequestPurchaseTrackingBatchUpdateDTO> {
    const reason = trimmed(values.reason);
    return {
        expected_revision: expectedRevision,
        quantity: parseQuantity(values.quantity) ?? 0,
        production_days: parseProductionDays(values.production_days),
        blocker_note: trimmed(values.blocker_note),
        ...(finished === undefined ? {} : { finished }),
        ...(reason === null ? {} : { reason }),
    };
}

/** The row buttons: the saved days and note stay, the revision of the batch goes with the request. The server derives the stage (PB-BR9). */
export function finishBatchRequest(saved: ResponsePurchaseTrackingBatchDTO, finished: boolean): WithoutKey<RequestPurchaseTrackingBatchUpdateDTO> {
    return { expected_revision: saved.revision, production_days: saved.production_days, blocker_note: saved.blocker_note, finished };
}

/* ─── Shipment ──────────────────────────────────────────────────────────── */

const selection = z.custom<QCFileSelection>(
    (value) => typeof value === "object" && value !== null && "id" in value && typeof value.id === "string" && "file" in value && value.file instanceof File,
    "File tidak valid",
);
const documentSchema = z.object({ selection, kind: z.enum(ARRIVAL_DOCUMENT_KINDS) });
export const SHIPMENT_NOTE_REQUIRED_MESSAGE = "Catatan wajib diisi jika ETA diubah";
/** BR36: every shipment save leaves at least one active document, so the shipment reaches QC Incoming. */
export const SHIPMENT_DOCUMENT_REQUIRED_MESSAGE = "Lampirkan minimal 1 dokumen untuk dikirim ke QC.";
export const SHIPMENT_DESTINATION_REQUIRED_MESSAGE = "Gudang tujuan wajib dipilih";

/** BR37: a shipment carries only items whose supplier production is finished. */
export function isShipmentItemFinished(item: ResponsePurchaseTrackingItemDTO): boolean {
    return item.production?.actual_finish_date != null;
}

/**
 * BR38 with production batches (PB-BR3, PB-AC17): the item can start a shipment when it has quantity left to ship. The server holds
 * back the quantity whose batches are not finished, so `shippable_qty` above 0 already means a finished batch is waiting.
 */
export function canShipItem(item: ResponsePurchaseTrackingItemDTO): boolean {
    return item.shippable_qty > 0;
}

/**
 * The items the shipment sheet lists (BR37): finished items with shippable quantity, plus the items a saved shipment already
 * holds, whose stored quantity stays valid.
 */
export function shipmentSheetItems(
    items: readonly ResponsePurchaseTrackingItemDTO[],
    saved: ResponsePurchaseTrackingShipmentDTO | null,
): ResponsePurchaseTrackingItemDTO[] {
    return items.filter((item) => canShipItem(item) || (saved?.items.some((entry) => entry.po_item_slug === item.slug) ?? false));
}
export const TRANSIT_DAYS_MESSAGE = "Isi bilangan bulat 0 sampai 365.";
const TRANSIT_DAYS_MAX = 365;
const DAY_IN_MS = 86_400_000;

/** Parses the transit days input: a whole number from 0 to 365. Returns null for an empty value or any other text. */
export function parseTransitDays(text: string): number | null {
    const value = text.trim();
    if (!/^\d{1,3}$/.test(value)) return null;
    const days = Number(value);
    return days <= TRANSIT_DAYS_MAX ? days : null;
}

/** ETA = ship date + transit days (BR26), as "YYYY-MM-DD". Empty when the date is empty or the days are not valid. */
export function shipmentEtaDate(shippedOn: string, transitDays: string): string {
    const days = parseTransitDays(transitDays);
    if (days === null || !StockBusinessDateSchema.safeParse(shippedOn).success) return "";
    return new Date(Date.parse(`${shippedOn}T00:00:00Z`) + days * DAY_IN_MS).toISOString().slice(0, 10);
}

/**
 * The ship date of the form (BR35): the day the shipment is created, so today (Asia/Jakarta) for a new shipment, and the
 * stored date of a saved one. It never changes after the save. "" when a saved shipment has no ship date.
 */
export function shipmentShipDay(saved: ResponsePurchaseTrackingShipmentDTO | null, today: string = todayInJakarta()): string {
    return saved === null ? today : dateInputValue(saved.shipped_on);
}

/**
 * A saved shipment without a ship date (old data) can never get transit days: the server refuses them (BR35). The form
 * hides the input and the update request never sends the days for it.
 */
export function shipmentTransitDaysAvailable(saved: ResponsePurchaseTrackingShipmentDTO | null): boolean {
    return saved === null || shipmentShipDay(saved) !== "";
}

/**
 * The ETA the form shows (read-only): the ship date plus the typed days. A shipment saved before the release has no
 * transit days: while the days stay empty, its stored ETA shows as old data (BR27).
 */
export function shipmentEtaView(
    values: { transit_days: string },
    saved: ResponsePurchaseTrackingShipmentDTO | null,
    today: string = todayInJakarta(),
): { date: string; legacy: boolean } {
    const computed = shipmentEtaDate(shipmentShipDay(saved, today), values.transit_days);
    if (computed !== "") return { date: computed, legacy: false };
    const legacy = saved !== null && saved.transit_days == null && saved.eta_date !== null && values.transit_days.trim() === "";
    return legacy ? { date: dateInputValue(saved.eta_date), legacy: true } : { date: "", legacy: false };
}

/** BR12: the form changes or clears an ETA that the saved shipment already holds (the ship date never changes, BR35). */
export function changesExistingDate(values: { transit_days: string }, saved: ResponsePurchaseTrackingShipmentDTO | null): boolean {
    if (saved === null) return false;
    const etaBefore = dateInputValue(saved.eta_date);
    return etaBefore !== "" && shipmentEtaView(values, saved).date !== etaBefore;
}

type ShipmentSchemaOptions = {
    /** A completed PO: every change needs a note (correction). */
    requireNote: boolean;
    /** The saved shipment: a changed existing ship date or ETA needs a note (BR12). */
    saved?: ResponsePurchaseTrackingShipmentDTO | null;
    /** Active documents already stored: they count for the 5-document limit and for the BR3 rule. */
    storedDocumentCount?: number;
    /** After Terima Fisik the documents and the destination lock (shipment-arrival BR6): BR36 no longer applies. */
    received?: boolean;
};

export const shipmentFormSchema = ({ requireNote, saved = null, storedDocumentCount = 0, received = false }: ShipmentSchemaOptions) =>
    // The ETA is not a form field: the server computes it from the ship date and the transit days (BR26).
    RequestPurchaseTrackingShipmentCreateBaseSchema.omit({ idempotency_key: true })
        .extend({
            transport_choice: z.enum(TRANSPORT_CHOICES),
            other_transport_method: z.string().trim().max(30, "Maksimal 30 karakter"),
            reference: optionalTextFrom(shipment.reference),
            transit_days: z.string().trim(),
            items: z.array(z.object({ po_item_slug: z.string(), quantity: z.string() })),
            sj_number: optionalTextFrom(shipment.sj_number),
            sj_date: FormDateSchema,
            destination_warehouse_slug: z.string().trim(),
            // The destination of a Kertas Tester item, keyed by PO item slug. "" keeps the shipment destination.
            item_destinations: z.record(z.string(), z.string()),
            documents: z.array(documentSchema),
            note: optionalTextFrom(shipment.note),
        })
        .strip()
        .superRefine((value, ctx) => {
            if (value.transport_choice === "OTHER" && value.other_transport_method === "") {
                ctx.addIssue({ code: "custom", path: ["other_transport_method"], message: "Isi metode pengiriman" });
            }
            // BR26: transit days are a whole number from 0 to 365. The ship date is set by the system (BR35).
            if (value.transit_days !== "" && parseTransitDays(value.transit_days) === null) {
                ctx.addIssue({ code: "custom", path: ["transit_days"], message: TRANSIT_DAYS_MESSAGE });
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
            // BR3: a shipment that holds a document (stored or new) needs a destination. The ship date is always set (BR35).
            const documentCount = value.documents.length + storedDocumentCount;
            if (documentCount > QC_ARRIVAL_MAX_FILES) ctx.addIssue({ code: "custom", path: ["documents"], message: MAX_FILES_MESSAGE });
            // BR36: every save leaves at least one document and a destination warehouse.
            if (!received && documentCount === 0) ctx.addIssue({ code: "custom", path: ["documents"], message: SHIPMENT_DOCUMENT_REQUIRED_MESSAGE });
            if (!received && value.destination_warehouse_slug === "") {
                ctx.addIssue({ code: "custom", path: ["destination_warehouse_slug"], message: SHIPMENT_DESTINATION_REQUIRED_MESSAGE });
            }
            // BR12: a changed existing ship date or ETA needs a note. A completed PO needs one for every change.
            if (value.note === "") {
                if (changesExistingDate(value, saved)) ctx.addIssue({ code: "custom", path: ["note"], message: SHIPMENT_NOTE_REQUIRED_MESSAGE });
                else if (requireNote) ctx.addIssue({ code: "custom", path: ["note"], message: "Catatan wajib diisi" });
            }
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
    /** BR38: the item `Kirim` was pressed on. A new shipment opens with that item at its shippable quantity. */
    prefillItemSlug?: string,
): ShipmentFormValues {
    const savedMethod = saved?.transport_method ?? "";
    const matchedMethod = matchingTransportOption(savedMethod);
    return {
        transport_method: saved === null ? "Laut (SEA)" : savedMethod,
        transport_choice: matchedMethod?.value ?? (savedMethod ? "OTHER" : "SEA"),
        other_transport_method: matchedMethod ? "" : savedMethod,
        reference: saved?.reference ?? "",
        transit_days: saved?.transit_days == null ? "" : String(saved.transit_days),
        items: items.map((item) => {
            const allocated = saved?.items.find((entry) => entry.po_item_slug === item.slug);
            if (allocated === undefined && saved === null && item.slug === prefillItemSlug && canShipItem(item)) {
                return { po_item_slug: item.slug, quantity: String(item.shippable_qty) };
            }
            return { po_item_slug: item.slug, quantity: allocated === undefined ? "" : String(allocated.quantity) };
        }),
        sj_number: saved?.sj_number ?? "",
        sj_date: dateInputValue(saved?.sj_date ?? null),
        destination_warehouse_slug: saved?.destination?.slug ?? "",
        item_destinations: Object.fromEntries(
            (saved?.items ?? []).flatMap((entry) => (entry.destination ? [[entry.po_item_slug, entry.destination.slug] as const] : [])),
        ),
        documents: [],
        // The note belongs to one save: a saved note is shown on the card, not put back in the form.
        note: "",
    };
}

/** The wire body of a save that was sent, and the chosen files of that send. */
type AttemptBody = WithoutKey<RequestPurchaseTrackingShipmentCreateDTO> | WithoutKey<RequestPurchaseTrackingShipmentUpdateDTO>;
type AttemptFiles = { sj_files?: readonly QCFileSelection[]; packing_list_files?: readonly QCFileSelection[] };

/**
 * The form of a restored pending attempt: the defaults with the fields the attempt sent put on top, and the files it
 * sent in their areas. A restored sheet shows what a resend will send, and a form that unlocks after a rejected resend
 * keeps the user's edits.
 */
export function shipmentFormWithAttempt(defaults: ShipmentFormValues, body: AttemptBody, files: AttemptFiles = {}): ShipmentFormValues {
    const values: ShipmentFormValues = { ...defaults };
    if (body.transport_method !== undefined) {
        const option = matchingTransportOption(body.transport_method);
        values.transport_method = body.transport_method;
        values.transport_choice = option?.value ?? "OTHER";
        values.other_transport_method = option ? "" : body.transport_method;
    }
    if (body.reference !== undefined) values.reference = body.reference ?? "";
    if (body.transit_days !== undefined) values.transit_days = body.transit_days === null ? "" : String(body.transit_days);
    if (body.sj_number !== undefined) values.sj_number = body.sj_number ?? "";
    if (body.sj_date !== undefined) values.sj_date = body.sj_date ?? "";
    if (body.destination_warehouse_slug !== undefined) values.destination_warehouse_slug = body.destination_warehouse_slug;
    if (body.note !== undefined) values.note = body.note;
    const allocations = body.items;
    if (allocations !== undefined) {
        values.items = defaults.items.map((entry) => {
            const sent = allocations.find((allocation) => allocation.po_item_slug === entry.po_item_slug);
            return { po_item_slug: entry.po_item_slug, quantity: sent === undefined ? "" : String(sent.quantity) };
        });
        values.item_destinations = Object.fromEntries(
            allocations.flatMap((allocation) => (allocation.destination_warehouse_slug ? [[allocation.po_item_slug, allocation.destination_warehouse_slug] as const] : [])),
        );
    }
    values.documents = [
        ...(files.sj_files ?? []).map((entry) => ({ selection: entry, kind: "SURAT_JALAN" as const })),
        ...(files.packing_list_files ?? []).map((entry) => ({ selection: entry, kind: "PACKING_LIST" as const })),
    ];
    return values;
}

/** The two multipart parts of a save: Surat Jalan files and Packing List files, each in the order of the area. */
export function splitShipmentDocuments(documents: readonly ArrivalDocument[]): { sj_files: QCFileSelection[]; packing_list_files: QCFileSelection[] } {
    return {
        sj_files: documents.filter((document) => document.kind === "SURAT_JALAN").map((document) => document.selection),
        packing_list_files: documents.filter((document) => document.kind === "PACKING_LIST").map((document) => document.selection),
    };
}

type ItemAllocation = Allocation & { destination_warehouse_slug?: string };

/** An item destination goes on the wire only when it differs from the shipment destination. */
function filledAllocations(values: ShipmentFormValues): ItemAllocation[] {
    return values.items.flatMap((entry) => {
        const quantity = parseQuantity(entry.quantity);
        if (quantity === null) return [];
        const destination = values.item_destinations[entry.po_item_slug] ?? "";
        const override = destination !== "" && destination !== values.destination_warehouse_slug.trim();
        return [{ po_item_slug: entry.po_item_slug, quantity, ...(override ? { destination_warehouse_slug: destination } : {}) }];
    });
}

/**
 * Sends the filled fields only. The ETA never goes on the wire: the server computes it from `transit_days` (BR26).
 * The arrival date (ATA) comes only from `Terima Fisik`.
 */
export function shipmentFormToCreateRequest(values: ShipmentFormValues): WithoutKey<RequestPurchaseTrackingShipmentCreateDTO> {
    const reference = trimmed(values.reference);
    const transitDays = parseTransitDays(values.transit_days);
    const note = trimmed(values.note);
    const sjNumber = trimmed(values.sj_number);
    const destination = trimmed(values.destination_warehouse_slug);
    return {
        transport_method: transportMethodValue(values),
        ...(reference === null ? {} : { reference }),
        ...(transitDays === null ? {} : { transit_days: transitDays }),
        ...(sjNumber === null ? {} : { sj_number: sjNumber }),
        ...(values.sj_date === "" ? {} : { sj_date: values.sj_date }),
        ...(destination === null ? {} : { destination_warehouse_slug: destination }),
        ...(note === null ? {} : { note }),
        items: filledAllocations(values),
    };
}

function transportMethodValue(values: ShipmentFormValues): string {
    if (values.transport_choice === "OTHER") return values.other_transport_method.trim();
    return TRACKING_TRANSPORT_OPTIONS.find((option) => option.value === values.transport_choice)?.label ?? values.transport_method.trim();
}

// The item destination a saved shipment holds: the slug of an override, or "" when the shipment destination applies.
const savedItemDestination = (saved: ResponsePurchaseTrackingShipmentDTO, slug: string): string =>
    saved.items.find((entry) => entry.po_item_slug === slug)?.destination?.slug ?? "";

const allocationsEqual = (next: readonly ItemAllocation[], saved: ResponsePurchaseTrackingShipmentDTO): boolean =>
    next.length === saved.items.length &&
    next.every((entry) => {
        const item = saved.items.find((candidate) => candidate.po_item_slug === entry.po_item_slug);
        return item !== undefined && item.quantity === entry.quantity && (entry.destination_warehouse_slug ?? "") === savedItemDestination(saved, entry.po_item_slug);
    });

/**
 * Sends only the changed fields; a null clears an optional field and a changed item list replaces the whole set.
 * A typed note is a change on its own (it stays editable after the receive, BR6). New files without another change
 * repeat the destination, so the body still names a change for the shared schema (BR3 makes the destination required).
 * Returns null when nothing changed.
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
    const sjDate = orNull(values.sj_date);
    if (sjDate !== orNull(dateInputValue(saved.sj_date ?? null))) changes.sj_date = sjDate;
    // BR26, BR35: only the days change; the server computes the ETA from the stored ship date, which never changes. A
    // saved shipment without days (old data) that the user leaves alone sends nothing.
    const transitDays = parseTransitDays(values.transit_days);
    const savedDays = saved.transit_days ?? null;
    if (shipmentTransitDaysAvailable(saved) && transitDays !== savedDays && (transitDays !== null || savedDays !== null)) changes.transit_days = transitDays;
    const sjNumber = trimmed(values.sj_number);
    if (sjNumber !== (saved.sj_number ?? null)) changes.sj_number = sjNumber;
    const destination = values.destination_warehouse_slug.trim();
    if (destination !== "" && destination !== (saved.destination?.slug ?? "")) changes.destination_warehouse_slug = destination;
    const allocations = filledAllocations(values);
    if (!allocationsEqual(allocations, saved)) changes.items = allocations;
    const note = trimmed(values.note);
    if (note !== null) changes.note = note;
    if (Object.keys(changes).length === 0 && values.documents.length > 0 && destination !== "") changes.destination_warehouse_slug = destination;
    if (Object.keys(changes).length === 0) return null;
    return { expected_revision: saved.revision, ...changes };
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

const SHIPMENT_FIELDS: readonly string[] = [
    "transport_method", "reference", "transit_days", "note", "sj_number", "sj_date", "destination_warehouse_slug", "documents",
];
const PRODUCTION_FIELDS: readonly string[] = [
    "stage", "production_days", "finished", "blocker_note", "reason",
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
    const parts = pathParts(path);
    const [head, position] = parts;
    // A file part belongs to the document area, whatever its index.
    if (head === "sj_files" || head === "packing_list_files") return "documents";
    if (head === "items") {
        if (position === undefined) return "items";
        if (typeof position !== "number") return null;
        const slug = submittedSlugs[position];
        const row = slug === undefined ? -1 : rows.findIndex((entry) => entry.po_item_slug === slug);
        if (row === -1 || slug === undefined) return null;
        return parts[2] === "destination_warehouse_slug" ? `item_destinations.${slug}` : `items.${row}.quantity`;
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
