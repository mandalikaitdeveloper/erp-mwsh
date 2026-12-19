/**
 * Release gate tool (S12a, docs/modules/item/release/flow.md §4).
 * Run by hand: `bun run --cwd apps/api item:gate -- export --side A|B --db <url> --api <base url> --token <file> --out <json>`.
 * `export` reads the data groups of BR20 in one READ ONLY transaction and the forecast results through the API of the
 * clone build. The only writes are the forecast runs that the API starts on the clone.
 * Clone ports: `--api` must be `http://localhost:3101` (side A, `main` build) or `http://localhost:3102` (side B,
 * `staging` build). `--db` must name database flamboyan_s12_gate_a or _b on host localhost or 127.0.0.1.
 * Side A binds to database _a and port 3101, side B to database _b and port 3102; any other combination is refused.
 * Any other port, host, or database is refused before the first request. A redirect from the API fails the export.
 * `compare <a.json> <b.json> [--intended <file>]... [--mapping <csv>] --out <report.md>` writes the GAP report.
 * `compare` always applies `intended-s12.json` and `intended-slices.json` (the earlier slices, one entry per ID row of the slice docs).
 * Exit codes: 0 done (compare: no GAP), 1 refused, failed, or a GAP left, 2 bad command line.
 */
import { readFile, writeFile } from "node:fs/promises";
import { GateRefusal, assertAllowedApi, assertAllowedDatabase, assertSideBinding } from "./allow-list.js";
import { ArgsError, parseCompareArgs, parseExportArgs } from "./args.js";
import { createGateApiClient, type FetchLike } from "./api-client.js";
import { compareExports } from "./compare.js";
import { renderGapReport } from "./gap-report.js";
import { applyIntended, buildIntendedContext, loadIntendedFiles } from "./intended.js";
import { buildMapping, type BuiltMapping } from "./mapping.js";
import { parseMappingFile } from "../item-migration/mapping-file.js";
import { runDataExport, runRmSlugLookup, type AnchorMember, type CarriedOnlyStock, type DataExport, type OpenPoOutstanding, type PairedRm, type RecipeLineRatio } from "./export-data.js";
import { exportResults, type ResultExport } from "./export-results.js";

export type GateExport = {
    side: DataExport["side"]; data: DataExport["groups"]; paired_fg_skus?: string[]; count_fg_stock_skus?: string[]; paired_rms?: PairedRm[];
    /** Side A only (T8g): the members of the frozen anchor groups. An export made before T8g has none. */
    anchor_members?: AnchorMember[];
    /** Both sides (T8h): the outstanding open PO per member (A) or flagged FG item (B). An export made before T8h has none. */
    open_po_outstanding?: OpenPoOutstanding[];
    /** Side A only (S12c-2 CODE review F1): the GOOD carried balance of keys with no row in the cutover month. An older export has none; rule C then refuses. */
    carried_only_stock?: CarriedOnlyStock[];
    /** Side B only (d1-F2): the line unit ratio of each converted recipe line. An export made before d1-F2 has none; X1 then uses the raw quantity. */
    recipe_line_ratios?: RecipeLineRatio[]; results: ResultExport;
};

/** One console line at the end of an export: the operator sees a skipped RM run without opening the JSON. */
export function formatRunStateLine(results: ResultExport): string {
    return `FG run: ${results.fg_run ?? "not recorded"}, RM run: ${results.rm_run ?? "not recorded"}`;
}

/**
 * Side A: the RM result rows name an RM by slug. Resolve each slug to the RM id on clone A (READ ONLY), so a row of an RM
 * without a barcode joins its `id:<uuid>` mapping row (q2-F1).
 */
async function attachRmSources(results: ResultExport, databaseUrl: string): Promise<ResultExport> {
    const slugs = [...new Set(results.rm.flatMap((row) => (row.rm_slug === undefined ? [] : [row.rm_slug])))];
    const ids = await runRmSlugLookup(databaseUrl, slugs);
    return { ...results, rm: results.rm.map((row) => (row.rm_slug !== undefined && ids.has(row.rm_slug) ? { ...row, src_type: "RM" as const, src_id: ids.get(row.rm_slug)! } : row)) };
}

/** Months of the forecast read: from the current month in Asia/Jakarta, horizon 4 (the default of the screens). */
function currentPeriod(now: Date): { startMonth: number; startYear: number } {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "numeric" }).formatToParts(now);
    const value = (type: string): number => Number(parts.find((part) => part.type === type)!.value);
    return { startMonth: value("month"), startYear: value("year") };
}

