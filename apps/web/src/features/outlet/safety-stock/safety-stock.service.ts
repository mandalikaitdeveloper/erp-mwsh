import { apiFetch, ApiClientError } from "@/lib/api";
import {
    ResponseOutletSafetyStockSchema,
    ResponseOutletSafetyStockSummarySchema,
    SAFETY_STOCK_DETAIL_SORT_KEYS,
    SAFETY_STOCK_SUMMARY_SORT_KEYS,
    type QueryOutletSafetyStockDTO,
    type ResponseOutletSafetyStockDTO,
    type ResponseOutletSafetyStockSummaryDTO,
} from "@erp/shared/outlet/safety-stock/safety-stock.schema";
import { toSearchStrings } from "./safety-stock-state";

const DETAIL_PATH = "/outlet/sales/safety-stock";
const SUMMARY_PATH = "/outlet/sales/safety-stock/summary";
const invalidResponse = () => new ApiClientError(502, "Respons Safety Stock tidak valid. Coba lagi.");

// The server echoes the validated query. A mismatch means the response does not describe this request.
const echoMatches = (echo: QueryOutletSafetyStockDTO, requested: QueryOutletSafetyStockDTO, summary: boolean): boolean => {
    // A sort key that belongs to the other endpoint is ignored on both sides, matching the server echo.
    const allowed: readonly string[] = summary ? SAFETY_STOCK_SUMMARY_SORT_KEYS : SAFETY_STOCK_DETAIL_SORT_KEYS;
    const normalize = (value: QueryOutletSafetyStockDTO) => toSearchStrings({
        ...value,
        outlet_code: summary ? undefined : value.outlet_code,
        sortBy: value.sortBy && allowed.includes(value.sortBy) ? value.sortBy : undefined,
    });
    return JSON.stringify(normalize(echo)) === JSON.stringify(normalize(requested));
};

export const detail = async (query: QueryOutletSafetyStockDTO): Promise<ResponseOutletSafetyStockDTO> => {
    const value = await apiFetch<unknown>(DETAIL_PATH, { searchParams: toSearchStrings(query), cache: "no-store" });
    const parsed = ResponseOutletSafetyStockSchema.safeParse(value);
    if (!parsed.success || !echoMatches(parsed.data.query, query, false)) throw invalidResponse();
    return parsed.data;
};

// Summary never sends the outlet filter; it covers all outlets for the selected period.
export const summary = async (query: QueryOutletSafetyStockDTO): Promise<ResponseOutletSafetyStockSummaryDTO> => {
    const scope = { ...query, outlet_code: undefined };
    const value = await apiFetch<unknown>(SUMMARY_PATH, { searchParams: toSearchStrings(scope), cache: "no-store" });
    const parsed = ResponseOutletSafetyStockSummarySchema.safeParse(value);
    if (!parsed.success || !echoMatches(parsed.data.query, scope, true)) throw invalidResponse();
    return parsed.data;
};
