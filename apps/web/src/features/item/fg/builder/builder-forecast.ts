import { z } from "zod";
import {
  RequestItemForecastSchema,
  type RequestItemForecastDTO,
  type RequestUpdateFgItemDTO,
  type ResponseItemDTO,
} from "@erp/shared/item/item.schema";
import { RequestForecastGroupAssignmentSchema } from "@erp/shared/forecast/settings/group.schema";
import { ApiClientError, apiErrorCode } from "@/lib/api";

/** Shown on the group field when the save answers 409 for the group (ui.md → FG item Builder, Field error). */
export const GROUP_CONFLICT_MESSAGE = "Grup forecast berubah. Muat ulang lalu coba lagi.";

// A text input holds the number; the converter sends the number (FF04). The shared schema gives the limits and the messages.
function numberText(label: string, wire: z.ZodType<unknown>) {
  return z.string().trim().superRefine((text, ctx) => {
    if (text === "") {
      ctx.addIssue({ code: "custom", message: `${label} wajib diisi` });
      return;
    }
    const parsed = wire.safeParse(Number(text.replace(",", ".")));
    if (!parsed.success) ctx.addIssue({ code: "custom", message: parsed.error.issues[0]?.message ?? `${label} tidak valid` });
  });
}

// The version is 0 while the stored version of an edit is not loaded: the group stays locked then, so the 0 never leaves the form.
const groupForm = RequestForecastGroupAssignmentSchema.extend({ version: z.number().int().min(0) });

/** The form value of the step "Forecast". The field names equal the create body (FF03). */
export const ForecastFormSchema = z.object({
  group: groupForm.nullable(),
  z_value: numberText("Z value", RequestItemForecastSchema.shape.z_value),
  lead_time: numberText("Lead time", RequestItemForecastSchema.shape.lead_time),
  safety_percentage: numberText("Persentase safety", RequestItemForecastSchema.shape.safety_percentage),
});
export type ForecastFormValues = z.input<typeof ForecastFormSchema>;

/** The group of the loaded item, with its version, as the edit compares it with the form. */
export type ForecastBaseline = { id: string; version: number; role: NonNullable<ForecastFormValues["group"]>["role"] } | null;

const asText = (value: number): string => String(value).replace(".", ",");
const asNumber = (text: string): number => Number(text.trim().replace(",", "."));

/** The defaults of a new item are the old FG defaults: z value 1,65, lead time 30, safety 0, no group (AC19b). */
export function toForecastFormValues(item: ResponseItemDTO | null, groupVersion?: number): ForecastFormValues {
  const stored = item?.forecast;
  if (!stored) return { group: null, z_value: "1,65", lead_time: "30", safety_percentage: "0" };
  return {
    group: stored.group ? { id: stored.group.id, version: groupVersion ?? 0, role: stored.group.role } : null,
    z_value: asText(stored.z_value),
    lead_time: asText(stored.lead_time),
    safety_percentage: asText(stored.safety_percentage),
  };
}

/** The `forecast` block of the create body (BR12). */
export function toForecastCreateBody(values: ForecastFormValues): RequestItemForecastDTO {
  return {
    group: values.group ? { id: values.group.id, version: values.group.version, role: values.group.role } : null,
    z_value: asNumber(values.z_value),
    lead_time: asNumber(values.lead_time),
    safety_percentage: asNumber(values.safety_percentage),
  };
}

export type ForecastUpdateBody = Pick<RequestUpdateFgItemDTO, "forecast_change" | "z_value" | "lead_time" | "safety_percentage">;

/**
 * The forecast fields of the edit body. `baseline` is the group the editor loaded; undefined means its version is not
 * loaded, so no group change is possible. The group change is sent only when the group or the role changed (api.md).
 */
export function toForecastUpdateBody(values: ForecastFormValues, baseline: ForecastBaseline | undefined): ForecastUpdateBody {
  const body: ForecastUpdateBody = {
    z_value: asNumber(values.z_value),
    lead_time: asNumber(values.lead_time),
    safety_percentage: asNumber(values.safety_percentage),
  };
  if (baseline === undefined) return body;
  const next = values.group;
  if (next?.id === baseline?.id && next?.role === baseline?.role) return body;
  return {
    ...body,
    forecast_change: {
      current: baseline ? { id: baseline.id, version: baseline.version } : null,
      // The same group on both sides carries one version, or the server refuses the change.
      next: next ? { id: next.id, version: baseline && next.id === baseline.id ? baseline.version : next.version, role: next.role } : null,
    },
  };
}

/** A server detail path of the create or the edit → the form field of the step "Forecast" (FF03). Other paths stay. */
export function forecastFieldPath(path: string): string {
  if (path.startsWith("forecast.")) return path;
  if (path === "z_value" || path === "lead_time" || path === "safety_percentage") return `forecast.${path}`;
  if (path.startsWith("forecast_change")) {
    const field = path.split(".").at(-1);
    return field === "id" || field === "role" ? `forecast.group.${field}` : "forecast.group.version";
  }
  return path;
}

/** A 409 that names the group: not the stale item version and not a taken SKU (ui.md → Field error). */
export function isForecastGroupConflict(error: unknown): boolean {
  if (!(error instanceof ApiClientError) || error.status !== 409) return false;
  const code = apiErrorCode(error);
  return code !== "STALE_VERSION" && code !== "SKU_TAKEN";
}
