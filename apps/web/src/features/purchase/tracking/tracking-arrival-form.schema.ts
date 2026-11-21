import { z } from "zod";
import {
    RequestPurchaseTrackingArrivalSchema,
    type RequestPurchaseTrackingArrivalDTO,
    type ResponsePurchaseTrackingShipmentDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { dateInputValue } from "./tracking-form.schema";

// Tandai Tiba form (receipt flow BR2, BR13). The wire schema stays the authority for bounds; the form holds strings
// ("" for an empty date or note) and the converter builds the wire body. The key and the revision come from the hook
// and the shipment.

const wire = RequestPurchaseTrackingArrivalSchema.shape;
const ARRIVAL_FIELDS = ["arrived_on", "qc_warehouse_slug", "sj_number", "sj_date", "notes"];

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

/** Form field for an API error path of an arrival, or null when the path has no control. */
export function arrivalFieldForApiPath(path: string | ReadonlyArray<string | number>): string | null {
    const parts = typeof path === "string" ? path.split(".") : path;
    const [head] = parts;
    return parts.length === 1 && typeof head === "string" && ARRIVAL_FIELDS.includes(head) ? head : null;
}
