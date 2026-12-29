import {
    ResponseSupplierChangeSchema,
    type QuerySupplierOptionsDTO,
    type RequestSupplierChangeDTO,
    type RequestSupplierChangePreviewDTO,
    type ResponseSupplierChangeDTO,
    type ResponseSupplierChangePreviewDTO,
    type ResponseSupplierOptionsDTO,
} from "@erp/shared/purchase/po/supplier-change/supplier-change.schema";
import { apiFetch } from "@/lib/api";

// draft-flexibility api.md → Endpoints. The write stays on the PO resource that owns the invariant (D12–D14).
const BASE = "/purchase/po";

/** The active suppliers that cover the named lines; `line_slugs` is one comma list, missing for every line. */
export const supplierOptions = (slug: string, query: QuerySupplierOptionsDTO = {}): Promise<ResponseSupplierOptionsDTO> =>
    apiFetch<ResponseSupplierOptionsDTO>(`${BASE}/${encodeURIComponent(slug)}/supplier-options`, { searchParams: query });

/** Read-only plan of a supplier change. A POST because the body holds up to 100 line slugs; it writes nothing. */
export const previewSupplierChange = (slug: string, body: RequestSupplierChangePreviewDTO): Promise<ResponseSupplierChangePreviewDTO> =>
    apiFetch<ResponseSupplierChangePreviewDTO>(`${BASE}/${encodeURIComponent(slug)}/supplier-change/preview`, { method: "POST", json: body });

// A signed action (S11): the identity guard and the lost-answer error (FS12); an unreadable answer stays uncertain.
export const changeSupplier = (slug: string, body: RequestSupplierChangeDTO, isCurrent?: () => boolean): Promise<ResponseSupplierChangeDTO> =>
    apiFetch<unknown>(`${BASE}/${encodeURIComponent(slug)}/supplier-change`, { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true })
        .then((response) => ResponseSupplierChangeSchema.parse(response));
