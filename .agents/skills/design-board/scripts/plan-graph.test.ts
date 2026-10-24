import { describe, expect, test } from "bun:test";
import { parsePlanGraph } from "./plan-graph.ts";

const plan = (rows: string[]): string =>
    ["# Plan", "", "| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |", "|---|---|---|---|---|---|---|---|", ...rows, "", "Notes"].join("\n");

describe("parsePlanGraph", () => {
    test("reads nodes and comma-separated dependencies", () => {
        const graph = parsePlanGraph(plan([
            "| T1 | contract | shared contract | a | s | r | v | – |",
            "| T2 | be | service | b | s | r | v | T1 |",
            "| T3 | docs | docs | c | s | r | v | T1, T2 |",
        ]));
        expect(graph.nodes.map((node) => node.id)).toEqual(["T1", "T2", "T3"]);
        expect(graph.edges).toEqual([["T1", "T2"], ["T1", "T3"], ["T2", "T3"]]);
        expect(graph.warnings).toEqual([]);
    });

    test("expands a range written with an en dash, a hyphen, or two dots", () => {
        const graph = parsePlanGraph(plan([
            "| T1 | be | a | f | s | r | v | – |",
            "| T2 | be | a | f | s | r | v | – |",
            "| T3 | be | a | f | s | r | v | – |",
            "| T4 | docs | docs | f | s | r | v | T1–T3 |",
            "| T5 | docs | docs | f | s | r | v | T1-T2 |",
            "| T6 | docs | docs | f | s | r | v | T2..T3 |",
        ]));
        expect(graph.edges).toEqual([
            ["T1", "T4"], ["T2", "T4"], ["T3", "T4"],
            ["T1", "T5"], ["T2", "T5"],
            ["T2", "T6"], ["T3", "T6"],
        ]);
        expect(graph.warnings).toEqual([]);
    });

    test("warns about a token that is not a task id and keeps it out of the graph", () => {
        const graph = parsePlanGraph(plan([
            "| T1 | be | a | f | s | r | v | – |",
            "| T2 | be | a | f | s | r | v | T1, after merge, T9 |",
        ]));
        expect(graph.edges).toEqual([["T1", "T2"]]);
        expect(graph.warnings).toEqual(['T2: Depends "after merge" is not a task id or range', 'T2: Depends "T9" names no task in the table']);
    });

    test("expands a range only over tasks in the table, so a huge range stays cheap", () => {
        const graph = parsePlanGraph(plan([
            "| T1 | be | a | f | s | r | v | – |",
            "| T2 | be | a | f | s | r | v | – |",
            "| T3 | docs | docs | f | s | r | v | T1–T999999999 |",
        ]));
        expect(graph.edges).toEqual([["T1", "T3"], ["T2", "T3"]]);
        expect(graph.warnings).toEqual([]);
    });

    test("escapes quotes in node labels", () => {
        const graph = parsePlanGraph(plan(['| T1 | be | "service" | f | s | r | v | – |']));
        expect(graph.nodes[0]).toEqual({ id: "T1", layer: "#quot;service#quot;", track: "be" });
    });

    test("returns an empty graph without a task table", () => {
        expect(parsePlanGraph("# Plan\n\nNo table.")).toEqual({ nodes: [], edges: [], warnings: [] });
    });
});
