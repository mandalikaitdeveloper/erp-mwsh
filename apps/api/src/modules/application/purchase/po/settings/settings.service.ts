import { env } from "../../../../../config/env.js";
import type { ResponsePurchaseSettingsDTO } from "./settings.schema.js";

/** The deploy-time purchase flags the web app needs (BR9). Read-only: the flag changes by deploy. */
export function getPurchaseSettings(): ResponsePurchaseSettingsDTO {
    return { po_approval_enabled: env.PURCHASE_PO_APPROVAL_ENABLED };
}
