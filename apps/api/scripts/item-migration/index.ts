/**
 * Item migration script (S12a, docs/modules/item/release/flow.md §2).
 * Run by hand: `bun run --cwd apps/api item:migrate -- [--apply --confirm-db <name>] [--mapping <csv>] [--report <path>]`.
 * Without `--apply` the run is a dry run in one READ ONLY transaction: it writes nothing and exits 0 when no
 * refusal, mapping error, or blocker is open, else 1. A bad command line exits 2.
 */
import { open, readFile, stat, type FileHandle } from "node:fs/promises";
import { Prisma, type PrismaClient } from "@prisma/client";
import prisma from "../../src/config/prisma.js";
import { ArgsError, assertConfirmDb, describeDatabase, parseArgs } from "./args.js";
import { formatAnchorPlan, planAnchorConversions } from "./anchor-conversion.js";
import { formatSkippedTrashStock } from "./carried-stock.js";
import { runApply } from "./apply.js";
import type { Blocker } from "./blockers.js";
import { formatAppliedOverlay, prepareOverlay } from "./pair-overlay.js";
import { MAX_MAPPING_BYTES, parseMappingFile, sanitizeEcho, type MappingRefusal } from "./mapping-file.js";
import { readPlan } from "./plan.js";
import { formatDeletedAttachments } from "./snapshot-history.js";
import { checkPreconditions, type Refusal } from "./preconditions.js";
import { formatBlockers, formatCounts, formatMappingRefusals, formatPreconditionRefusals, type RunReport } from "./report.js";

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
        // PAIR, UNIT, and OTHERS rows act on every read below, the preconditions included (Q42).
        const prepared = await prepareOverlay(tx, parsed.rows);
        const preconditionRefusals = await checkPreconditions(tx);
        if (preconditionRefusals.length > 0) {
            return {
                exitCode: 1 as const, lines: formatPreconditionRefusals(preconditionRefusals), refusals: [], blockers: [], preconditionRefusals,
                report: { mode: "DRY_RUN" as const, cutover_month: null, counts: null, refusals: preconditionRefusals, mapping_refusals: [], blockers: [] },
            };
        }

        const { month, refusals, blockers, planned, identity, stock_skipped_trash, history_deleted_attachments, overlay } = await readPlan(tx, parsed, prepared);
        // Q27: the KA unit conversions the apply run would create (read only; a problem refuses the apply run too).
        const anchorPlan = await planAnchorConversions(tx, identity, overlay.units);

        const lines: string[] = [];
        if (refusals.length > 0) lines.push(...formatMappingRefusals(refusals));
        if (blockers.length > 0) lines.push(...formatBlockers(blockers));
        const clean = refusals.length === 0 && blockers.length === 0 && anchorPlan.problems.length === 0;
        if (clean) lines.push("DRY RUN: tidak ada blocker. Tidak ada baris yang ditulis.");
        lines.push(...formatAppliedOverlay(overlay), ...formatCounts(planned), ...formatSkippedTrashStock(stock_skipped_trash), ...formatDeletedAttachments(history_deleted_attachments), ...formatAnchorPlan(anchorPlan));

        return {
            exitCode: clean ? (0 as const) : (1 as const),
            lines, refusals, blockers, preconditionRefusals: [],
            report: { mode: "DRY_RUN" as const, cutover_month: month, counts: planned, refusals: [], mapping_refusals: refusals, blockers, stock_skipped_trash, history_deleted_attachments },
        };
    });
}

export const HELP_TEXT = [
    "Pemakaian: bun run --cwd apps/api item:migrate -- [--apply --confirm-db <nama>] [--mapping <csv>] [--report <path>] [--help]",
    "",
    "Tanpa --apply: dry run, tidak menulis apa pun. --report menulis laporan JSON; file baru dibuat dengan mode 0600 dan tidak menimpa file lama.",
    "",
    "Kode keluar:",
    "  0  selesai: tidak ada penolakan atau blocker",
    "  1  ditolak: prasyarat, file mapping, blocker, total kontrol, atau lock; tidak ada yang ditulis",
    "  2  perintah salah, file mapping terlalu besar (> 5 MB), atau file laporan tidak bisa dibuat; tidak ada yang ditulis",
    "  3  kesalahan tak terduga; transaksi dibatalkan",
    "  4  apply sudah commit, tetapi file laporan gagal ditulis; JSON laporan dicetak ke stdout (simpan, memuat item_map)",
].join("\n");

