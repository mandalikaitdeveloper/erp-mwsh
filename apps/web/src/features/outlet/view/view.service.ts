import { apiFetch, ApiClientError } from "@/lib/api";
import { ResponseOutletViewSchema, type QueryOutletViewDTO, type ResponseOutletViewDTO } from "@erp/shared/outlet/view/view.schema";
import type { OutletUploadKindDTO } from "@erp/shared/outlet/upload/upload.schema";

export const grid = async (kind: OutletUploadKindDTO, query: QueryOutletViewDTO): Promise<ResponseOutletViewDTO> => {
    const value = await apiFetch<unknown>(`/outlet/${kind === "SALES" ? "sales" : "bardat"}/grid`, { searchParams: query, cache: "no-store" });
    const parsed = ResponseOutletViewSchema.safeParse(value);
    if (!parsed.success || parsed.data.kind !== kind) throw new ApiClientError(502, "Respons data outlet tidak valid. Coba lagi.");
    const result = parsed.data.query;
    if (result.month !== query.month || result.year !== query.year || result.page !== query.page || result.take !== query.take || result.date !== query.date || result.search !== query.search || result.outlet_code !== query.outlet_code || result.product_code !== query.product_code) {
        throw new ApiClientError(502, "Respons tidak sesuai filter data outlet. Coba lagi.");
    }
    return parsed.data;
};
