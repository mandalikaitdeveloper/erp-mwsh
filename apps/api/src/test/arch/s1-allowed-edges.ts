// S1 (A02) allow list: the six declared provider edges of lane E (ADR 0030, BR21, BR36, S9a), plus the edges of the
// segment files of the recommendation approval backend tracks (N16) and the draft flexibility backend tracks (PU2).
// An edge is a decision, not debt. `from` and `to` are path prefixes relative to `apps/api`; a trailing
// slash means a folder, `.js` at the end means one file. A new edge needs an entry with an id, a reason, and a doc.
// An edge that matches no import is stale and fails the gate.
import type { AllowedEdge } from "./cross-feature-imports.js";
import { S1_EDGES_BE_CORE } from "./s1-edges.be-core.js";
import { S1_EDGES_BE_APPROVE } from "./s1-edges.be-approve.js";
import { S1_EDGES_BE_LEGACY } from "./s1-edges.be-legacy.js";
import { S1_EDGES_PU2_BE_BASIS } from "./s1-edges.pu2-be-basis.js";
import { S1_EDGES_PU2_BE_SUPPLIER } from "./s1-edges.pu2-be-supplier.js";
import { S1_EDGES_PU2_BE_MERGE } from "./s1-edges.pu2-be-merge.js";
import { S1_EDGES_PU2_BE_SPLIT } from "./s1-edges.pu2-be-split.js";
import { S1_EDGES_PU2_BE_READ } from "./s1-edges.pu2-be-read.js";
import { S1_EDGES_PU2_BE_MARK } from "./s1-edges.pu2-be-mark.js";
import { S1_EDGES_PU3_BE_APPROVAL_DOC } from "./s1-edges.pu3-be-approval-doc.js";
import { S1_EDGES_PU3_BE_REVISION } from "./s1-edges.pu3-be-revision.js";
import { S1_EDGES_PU3_BE_RETURN_REVISE } from "./s1-edges.pu3-be-return-revise.js";
import { S1_EDGES_PU3_BE_INTEGRATION } from "./s1-edges.pu3-be-integration.js";
import { S1_EDGES_PU3_BE_BASIS } from "./s1-edges.pu3-be-basis.js";

/**
 * The edges and the covered-import change of one backend track. `coveredImportChange` is the number of covered imports
 * that the track adds minus the number it removes, through a new edge or an old one. A track task that changes the
 * covered imports updates its own segment in the same commit.
 */
export type S1EdgeSegment = { track: "be-core" | "be-approve" | "be-legacy" | `pu2-${"be-basis" | "be-supplier" | "be-merge" | "be-split" | "be-read" | "be-mark"}` | `pu3-${"be-approval-doc" | "be-revision" | "be-return-revise" | "be-integration" | "be-basis"}`; edges: AllowedEdge[]; coveredImportChange: number };

/** The id of an edge: the leading `E<n>` of its reason. */
export const edgeId = (edge: AllowedEdge): string => edge.reason.match(/^E\d+/)?.[0] ?? "";

const A = "src/modules/application";
const SIGN_OFF_DOC = "docs/modules/forecast/wo-signature/README.md";
const TRACKING_DOC = "docs/modules/purchase/tracking/README.md";
const PRODEV_ITEMS_DOC = "docs/modules/prodev/items/README.md";

/**
 * The covered imports of the base edges, measured after recommendation approval T10–T14 (T15). The segments record
 * every later change, so this number stays.
 */
export const S1_BASE_COVERED_IMPORTS = 32;

export const S1_BASE_EDGES: AllowedEdge[] = [
    { from: `${A}/prodev/`, to: `${A}/forecast/internal/sign-off/`, reason: "E1: the Recommendation sign-off gate is one domain shared by forecast, prodev, and purchase.", doc: SIGN_OFF_DOC },
    { from: `${A}/purchase/po/`, to: `${A}/forecast/internal/sign-off/`, reason: "E2: same gate; PO candidates approve and revoke through it.", doc: SIGN_OFF_DOC },
    { from: `${A}/purchase/po/candidates/`, to: `${A}/forecast/rm/internal/rm-work-order.shared.js`, reason: "E3: the approve runs in the candidates transaction on the RM work order rows.", doc: SIGN_OFF_DOC },
    { from: `${A}/purchase/tracking/`, to: `${A}/qc/incoming/internal/`, reason: "E4: tracking creates the arrival incoming, a QC write in the tracking transaction, and reads the count view (countBoxInclude, mapCountBoxes) for the count surplus and shortage.", doc: TRACKING_DOC },
    { from: `${A}/qc/incoming/`, to: `${A}/purchase/internal/reject-followup.shared.js`, reason: "E5: QC decisions create and void reject follow-ups of the PO.", doc: TRACKING_DOC },
    { from: `${A}/prodev/`, to: `${A}/item/item-create.shared.js`, reason: "E6: a Prodev save creates its new FG items through the batched item create core, which owns the item column mapping.", doc: PRODEV_ITEMS_DOC },
];

/** One segment per backend track of the recommendation approval plan (N16) and of the draft flexibility plan (PU2), in track order. */
export const S1_EDGE_SEGMENTS: S1EdgeSegment[] = [
    S1_EDGES_BE_CORE,
    S1_EDGES_BE_APPROVE,
    S1_EDGES_BE_LEGACY,
    S1_EDGES_PU2_BE_BASIS,
    S1_EDGES_PU2_BE_SUPPLIER,
    S1_EDGES_PU2_BE_MERGE,
    S1_EDGES_PU2_BE_SPLIT,
    S1_EDGES_PU2_BE_READ,
    S1_EDGES_PU2_BE_MARK,
    S1_EDGES_PU3_BE_APPROVAL_DOC,
    S1_EDGES_PU3_BE_REVISION,
    S1_EDGES_PU3_BE_RETURN_REVISE,
    S1_EDGES_PU3_BE_INTEGRATION,
    S1_EDGES_PU3_BE_BASIS,
];

/** Every edge: the base, then the edges of each segment. `checkS1` and the stale-edge check use this list. */
export const S1_ALLOWED_EDGES: AllowedEdge[] = [...S1_BASE_EDGES, ...S1_EDGE_SEGMENTS.flatMap((segment) => segment.edges)];