/** Opens the report file before the transaction: new file only (`wx`), owner-only (review finding 2). */
async function openReport(path: string): Promise<FileHandle> {
    try {
        return await open(path, "wx", 0o600);
    } catch (error) {
        const code = (error as NodeJS.ErrnoException).code ?? "ERROR";
        throw new ArgsError(`File laporan tidak bisa dibuat: ${sanitizeEcho(path)} (${code}); tidak ada yang ditulis`);
    }
}

/** Writes the report into the handle opened before the run. On a failed write the JSON goes to stdout and the code is 4. */
export async function writeReportAfterCommit(handle: FileHandle, report: RunReport, exitCode: number): Promise<number> {
    const json = `${JSON.stringify(report, null, 2)}\n`;
    try {
        await handle.writeFile(json);
        await handle.close();
        return exitCode;
    } catch {
        console.error("Laporan gagal ditulis ke file. JSON laporan dicetak di bawah; simpan sekarang.");
        console.log(json);
        await handle.close().catch(() => {});
        return REPORT_WRITE_FAILED;
    }
}

const REPORT_WRITE_FAILED = 4;

/**
 * The command: returns the exit code. 0 ok; 1 refusal, mapping error, blocker, or lock timeout; 2 bad command line or
 * report file; 3 unexpected error; 4 report not written after the commit (`--help` lists them).
 */
export async function main(argv: readonly string[], env: Record<string, string | undefined>, db: TransactionRunner = prisma): Promise<number> {
    if (argv.includes("--help")) {
        console.log(HELP_TEXT);
        return 0;
    }
    let report: FileHandle | null = null;
    try {
        const args = parseArgs(argv);
        console.log(describeDatabase(env.DATABASE_URL ?? ""));
        // AB1 guard: runs before any connection is used for writes.
        assertConfirmDb(args, env.DATABASE_URL ?? "");
        const mapping = args.mappingPath ? await readMappingFile(args.mappingPath) : null;
        // flow.md §2 step 6: `--apply` always leaves a JSON report; the default path holds the timestamp of the run.
        const reportPath = args.reportPath ?? (args.apply ? `/tmp/item-migration-${new Date().toISOString().replace(/[:.]/g, "-")}.json` : null);
        if (reportPath) report = await openReport(reportPath);
        const result = args.apply ? await runApply(db, { mapping }) : await runDryRun(db, { mapping });
        for (const line of result.lines) console.log(line);
        if (report && reportPath) {
            const handle = report;
            report = null;
            const code = await writeReportAfterCommit(handle, result.report, result.exitCode);
            if (args.apply && code !== REPORT_WRITE_FAILED) console.log(`Laporan JSON: ${reportPath}`);
            return code;
        }
        return result.exitCode;
    } catch (error) {
        await report?.close().catch(() => {});
        if (error instanceof ArgsError) {
            console.error(error.message);
            return 2;
        }
        // Review finding 8: no stack, no driver text (it can hold a connection string); a refusal keeps code 1.
        console.error(describeUnexpectedError(error));
        return 3;
    }
}

/** The text of exit code 3: the error name only. The message can hold a connection string, so it never reaches the output. */
export function describeUnexpectedError(error: unknown): string {
    return `Kesalahan tak terduga (${error instanceof Error ? error.name : "unknown"}); transaksi dibatalkan, tidak ada yang ditulis.`;
}

/** Refuses a file over 5 MB before it is read (review finding 6). */
async function readMappingFile(path: string): Promise<Buffer> {
    const { size } = await stat(path);
    if (size > MAX_MAPPING_BYTES) throw new ArgsError(`File mapping lebih dari 5 MB (${size} byte); tidak dibaca`);
    return readFile(path);
}

if (import.meta.main) {
    const code = await main(process.argv.slice(2), process.env);
    await prisma.$disconnect();
    process.exit(code);
}
