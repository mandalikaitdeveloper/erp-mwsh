// Known S1 (A02) hits of lane L (ADR 0030): imports from one top-level feature into another, found when S1 started to resolve
// relative specifiers and to read every non-test file (2026-12-08, docs/plans/2026-12-08-sop-gate-gaps.md).
// T16, T17, and T18 delete these rows when they lift the helpers. The declared provider edges of lane E live in
// s1-allowed-edges.ts. A row goes away when its import moves; a stale row fails the gate, so this list only shrinks.
export interface S1BaselineEntry {
    /** Importing file, relative to `apps/api`. */
    file: string;
    /** Resolved import target, relative to `apps/api`. */
    target: string;
    reason: string;
}

export const S1_BASELINE: S1BaselineEntry[] = [
    { file: "src/modules/application/forecast/rm/internal/rm-open-po.shared.ts", target: "src/modules/application/purchase/internal/purchase.coverage.shared.js", reason: "Supplier coverage helpers of purchase reused by qc and forecast (ADR 0030 lane L, group G4); T16 lifts them to src/lib/purchase-coverage/." },
    { file: "src/modules/application/inventory/fg/builder/builder.service.ts", target: "src/modules/application/suppliers/sheet/sheet.queue.js", reason: "FG builder enqueues the supplier sheet sync (ADR 0030 lane L, group G6); T18 moves the queue helper to src/queues/." },
    { file: "src/modules/application/inventory/rm/rm.controller.ts", target: "src/modules/application/master/exchange-rate/exchange-rate.service.js", reason: "RM controller reads the master exchange rate service (ADR 0030 lane L, group G5); T17 lifts it to src/lib/exchange-rate.ts." },
    { file: "src/modules/application/item/retention/item-retention.worker.ts", target: "src/modules/application/production/recipe/import/import-marker.service.js", reason: "Item retention reads the recipe import marker (ADR 0030 lane L, group G7); T18 lifts it to src/lib/recipe-import-marker.ts." },
    { file: "src/modules/application/qc/incoming/incoming.service.ts", target: "src/modules/application/purchase/internal/purchase.coverage.shared.js", reason: "Supplier coverage helpers of purchase reused by qc and forecast (ADR 0030 lane L, group G4); T16 lifts them to src/lib/purchase-coverage/." },
    { file: "src/modules/application/qc/incoming/incoming.service.ts", target: "src/modules/application/purchase/internal/purchase.coverage.utils.js", reason: "Supplier coverage helpers of purchase reused by qc and forecast (ADR 0030 lane L, group G4); T16 lifts them to src/lib/purchase-coverage/." },
    { file: "src/modules/application/qc/incoming/internal/incoming-arrival.shared.ts", target: "src/modules/application/purchase/internal/purchase.coverage.shared.js", reason: "Supplier coverage helpers of purchase reused by qc and forecast (ADR 0030 lane L, group G4); T16 lifts them to src/lib/purchase-coverage/." },
];
