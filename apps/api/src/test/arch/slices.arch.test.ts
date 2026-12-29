import { existsSync } from "node:fs";
import { test, expect } from "bun:test";
import { checkS1, findCrossFeatureImports, applyAllowedEdges, S1_SOURCE_GLOB, type SourceFile } from "./cross-feature-imports.js";
import { S1_ALLOWED_EDGES, S1_BASE_COVERED_IMPORTS, S1_BASE_EDGES, S1_EDGE_SEGMENTS, edgeId } from "./s1-allowed-edges.js";
import { S1_BASELINE } from "./s1-baseline.js";

// S1 (A02): a file of one top-level feature must not import a file of another top-level feature.
// A top-level feature = first path segment under modules/application/. Cross-feature sharing belongs
// in src/lib/**, src/queues/**, or @erp/shared. The pairs on s1-allowed-edges.ts are the declared provider edges
// of ADR 0030 (lane E); a stale edge fails. Known lane L hits live in s1-baseline.ts; a stale row fails, so it only shrinks.
const scanFiles = async (): Promise<SourceFile[]> => {
    const files: SourceFile[] = [];
    for await (const path of new Bun.Glob(S1_SOURCE_GLOB).scan(".")) {
        files.push({ path, content: await Bun.file(path).text() });
    }
    return files;
};

test("S1: modules do not import across top-level features", async () => {
    expect(checkS1(await scanFiles(), S1_BASELINE, S1_ALLOWED_EDGES).violations).toEqual([]);
});

// The edge list has a base (E1–E6 of ADR 0030, with the covered-import count measured after recommendation approval
// T10–T14) and one segment per backend track (recommendation approval N16). A track that adds an edge, or adds or removes
// a covered import through any edge, changes only its own segment file in the same commit.
test("S1 base list holds the six edges of ADR 0030", () => {
    expect(S1_BASE_EDGES.map(edgeId)).toEqual(["E1", "E2", "E3", "E4", "E5", "E6"]);
});

// B3-R1-F5: the ids alone do not show a widened edge (E2 from `purchase/po/` to `purchase/` keeps the same covered count),
// so the test fixes the `from` and `to` pair of each base edge.
test("S1 base list keeps the from and to pair of each edge E1 to E6", () => {
    const A = "src/modules/application";
    expect(S1_BASE_EDGES.map((edge) => [edgeId(edge), edge.from, edge.to])).toEqual([
        ["E1", `${A}/prodev/`, `${A}/forecast/internal/sign-off/`],
        ["E2", `${A}/purchase/po/`, `${A}/forecast/internal/sign-off/`],
        ["E3", `${A}/purchase/po/candidates/`, `${A}/forecast/rm/internal/rm-work-order.shared.js`],
        ["E4", `${A}/purchase/tracking/`, `${A}/qc/incoming/internal/`],
        ["E5", `${A}/qc/incoming/`, `${A}/purchase/internal/reject-followup.shared.js`],
        ["E6", `${A}/prodev/`, `${A}/item/item-create.shared.js`],
    ]);
});

test("S1 segments: one per backend track, and every edge id is unique and well formed", () => {
    expect(S1_EDGE_SEGMENTS.map((segment) => segment.track)).toEqual([
        "be-core",
        "be-approve",
        "be-legacy",
        "pu2-be-basis",
        "pu2-be-supplier",
        "pu2-be-merge",
        "pu2-be-split",
        "pu2-be-read",
        "pu2-be-mark",
        "pu3-be-approval-doc",
        "pu3-be-revision",
        "pu3-be-return-revise",
        "pu3-be-integration",
        "pu3-be-basis",
    ]);
    const ids = [...S1_BASE_EDGES, ...S1_EDGE_SEGMENTS.flatMap((segment) => segment.edges)].map(edgeId);
    for (const id of ids) expect(id).toMatch(/^E\d+$/);
    expect(new Set(ids).size).toBe(ids.length);
    expect(S1_ALLOWED_EDGES.map(edgeId)).toEqual(ids);
});

test("S1 covered imports equal the base count plus the change of each segment", async () => {
    const hits = findCrossFeatureImports(await scanFiles());
    const { remaining } = applyAllowedEdges(hits, S1_ALLOWED_EDGES);
    const segmentChange = S1_EDGE_SEGMENTS.reduce((sum, segment) => sum + segment.coveredImportChange, 0);

    expect(hits.length - remaining.length).toBe(S1_BASE_COVERED_IMPORTS + segmentChange);
    expect(remaining).toHaveLength(S1_BASELINE.length);
});

test("S1 allow list edges give a reason and a doc that exists", () => {
    for (const edge of S1_ALLOWED_EDGES) {
        expect(edge.reason.length).toBeGreaterThan(20);
        expect(existsSync(`../../${edge.doc}`)).toBe(true);
    }
});

test("S1 baseline rows give a reason", () => {
    for (const row of S1_BASELINE) expect(row.reason.length).toBeGreaterThan(20);
});
