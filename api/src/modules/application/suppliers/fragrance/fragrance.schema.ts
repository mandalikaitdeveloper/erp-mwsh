// Re-exports supplier schema — review setiap kali supplier.schema.ts berubah.
// Pisah jika fragrance memerlukan field berbeda di masa depan.
export {
    RequestSupplierSchema  as RequestFragranceSchema,
    type RequestSupplierDTO     as RequestFragranceDTO,
    ResponseSupplierSchema as ResponseFragranceSchema,
    type ResponseSupplierDTO    as ResponseFragranceDTO,
    QuerySupplierSchema    as QueryFragranceSchema,
    type QuerySupplierDTO       as QueryFragranceDTO,
    ParamSupplierSchema    as ParamFragranceSchema,
    type ParamSupplierDTO       as ParamFragranceDTO,
    SUPPLIER_SORT_KEYS     as FRAGRANCE_SORT_KEYS,
} from "../supplier.schema.js";
