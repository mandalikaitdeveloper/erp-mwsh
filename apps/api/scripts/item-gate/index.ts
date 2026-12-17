/**
 * Release gate tool (S12a, docs/modules/item/release/flow.md §4).
 * Run by hand: `bun run --cwd apps/api item:gate -- export --side A|B --db <url> --api <base url> --token <file> --out <json>`.
 * `export` reads the data groups of BR20 in one READ ONLY transaction and the forecast results through the API of the
 * clone build. The only writes are the forecast runs that the API starts on the clone. `compare` is T13.
 * Exit codes: 0 done, 1 refused or failed, 2 bad command line.
 */
import { readFile, writeFile } from "node:fs/promises";
import { GateRefusal, assertAllowedApi, assertAllowedDatabase } from "./allow-list.js";
import { ArgsError, parseExportArgs } from "./args.js";
import { createGateApiClient, type FetchLike } from "./api-client.js";
import { runDataExport, type DataExport } from "./export-data.js";
import { exportResults, type ResultExport } from "./export-results.js";

export type GateExport = { side: DataExport["side"]; data: DataExport["groups"]; results: ResultExport };

/** Months of the forecast read: from the current month in Asia/Jakarta, horizon 4 (the default of the screens). */
function currentPeriod(now: Date): { startMonth: number; startYear: number } {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "numeric" }).formatToParts(now);
    const value = (type: string): number => Number(parts.find((part) => part.type === type)!.value);
    return { startMonth: value("month"), startYear: value("year") };
}

export async function main(argv: readonly string[], options: { fetch?: FetchLike; now?: Date } = {}): Promise<number> {
    try {
        if (argv[0] !== "export") throw new ArgsError("Perintah yang ada: export (compare dibuat di T13)");
        const args = parseExportArgs(argv);
        // AB6: both refusals run before the database or the API is touched.
        assertAllowedDatabase(args.databaseUrl);
        assertAllowedApi(args.apiBaseUrl);
        const token = (await readFile(args.tokenPath, "utf8")).trim();
        const client = createGateApiClient({ baseUrl: args.apiBaseUrl, token, ...(options.fetch ? { fetch: options.fetch } : {}) });

        const data = await runDataExport(args.databaseUrl, args.side);
        const results = await exportResults(client, { ...currentPeriod(options.now ?? new Date()), horizon: 4 });
        const output: GateExport = { side: args.side, data: data.groups, results };
        await writeFile(args.outPath, `${JSON.stringify(output, null, 2)}\n`);
        console.log(`Export sisi ${args.side} selesai: ${args.outPath}`);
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
