// S1 (A02) allow list: the six declared provider edges of lane E (ADR 0030, BR21, BR36, S9a).
// An edge is a decision, not debt. `from` and `to` are path prefixes relative to `apps/api`; a trailing
// slash means a folder, `.js` at the end means one file. A seventh edge needs an entry with a reason and a doc.
// An edge that matches no import is stale and fails the gate.
import type { AllowedEdge } from "./cross-feature-imports.js";

const A = "src/modules/application";
const SIGN_OFF_DOC = "docs/modules/forecast/wo-signature/README.md";
const TRACKING_DOC = "docs/modules/purchase/tracking/README.md";
const PRODEV_ITEMS_DOC = "docs/modules/prodev/items/README.md";

export const S1_ALLOWED_EDGES: AllowedEdge[] = [
    { from: `${A}/prodev/`, to: `${A}/forecast/internal/sign-off/`, reason: "E1: the Recommendation sign-off gate is one domain shared by forecast, prodev, and purchase.", doc: SIGN_OFF_DOC },
    { from: `${A}/purchase/po/`, to: `${A}/forecast/internal/sign-off/`, reason: "E2: same gate; PO candidates approve and revoke through it.", doc: SIGN_OFF_DOC },
    { from: `${A}/purchase/po/candidates/`, to: `${A}/forecast/rm/internal/rm-work-order.shared.js`, reason: "E3: the approve runs in the candidates transaction on the RM work order rows.", doc: SIGN_OFF_DOC },
    { from: `${A}/purchase/tracking/`, to: `${A}/qc/incoming/internal/`, reason: "E4: tracking creates the arrival incoming, a QC write in the tracking transaction, and reads the count view (countBoxInclude, mapCountBoxes) for the count surplus and shortage.", doc: TRACKING_DOC },
    { from: `${A}/qc/incoming/`, to: `${A}/purchase/internal/reject-followup.shared.js`, reason: "E5: QC decisions create and void reject follow-ups of the PO.", doc: TRACKING_DOC },
    { from: `${A}/prodev/`, to: `${A}/item/item-create.shared.js`, reason: "E6: a Prodev save creates its new FG items through the batched item create core, which owns the item column mapping.", doc: PRODEV_ITEMS_DOC },
];