/** The mapping file as a SKU rename map per source (ID5, Q2) and the values it sets (ID7). A refused row stops the compare. */
async function readMapping(mappingPath: string | null, pairedRms: readonly PairedRm[]): Promise<BuiltMapping> {
    if (mappingPath === null) return buildMapping([], pairedRms);
    const parsed = parseMappingFile(Buffer.from(await readFile(mappingPath)));
    if (parsed.refusals.length > 0) throw new ArgsError(`Berkas mapping ditolak di baris ${parsed.refusals[0]!.line}: ${parsed.refusals[0]!.reason}`);
    return buildMapping(parsed.rows, pairedRms);
}

/** `compare`: reads two exports, writes the GAP report, exits 1 when a GAP is left (BR20, BR21). */
async function runCompare(argv: readonly string[]): Promise<number> {
    const args = parseCompareArgs(argv);
    const a = JSON.parse(await readFile(args.aPath, "utf8")) as GateExport;
    const b = JSON.parse(await readFile(args.bPath, "utf8")) as GateExport;
    if (a.side !== "A" || b.side !== "B") throw new ArgsError("Argumen pertama harus ekspor sisi A, argumen kedua ekspor sisi B");
    const intended = await loadIntendedFiles(args.intendedPaths);
    const { skuMapping, values: mappingValues } = await readMapping(args.mappingPath, a.paired_rms ?? []);
    const { gaps, applied, multiRule } = applyIntended(compareExports(a, b, { skuMapping }), intended, buildIntendedContext(a, b, skuMapping, mappingValues));
    const runStates = { a: { fg_run: a.results.fg_run, rm_run: a.results.rm_run }, b: { fg_run: b.results.fg_run, rm_run: b.results.rm_run } };
    await writeFile(args.outPath, renderGapReport({ gaps, applied, multiRule, runStates }));
    console.log(`Laporan GAP: ${gaps.length} GAP, ${args.outPath}`);
    return gaps.length === 0 ? 0 : 1;
}

export async function main(argv: readonly string[], options: { fetch?: FetchLike; now?: Date } = {}): Promise<number> {
    try {
        if (argv[0] === "compare") return await runCompare(argv);
        if (argv[0] !== "export") throw new ArgsError("Perintah yang ada: export, compare. Port API clone: 3101 (sisi A, build main) dan 3102 (sisi B, build staging)");
        const args = parseExportArgs(argv);
        // AB6: both refusals run before the database or the API is touched.
        assertAllowedDatabase(args.databaseUrl);
        assertAllowedApi(args.apiBaseUrl);
        assertSideBinding(args.side, args.databaseUrl, args.apiBaseUrl);
        const token = (await readFile(args.tokenPath, "utf8")).trim();
        const client = createGateApiClient({ baseUrl: args.apiBaseUrl, token, ...(options.fetch ? { fetch: options.fetch } : {}) });

        const data = await runDataExport(args.databaseUrl, args.side);
        const read = await exportResults(client, { ...currentPeriod(options.now ?? new Date()), horizon: 4 });
        const results = args.side === "A" ? await attachRmSources(read, args.databaseUrl) : read;
        const output: GateExport = {
            side: args.side, data: data.groups, paired_fg_skus: data.paired_fg_skus, count_fg_stock_skus: data.count_fg_stock_skus, paired_rms: data.paired_rms, anchor_members: data.anchor_members, open_po_outstanding: data.open_po_outstanding, ...(args.side === "A" ? { carried_only_stock: data.carried_only_stock } : {}), recipe_line_ratios: data.recipe_line_ratios, results,
        };
        await writeFile(args.outPath, `${JSON.stringify(output, null, 2)}\n`);
        console.log(`Export sisi ${args.side} selesai: ${args.outPath}`);
        console.log(formatRunStateLine(results));
        return 0;
    } catch (error) {
        if (error instanceof ArgsError) {
            console.error(error.message);
            return 2;
        }
        if (error instanceof GateRefusal) {
            console.error(`Ditolak: ${error.message}`);
            return 1;
        }
        console.error(`Gagal: ${error instanceof Error ? error.message : "kesalahan tidak dikenal"}`);
        return 1;
    }
}

if (import.meta.main) {
    process.exit(await main(process.argv.slice(2)));
}
