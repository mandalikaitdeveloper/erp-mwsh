import { apiFetch } from "@/lib/api";
import type {
    QueryPurchasePaymentForecastDTO,
    QueryPurchasePaymentPaymentFieldsDTO,
    QueryPurchasePaymentSummaryDTO,
    QueryPurchasePaymentSupplierDTO,
    QueryPurchasePaymentTermFieldsDTO,
    ResponsePurchasePaymentForecastDTO,
    ResponsePurchasePaymentPaymentListDTO,
    ResponsePurchasePaymentSummaryDTO,
    ResponsePurchasePaymentSupplierListDTO,
    ResponsePurchasePaymentTermListDTO,
} from "@erp/shared/purchase/payment/payment.schema";

const BASE = "/purchase/payment";

/** The six cards over every filtered PO, never over loaded rows (BR23). */
export const summary = (params: QueryPurchasePaymentSummaryDTO): Promise<ResponsePurchasePaymentSummaryDTO> =>
    apiFetch<ResponsePurchasePaymentSummaryDTO>(`${BASE}/summary`, { searchParams: params });

/** Term rows for the tabs `Termin` and `Monitoring Invoice`. */
export const terms = (params: QueryPurchasePaymentTermFieldsDTO): Promise<ResponsePurchasePaymentTermListDTO> =>
    apiFetch<ResponsePurchasePaymentTermListDTO>(`${BASE}/terms`, { searchParams: params });

export const payments = (params: QueryPurchasePaymentPaymentFieldsDTO): Promise<ResponsePurchasePaymentPaymentListDTO> =>
    apiFetch<ResponsePurchasePaymentPaymentListDTO>(`${BASE}/payments`, { searchParams: params });

export const forecast = (params: QueryPurchasePaymentForecastDTO): Promise<ResponsePurchasePaymentForecastDTO> =>
    apiFetch<ResponsePurchasePaymentForecastDTO>(`${BASE}/forecast`, { searchParams: params });

export const suppliers = (params: QueryPurchasePaymentSupplierDTO): Promise<ResponsePurchasePaymentSupplierListDTO> =>
    apiFetch<ResponsePurchasePaymentSupplierListDTO>(`${BASE}/suppliers`, { searchParams: params });
