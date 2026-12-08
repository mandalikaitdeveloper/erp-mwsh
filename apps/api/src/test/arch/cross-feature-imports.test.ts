import { expect, test } from "bun:test";
import { compareWithBaseline, findCrossFeatureImports } from "./cross-feature-imports.js";

const at = (path: string, content: string) => ({ path, content });

test("S1 finds a relative import into another top-level feature", () => {
    const hits = findCrossFeatureImports([
        at("src/modules/application/purchase/po/candidates/candidates.service.ts",
            `import { findApproverSnapshot } from "../../../forecast/internal/sign-off/sign-off.shared.js";`),
    ]);

    expect(hits).toEqual([{
        file: "src/modules/application/purchase/po/candidates/candidates.service.ts",
        target: "src/modules/application/forecast/internal/sign-off/sign-off.shared.js",
    }]);
});

test("S1 checks controllers, workers, and shared files, not only services", () => {
    const hits = findCrossFeatureImports([
        at("src/modules/application/inventory/rm/rm.controller.ts",
            `import { getLatestRate } from "../../master/exchange-rate/exchange-rate.service.js";`),
        at("src/modules/application/item/retention/item-retention.worker.ts",
            `import type { Marker } from "../../production/recipe/import/import-marker.service.js";`),
        at("src/modules/application/forecast/rm/internal/rm-open-po.shared.ts",
            `export { coverage } from "../../../purchase/internal/purchase.coverage.shared.js";`),
    ]);

    expect(hits.map((hit) => hit.target)).toEqual([
        "src/modules/application/master/exchange-rate/exchange-rate.service.js",
        "src/modules/application/production/recipe/import/import-marker.service.js",
        "src/modules/application/purchase/internal/purchase.coverage.shared.js",
    ]);
});

test("S1 allows imports inside one feature, into lib, and from test files", () => {
    const hits = findCrossFeatureImports([
        at("src/modules/application/purchase/po/receipt/receipt.service.ts",
            `import { mapPo } from "../po.service.js";\nimport { takeLock } from "../../../../lib/locks.js";`),
        at("src/modules/application/app.routes.ts", `import purchase from "./purchase/purchase.route.js";`),
        at("src/modules/application/qc/qc.service.test.ts", `import { x } from "../purchase/po/po.service.js";`),
    ]);

    expect(hits).toEqual([]);
});

test("S1 reports a baseline row that matches no import as stale", () => {
    const hit = { file: "src/modules/application/qc/incoming/incoming.service.ts", target: "src/modules/application/purchase/internal/reject-followup.shared.js" };
    const moved = { file: "src/modules/application/inventory/rm/rm.controller.ts", target: "src/modules/application/master/exchange-rate/exchange-rate.service.js" };

    const result = compareWithBaseline([hit], [hit, moved]);

    expect(result).toEqual({ unlisted: [], stale: [moved] });
});

test("S1 reports an import that no baseline row covers", () => {
    const hit = { file: "src/modules/application/outlet/outlet.service.ts", target: "src/modules/application/warehouse/warehouse.service.js" };

    expect(compareWithBaseline([hit], [])).toEqual({ unlisted: [hit], stale: [] });
});
