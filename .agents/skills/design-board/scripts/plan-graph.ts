// Task dependency graph from a plan's task table ("| # | Track | Layer | ... | Depends |").
// render-board.ts runs it at render time and passes the result to board.html, which only draws it.
// Depends accepts ids ("T1, T2") and ranges ("T1–T7", "T1-T7", "T1..T7"). Any other token becomes a
// warning on the board instead of a Mermaid syntax error.

export type PlanNode = { id: string; layer: string; track: string };
export type PlanGraph = { nodes: PlanNode[]; edges: [string, string][]; warnings: string[] };

const TASK_ID = /^T(\d+)$/;
const RANGE = /^T(\d+)\s*(?:[–—-]|\.\.)\s*T(\d+)$/;

// Mermaid label text: a double quote would end the label.
const label = (text: string): string => text.replace(/"/g, "#quot;");

const cells = (line: string): string[] => line.split("|").map((cell) => cell.trim());

export function parsePlanGraph(markdown: string): PlanGraph {
    const graph: PlanGraph = { nodes: [], edges: [], warnings: [] };
    const lines = markdown.split("\n");
    const header = lines.findIndex((line) => /^\|\s*#\s*\|/.test(line) && /Depends/.test(line));
    if (header === -1) return graph;

    const columns = cells(lines[header]!);
    const iTrack = columns.indexOf("Track");
    const iLayer = columns.indexOf("Layer");
    const iDepends = columns.indexOf("Depends");
    const rows: { id: string; depends: string }[] = [];
    for (let i = header + 2; i < lines.length && lines[i]!.startsWith("|"); i += 1) {
        const row = cells(lines[i]!);
        const id = row[1] ?? "";
        if (!TASK_ID.test(id)) continue;
        graph.nodes.push({ id, layer: label(row[iLayer] ?? ""), track: label(row[iTrack] ?? "") });
        rows.push({ id, depends: iDepends === -1 ? "" : (row[iDepends] ?? "") });
    }

    const known = new Set(graph.nodes.map((node) => node.id));
    for (const { id, depends } of rows) {
        for (const token of depends.split(",").map((part) => part.trim()).filter(Boolean)) {
            if (/^[–—-]$/.test(token)) continue; // "–" means no dependency
            const range = RANGE.exec(token);
            const single = TASK_ID.exec(token);
            let ids: string[];
            if (range) {
                const [from, to] = [Number(range[1]), Number(range[2])];
                if (from > to) {
                    graph.warnings.push(`${id}: Depends "${token}" is a reversed range`);
                    continue;
                }
                ids = Array.from({ length: to - from + 1 }, (_, k) => `T${from + k}`);
            } else if (single) {
                ids = [token];
            } else {
                graph.warnings.push(`${id}: Depends "${token}" is not a task id or range`);
                continue;
            }
            for (const dep of ids) {
                if (known.has(dep)) graph.edges.push([dep, id]);
                else graph.warnings.push(`${id}: Depends "${dep}" names no task in the table`);
            }
        }
    }
    return graph;
}
