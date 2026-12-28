import { z } from "zod";
import {
    RequestPurchaseTrackingPoEtaSchema,
    type RequestPurchaseTrackingPoEtaDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";

export const ETA_REASON_REQUIRED_MESSAGE = "Isi alasan perubahan ETA.";
export const ETA_DATE_REQUIRED_MESSAGE = "ETA baru wajib diisi";
export const ETA_UNCHANGED_MESSAGE = "ETA baru sama dengan ETA saat ini.";

export type EtaFormValues = { eta_date: string; reason: string };

// The form keeps the field names of the wire body (FF03). The wire rules stay the authority: the form reuses their field
// schemas. The key and the version come from the hook and the detail, not from the user. The reason is a plain string
// in the form; the rule "required unless this is the first ETA" (BR8, BR19) needs the PO, so the form checks it.
const WIRE = RequestPurchaseTrackingPoEtaSchema.shape;
const BaseSchema = RequestPurchaseTrackingPoEtaSchema.omit({ idempotency_key: true, expected_version: true, reason: true });

export type EtaFormOptions = {
    /** BR8: a reason is required when the PO already has a PO ETA. */
    requireReason: boolean;
    /** `YYYY-MM-DD` of the PO ETA now; null before the first ETA. */
    currentEta: string | null;
};

export const etaFormSchema = ({ requireReason, currentEta }: EtaFormOptions) =>
    // An empty date gets the required message; a filled date keeps the wire format rule.
    BaseSchema.extend({ eta_date: z.string().min(1, ETA_DATE_REQUIRED_MESSAGE).pipe(WIRE.eta_date), reason: z.string() }).superRefine((value, ctx) => {
        const trimmed = value.reason.trim();
        if (trimmed === "") {
            if (requireReason) ctx.addIssue({ code: "custom", path: ["reason"], message: ETA_REASON_REQUIRED_MESSAGE });
        } else {
            const parsed = WIRE.reason.safeParse(value.reason);
            if (!parsed.success) for (const issue of parsed.error.issues) ctx.addIssue({ code: "custom", path: ["reason"], message: issue.message });
        }
        if (currentEta !== null && value.eta_date === currentEta) ctx.addIssue({ code: "custom", path: ["eta_date"], message: ETA_UNCHANGED_MESSAGE });
    });

export const etaFormDefaults = (): EtaFormValues => ({ eta_date: "", reason: "" });

/** Version 0 marks a PO without an ETA row. The idempotency key is added by the mutation hook. */
export function etaFormToRequest(values: EtaFormValues, savedVersion: number): Omit<RequestPurchaseTrackingPoEtaDTO, "idempotency_key"> {
    const reason = values.reason.trim();
    return { eta_date: values.eta_date, expected_version: savedVersion, ...(reason === "" ? {} : { reason }) };
}

/** The form field of a 422 detail path; null when the path has no control. */
export function etaFieldForApiPath(path: string | Array<string | number>): "eta_date" | "reason" | null {
    const head = Array.isArray(path) ? path[0] : path.split(".")[0];
    return head === "eta_date" || head === "reason" ? head : null;
}
