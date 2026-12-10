// The built-in template of the sampling standard (BR15): IK.QC.01.01 Rev 00, the AQL 4,0 output of the ISO matrix
// (sampling-iso.shared.ts; ISO 2859-1:1999 Tables I and II-A, normal, single sampling, levels S1 to III; BR4). It holds
// no document code and no revision (product identity, README → Approach). It holds no effective date either: the
// service passes today. Pure: no database, no clock, no environment (A09).
// The golden set src/test/golden/sampling-iso-matrix.json holds its 105 cells (AC1).
import type { QCInspectionLevelDTO } from "@erp/shared/enums";
import type { QCSamplingAqlDTO } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { samplingIsoMatrix, type SamplingIsoRange } from "./sampling-iso.shared.js";

export type SamplingTemplate = Readonly<{
    document_code: string;
    revision: string;
    basis: string;
    aql: QCSamplingAqlDTO;
    default_level: QCInspectionLevelDTO;
    full_inspection_limit: number;
    notes: string;
    ranges: readonly SamplingIsoRange[];
}>;

const TEMPLATE_AQL: QCSamplingAqlDTO = 4;

/** Frozen, so no caller can change the template for the next one. */
export const SAMPLING_TEMPLATE: SamplingTemplate = Object.freeze({
    document_code: "",
    revision: "",
    basis: "ISO 2859-1:1999 Tabel I dan II-A (AQL 4,0 %, normal, sampling tunggal)",
    aql: TEMPLATE_AQL,
    // README → Approach: Level II is the general level of ISO 2859-1. With the limit 0 no lot gets the LIMIT cause (BR10).
    default_level: "II",
    full_inspection_limit: 0,
    notes: "",
    ranges: samplingIsoMatrix(TEMPLATE_AQL),
});
