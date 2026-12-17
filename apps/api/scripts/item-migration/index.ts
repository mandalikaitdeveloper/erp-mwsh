/**
 * Item migration script (S12a, docs/modules/item/release/flow.md §2).
 * Run by hand: `bun run --cwd apps/api item:migrate -- [--apply --confirm-db <name>] [--mapping <csv>] [--report <path>]`.
 * Without `--apply` the run is a dry run in one READ ONLY transaction: it writes nothing and exits 0 when no
 * refusal, mapping error, or blocker is open, else 1. A bad command line exits 2.
 */
import { readFile, writeFile } from "node:fs/promises";
import { Prisma, type PrismaClient } from "@prisma/client";
import prisma from "../../src/config/prisma.js";
import { ArgsError, assertConfirmDb, parseArgs } from "./args.js";
import { collectBlockers, resolveMapping, type Blocker } from "./blockers.js";
import { buildIdentityMap } from "./identity-map.js";
import { parseMappingFile, type MappingRefusal } from "./mapping-file.js";
import { checkPreconditions, readCutoverMonth, type Refusal } from "./preconditions.js";
import { formatBlockers, formatCounts, formatMappingRefusals, formatPreconditionRefusals, type RunReport } from "./report.js";
import { loadSnapshot } from "./snapshot.js";

type TransactionRunner = Pick<PrismaClient, "$transaction">;

export type DryRunResult = {
    exitCode: 0 | 1;
    lines: string[];
    report: RunReport;
    refusals: MappingRefusal[];
    blockers: Blocker[];
    preconditionRefusals: Refusal[];
};

/** One READ ONLY, repeatable-read transaction: the dry run reads one snapshot and cannot write (AB6 style guard). */
export async function withReadOnlyTransaction<T>(db: TransactionRunner, run: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return db.$transaction(async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        return run(tx);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, maxWait: 10_000, timeout: 300_000 });
}

/** Steps 1–3 of flow.md §2: preconditions, identity map, mapping file, blockers. Writes nothing. */
export async function runDryRun(db: TransactionRunner, options: { mapping: Buffer | null }): Promise<DryRunResult> {
    const parsed = options.mapping ? parseMappingFile(options.mapping) : { rows: [], refusals: [] };

    return withReadOnlyTransaction(db, async (tx) => {
        const preconditionRefusals = await checkPreconditions(tx);
        if (preconditionRefusals.length > 0) {
            return {
                exitCode: 1 as const, lines: formatPreconditionRefusals(preconditionRefusals), refusals: [], blockers: [], preconditionRefusals,
                report: { mode: "DRY_RUN" as const, cutover_month: null, counts: null, refusals: preconditionRefusals, mapping_refusals: [], blockers: [] },
            };
        }

        const month = await readCutoverMonth(tx);
        const { snapshot, counts } = await loadSnapshot(tx, month);
        const { applied, refusals: semantic } = resolveMapping(parsed.rows, snapshot);
        const refusals = [...parsed.refusals, ...semantic].sort((a, b) => a.line - b.line);
        const blockers = collectBlockers(snapshot, applied);
        const items = buildIdentityMap(snapshot, { sku: applied.sku, status: applied.status }).items;
        const planned = {
            ...counts,
            items: items.length,
            items_fg: items.filter((item) => item.type === "FG").length,
            items_rm: items.filter((item) => item.type === "RM").length,
        };

        const lines: string[] = [];
        if (refusals.length > 0) lines.push(...formatMappingRefusals(refusals));
        if (blockers.length > 0) lines.push(...formatBlockers(blockers));
        if (refusals.length === 0 && blockers.length === 0) lines.push("DRY RUN: tidak ada blocker. Tidak ada baris yang ditulis.");
        lines.push(...formatCounts(planned));

        return {
            exitCode: refusals.length === 0 && blockers.length === 0 ? (0 as const) : (1 as const),
            lines, refusals, blockers, preconditionRefusals: [],
            report: { mode: "DRY_RUN" as const, cutover_month: month, counts: planned, refusals: [], mapping_refusals: refusals, blockers },
        };
    });
}

/** The command: returns the exit code. A bad command line is 2; a refusal, mapping error, or blocker is 1. */
export async function main(argv: readonly string[], env: Record<string, string | undefined>, db: TransactionRunner = prisma): Promise<number> {
    try {
        const args = parseArgs(argv);
        // AB1 guard: runs before any connection is used for writes.
        assertConfirmDb(args, env.DATABASE_URL ?? "");
        if (args.apply) {
            console.error("--apply belum tersedia: tahap tulis dibuat di T7.");
            return 1;
        }
        const mapping = args.mappingPath ? await readFile(args.mappingPath) : null;
        const result = await runDryRun(db, { mapping });
        for (const line of result.lines) console.log(line);
        if (args.reportPath) await writeFile(args.reportPath, `${JSON.stringify(result.report, null, 2)}\n`);
        return result.exitCode;
    } catch (error) {
        if (error instanceof ArgsError) {
            console.error(error.message);
            return 2;
        }
        throw error;
    }
}

if (import.meta.main) {
    const code = await main(process.argv.slice(2), process.env);
    await prisma.$disconnect();
    process.exit(code);
}
