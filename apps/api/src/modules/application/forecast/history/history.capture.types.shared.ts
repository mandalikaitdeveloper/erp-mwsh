import type {
    ForecastArchivePayloadDTO,
    ForecastArchiveProvenanceDTO,
} from "@erp/shared/forecast/history/history.schema";

/** A capture row before validation/serialization at the publication boundary. */
export type CaptureHistoryRow = {
    entity_key: string;
    captured_slug: string | null;
    captured_code: string | null;
    captured_name: string | null;
    supplier_group: "FFO" | "FP_IMPORT" | "FP_LOCAL" | null;
    hidden: boolean;
    ordinal: number;
    need_quantity: number | null;
    payload: ForecastArchivePayloadDTO;
    provenance: ForecastArchiveProvenanceDTO;
};
