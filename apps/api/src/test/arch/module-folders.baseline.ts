// N1 folders baselines (A01, BR14), 2026-12-09. Paths are relative to `src/modules/application`.
// `shared/` is refused: each entry goes away when its task moves the files to the owner (stale entries fail).
// `internal/` is refused when new: an existing folder stays, and each entry names the doc that records it.
// A new entry is a design change; it needs a recorded decision in the owner module docs.
import type { InternalBaselineEntry, SharedBaselineEntry } from "./module-folders.js";

export const SHARED_BASELINE: SharedBaselineEntry[] = [
    { folder: "warehouse/item-stock/shared", removedBy: "T13" },
    { folder: "item/shared", removedBy: "T14" },
    { folder: "inventory/shared", removedBy: "T15" },
];

// The four lane E folders link their owner module doc (ADR 0030 edges E1–E5, BR36). The other six link the doc that
// names the folder today; no doc records a decision for them, they are existing structure.
const SIGN_OFF_DOC = "docs/modules/forecast/wo-signature/README.md";
const TRACKING_DOC = "docs/modules/purchase/tracking/README.md";

export const INTERNAL_BASELINE: InternalBaselineEntry[] = [
    { folder: "forecast/internal", doc: SIGN_OFF_DOC },
    { folder: "forecast/rm/internal", doc: SIGN_OFF_DOC },
    { folder: "purchase/internal", doc: TRACKING_DOC },
    { folder: "qc/incoming/internal", doc: TRACKING_DOC },
    { folder: "qc/internal", doc: "docs/modules/qc/sampling-standard/README.md" },
    { folder: "qc/handover/internal", doc: "docs/modules/qc/handover-to-fg/README.md" },
    { folder: "prodev/internal", doc: "docs/modules/prodev/README.md" },
    { folder: "warehouse/transfer/internal", doc: "docs/modules/warehouse/item-stock/README.md" },
    { folder: "inventory/issuance/internal", doc: "docs/modules/item/issuance-mode/flow.md" },
    { folder: "item/issuance/internal", doc: "docs/modules/item/issuance-mode/flow.md" },
];
