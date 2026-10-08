import type { RequestFGDTO } from "@erp/shared/inventory/fg/fg.schema";
import type { RequestRMDTO } from "@erp/shared/inventory/rm/rm.schema";

export function withFGForecastAccess<T extends Partial<RequestFGDTO>>(body: T, canWrite: boolean) {
    if (canWrite) return body;
    const { z_value: _zValue, lead_time: _leadTime, distribution_percentage: _distribution, safety_percentage: _safety, ...master } = body;
    return master;
}

export function withRMForecastAccess<T extends Partial<RequestRMDTO>>(body: T, canWrite: boolean) {
    if (canWrite) return body;
    const { z_value: _zValue, ...master } = body;
    return master;
}
