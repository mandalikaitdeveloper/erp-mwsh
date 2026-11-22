import { z } from "zod";
import {
    RequestPurchaseTrackingArrivalSchema,
    type RequestPurchaseTrackingArrivalDTO,
    type ResponsePurchaseTrackingShipmentDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";
import type { QCFileSelection } from "@/features/qc/qc-file-selection";
import { SJ_FILE_REQUIRED_MESSAGE } from "@/features/qc/incoming/incoming-forms";
import { dateInputValue } from "./tracking-form.schema";

// Tandai Tiba form (receipt flow BR2, BR13; arrival-sj-document BR1, BR9). The wire schema stays the authority for
// bounds; the form holds strings ("" for an empty date or note) and the converter builds the wire body. The key and the
// revision come from the hook and the shipment. The chosen files live in the form and travel as multipart parts, not in
// the wire body; count, size, and type are checked when a file is chosen (`validateArrivalFile`), the server checks again.

const wire = RequestPurchaseTrackingArrivalSchema.shape;
const ARRIVAL_FIELDS = ["arrived_on", "qc_warehouse_slug", "sj_number", "sj_date", "notes"];
const FILE_FIELDS = ["sj_files", "packing_list_files"];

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

export const arrivalFormSchema = z
    .strictObject({
        arrived_on: required(wire.arrived_on, "Tanggal tiba wajib diisi"),
        qc_warehouse_slug: required(wire.qc_warehouse_slug, "Gudang QC wajib dipilih"),
        sj_number: required(wire.sj_number, "Nomor SJ wajib diisi"),
        sj_date: required(wire.sj_date, "Tanggal SJ wajib diisi"),
        notes: z.string().superRefine((value, ctx) => {
            const parsed = wire.notes.safeParse(value.trim() === "" ? undefined : value.trim());
            if (!parsed.success) ctx.addIssue({ code: "custom", message: parsed.error.issues[0]?.message ?? "Catatan tidak valid" });
        }),
        sj_files: z.array(selection).min(1, SJ_FILE_REQUIRED_MESSAGE),
        packing_list_files: z.array(selection),
    });
export type ArrivalFormValues = z.input<typeof arrivalFormSchema>;

/** The arrival date is today; the SJ number comes from the reference and the SJ date from the ship date, else the arrival date. */
export function arrivalFormDefaults(shipment: ResponsePurchaseTrackingShipmentDTO, today: string): ArrivalFormValues {
    return {
        arrived_on: today,
        qc_warehouse_slug: "",
        sj_number: shipment.reference ?? "",
        sj_date: dateInputValue(shipment.shipped_on) || today,
        notes: "",
        sj_files: [],
        packing_list_files: [],
    };
}

export function arrivalFormToRequest(values: ArrivalFormValues, expectedRevision: number): Omit<RequestPurchaseTrackingArrivalDTO, "idempotency_key"> {
    const notes = values.notes.trim();
    return {
        expected_revision: expectedRevision,
        arrived_on: values.arrived_on,
        qc_warehouse_slug: values.qc_warehouse_slug,
        sj_number: values.sj_number.trim(),
        sj_date: values.sj_date,
        ...(notes === "" ? {} : { notes }),
    };
}

/**
 * Form field for an API error path of an arrival, or null when the path has no control. A path inside a file part
 * (`sj_files.0`) belongs to the area of that part.
 */
export function arrivalFieldForApiPath(path: string | ReadonlyArray<string | number>): string | null {
    const parts = typeof path === "string" ? path.split(".") : path;
    const [head] = parts;
    if (typeof head !== "string") return null;
    if (FILE_FIELDS.includes(head)) return head;
    return parts.length === 1 && ARRIVAL_FIELDS.includes(head) ? head : null;
}
