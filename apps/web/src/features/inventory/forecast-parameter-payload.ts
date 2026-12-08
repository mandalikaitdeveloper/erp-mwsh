import type { RequestRMDTO } from "@erp/shared/inventory/rm/rm.schema";

// The old FG master has no forecast parameter (S8 BR13). Only the RM forms keep this helper.
export function withRMForecastAccess<T extends Partial<RequestRMDTO>>(body: T, canWrite: boolean) {
    if (canWrite) return body;
    const { z_value: _zValue, ...master } = body;
    return master;
}
