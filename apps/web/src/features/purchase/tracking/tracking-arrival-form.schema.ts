import { z } from "zod";
import {
    RequestPurchaseTrackingArrivalSchema,
    type RequestPurchaseTrackingArrivalDTO,
    type ResponsePurchaseTrackingShipmentDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { QC_ARRIVAL_MAX_FILES } from "@erp/shared/qc/incoming/incoming.schema";
import type { QCFileSelection } from "@/features/qc/qc-file-selection";
import { ARRIVAL_DOCUMENT_KINDS, MAX_FILES_MESSAGE, type ArrivalDocument } from "@/features/qc/incoming/incoming-forms";
import { dateInputValue } from "./tracking-form.schema";

// Tandai Tiba form (receipt flow BR2, BR13; arrival-document BR1, BR2). The wire schema stays the authority for
// bounds; the form holds strings ("" for an empty date or note) and the converter builds the wire body. The key and the
// revision come from the hook and the shipment. The chosen files live in the form as one `documents` list, each with its
// kind; `splitArrivalDocuments` turns them into the two multipart parts, so the files never enter the wire body.

const wire = RequestPurchaseTrackingArrivalSchema.shape;
const ARRIVAL_FIELDS = ["arrived_on", "destination_warehouse_slug", "sj_number", "sj_date", "notes"];
const DOCUMENTS_FIELD = "documents";
export const ARRIVAL_DOCUMENT_REQUIRED_MESSAGE = "Lampirkan minimal 1 file Surat Jalan atau Packing List";

const selection = z.custom<QCFileSelection>(
    (value) => typeof value === "object" && value !== null && "id" in value && typeof value.id === "string" && "file" in value && value.file instanceof File,
    "File tidak valid",
);

/** `""` fails with the wire message of the required field; any other text must pass the wire field. */
const required = (field: z.ZodType, message: string) =>
    z.string().superRefine((value, ctx) => {
        const parsed = field.safeParse(value.trim() === "" ? undefined : value);
        if (parsed.success) return;
        const text = value.trim() === "" ? message : (parsed.error.issues[0]?.message ?? message);
        ctx.addIssue({ code: "custom", message: text });
    });

/** `""` is allowed (BR2); any other text must pass the wire field. */
const optionalWireField = (field: z.ZodType) =>
    z.string().superRefine((value, ctx) => {
        if (value.trim() === "") return;
        const parsed = field.safeParse(value);
        if (!parsed.success) ctx.addIssue({ code: "custom", message: parsed.error.issues[0]?.message ?? "Nilai tidak valid" });
    });

const documentSchema = z.object({
    selection,
    kind: z.enum(ARRIVAL_DOCUMENT_KINDS),
});

export const arrivalFormSchema = z
    .strictObject({
        arrived_on: required(wire.arrived_on, "Tanggal tiba wajib diisi"),
        destination_warehouse_slug: required(wire.destination_warehouse_slug, "Gudang tujuan wajib dipilih"),
        sj_number: optionalWireField(wire.sj_number),
        sj_date: optionalWireField(wire.sj_date),
        notes: z.string().superRefine((value, ctx) => {
            const parsed = wire.notes.safeParse(value.trim() === "" ? undefined : value.trim());
            if (!parsed.success) ctx.addIssue({ code: "custom", message: parsed.error.issues[0]?.message ?? "Catatan tidak valid" });
        }),
        // BR13: the FG warehouse of a Kertas Tester row, keyed by PO item slug. "" keeps the Gudang tujuan.
        item_destinations: z.record(z.string(), z.string()),
        documents: z
            .array(documentSchema)
            .min(1, ARRIVAL_DOCUMENT_REQUIRED_MESSAGE)
            .max(QC_ARRIVAL_MAX_FILES, MAX_FILES_MESSAGE),
    });
export type ArrivalFormValues = z.input<typeof arrivalFormSchema>;

/** The arrival date is today; the SJ number comes from the reference and the SJ date from the ship date. Both stay empty when the shipment has none (BR2). */
export function arrivalFormDefaults(shipment: ResponsePurchaseTrackingShipmentDTO, today: string): ArrivalFormValues {
    return {
        arrived_on: today,
        destination_warehouse_slug: "",
        sj_number: shipment.reference ?? "",
        sj_date: dateInputValue(shipment.shipped_on),
        notes: "",
        item_destinations: {},
        documents: [],
    };
}

/** BR13: the rows whose destination differs from the Gudang tujuan. An empty or unchanged row adds no entry. */
export function arrivalItemDestinations(values: ArrivalFormValues): Array<{ po_item_slug: string; destination_warehouse_slug: string }> {
    return Object.entries(values.item_destinations)
        .filter(([, slug]) => slug !== "" && slug !== values.destination_warehouse_slug)
        .map(([po_item_slug, destination_warehouse_slug]) => ({ po_item_slug, destination_warehouse_slug }));
}

export function arrivalFormToRequest(values: ArrivalFormValues, expectedRevision: number): Omit<RequestPurchaseTrackingArrivalDTO, "idempotency_key"> {
    const notes = values.notes.trim();
    const sjNumber = values.sj_number.trim();
    const items = arrivalItemDestinations(values);
    return {
        expected_revision: expectedRevision,
        arrived_on: values.arrived_on,
        destination_warehouse_slug: values.destination_warehouse_slug,
        ...(items.length === 0 ? {} : { items }),
        ...(sjNumber === "" ? {} : { sj_number: sjNumber }),
        ...(values.sj_date === "" ? {} : { sj_date: values.sj_date }),
        ...(notes === "" ? {} : { notes }),
    };
}

/** The form a pending arrival was sent with (a restored sheet): the same values and the same chosen files, in their areas. */
export function arrivalFormFromAttempt(
    body: Omit<RequestPurchaseTrackingArrivalDTO, "idempotency_key">,
    sj_files: readonly QCFileSelection[],
    packing_list_files: readonly QCFileSelection[],
): ArrivalFormValues {
    return {
        arrived_on: body.arrived_on,
        destination_warehouse_slug: body.destination_warehouse_slug,
        sj_number: body.sj_number ?? "",
        sj_date: body.sj_date ?? "",
        notes: body.notes ?? "",
        item_destinations: Object.fromEntries((body.items ?? []).map((row) => [row.po_item_slug, row.destination_warehouse_slug])),
        documents: [
            ...sj_files.map((selection) => ({ selection, kind: "SURAT_JALAN" as const })),
            ...packing_list_files.map((selection) => ({ selection, kind: "PACKING_LIST" as const })),
        ],
    };
}

/** The two multipart parts of the arrival: Surat Jalan files and Packing List files, each in the order of the area. */
export function splitArrivalDocuments(documents: readonly ArrivalDocument[]): { sj_files: QCFileSelection[]; packing_list_files: QCFileSelection[] } {
    return {
        sj_files: documents.filter((document) => document.kind === "SURAT_JALAN").map((document) => document.selection),
        packing_list_files: documents.filter((document) => document.kind === "PACKING_LIST").map((document) => document.selection),
    };
}

/**
 * Form field for an API error path of an arrival, or null when the path has no control. A file part (`sj_files.1`)
 * belongs to the document of that kind and index; a file part without an index belongs to the document area.
 * An item destination (`items.1.destination_warehouse_slug`) belongs to the row of the item at that index of `itemSlugs`,
 * the items the request sent in their order.
 */
export function arrivalFieldForApiPath(path: string | ReadonlyArray<string | number>, documents: readonly ArrivalDocument[], itemSlugs: readonly string[] = []): string | null {
    const parts = typeof path === "string" ? path.split(".") : path.map(String);
    const [head, index] = parts;
    if (head === DOCUMENTS_FIELD) return DOCUMENTS_FIELD;
    if (head === "items" && parts[2] === "destination_warehouse_slug") {
        const slug = itemSlugs[Number(index)];
        return slug === undefined ? null : `item_destinations.${slug}`;
    }
    if (head === "sj_files" || head === "packing_list_files") {
        const kind = head === "sj_files" ? "SURAT_JALAN" : "PACKING_LIST";
        const positions = documents.flatMap((document, position) => (document.kind === kind ? [position] : []));
        const position = index === undefined ? undefined : positions[Number(index)];
        return position === undefined ? DOCUMENTS_FIELD : `${DOCUMENTS_FIELD}.${position}`;
    }
    return parts.length === 1 && head !== undefined && ARRIVAL_FIELDS.includes(head) ? head : null;
}
