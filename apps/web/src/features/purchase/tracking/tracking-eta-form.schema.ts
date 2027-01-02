import { z } from "zod";
import {
    RequestPurchaseTrackingPoEtaDaysSchema,
    type RequestPurchaseTrackingPoEtaDaysDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";

export const ETA_REASON_REQUIRED_MESSAGE = "Isi alasan perubahan ETA.";
export const ETA_DAYS_REQUIRED_MESSAGE = "Isi lead time dalam hari.";
export const ETA_DAYS_INVALID_MESSAGE = "Lead time harus bilangan bulat 0–365 hari.";
export const ETA_UNCHANGED_MESSAGE = "ETA sama dengan ETA PO saat ini";

const DAY_MS = 86_400_000;

// The number input keeps its text, so an empty field and "12.5" stay as the user typed them.
export type EtaFormValues = { lead_time_days: string; reason: string };

// The form keeps the field names of the wire body (FF03). The wire rules stay the authority: the form reuses their field
// schemas. The key and the version come from the hook and the detail, not from the user. The reason is a plain string
// in the form; the rule "required unless this is the first ETA" (BR8, BR19) needs the PO, so the form checks it.
const WIRE = RequestPurchaseTrackingPoEtaDaysSchema.shape;
const BaseSchema = RequestPurchaseTrackingPoEtaDaysSchema.omit({ idempotency_key: true, expected_version: true, reason: true });

/** The whole number of days of the field text; null when the wire rules refuse it. */
function parseDays(text: string): number | null {
    if (text.trim() === "") return null;
    const parsed = WIRE.lead_time_days.safeParse(Number(text));
    return parsed.success ? parsed.data : null;
}

export type EtaFormOptions = {
    /** BR8: a reason is required when the PO already has a PO ETA. */
    requireReason: boolean;
    /** `po_eta_lead_days` of the PO now; null without a PO ETA. */
    currentDays: number | null;
};

export const etaFormSchema = ({ requireReason, currentDays }: EtaFormOptions) =>
    BaseSchema.extend({
        lead_time_days: z.string().superRefine((text, ctx) => {
            if (text.trim() === "") ctx.addIssue({ code: "custom", message: ETA_DAYS_REQUIRED_MESSAGE });
            else if (parseDays(text) === null) ctx.addIssue({ code: "custom", message: ETA_DAYS_INVALID_MESSAGE });
        }),
        reason: z.string(),
    }).superRefine((value, ctx) => {
        const trimmed = value.reason.trim();
        if (trimmed === "") {
            if (requireReason) ctx.addIssue({ code: "custom", path: ["reason"], message: ETA_REASON_REQUIRED_MESSAGE });
        } else {
            const parsed = WIRE.reason.safeParse(value.reason);
            if (!parsed.success) for (const issue of parsed.error.issues) ctx.addIssue({ code: "custom", path: ["reason"], message: issue.message });
        }
        if (currentDays !== null && parseDays(value.lead_time_days) === currentDays) ctx.addIssue({ code: "custom", path: ["lead_time_days"], message: ETA_UNCHANGED_MESSAGE });
    });

/** The field opens with the current days of the PO ETA, or empty (BR9). */
export const etaFormDefaults = (days: number | null | undefined): EtaFormValues => ({ lead_time_days: days == null ? "" : String(days), reason: "" });

/** `ETA PO baru`, shown only: the PO date plus the entered days. The server computes the stored date (BR7). */
export function etaPreviewDate(poDate: Date, text: string): Date | null {
    const days = parseDays(text);
    return days === null ? null : new Date(poDate.getTime() + days * DAY_MS);
}

/** Version 0 marks a PO without an ETA row. The idempotency key is added by the mutation hook. */
export function etaFormToRequest(values: EtaFormValues, savedVersion: number): Omit<RequestPurchaseTrackingPoEtaDaysDTO, "idempotency_key"> {
    const reason = values.reason.trim();
    return { lead_time_days: Number(values.lead_time_days), expected_version: savedVersion, ...(reason === "" ? {} : { reason }) };
}

/** The form field of a 422 detail path; null when the path has no control. */
export function etaFieldForApiPath(path: string | Array<string | number>): "lead_time_days" | "reason" | null {
    const head = Array.isArray(path) ? path[0] : path.split(".")[0];
    return head === "lead_time_days" || head === "reason" ? head : null;
}
