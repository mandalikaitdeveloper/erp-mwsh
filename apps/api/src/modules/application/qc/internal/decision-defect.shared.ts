// The baris cacat of a decision with their photos (lot-inspection BR41, BR48). One implementation in `src/lib` (A08), which the
// Purchase module reads for "Tindak Lanjut REJECT" without importing this module (S1). The QC readers keep their import path.
export { decisionDefectSelect, toDecisionDefects } from "../../../../lib/qc-decision-defect.js";
