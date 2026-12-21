/**
 * The release step of QC lot-release (docs/modules/qc/lot-release/flow.md -> Release step).
 * Run by hand per deployment, after the deploy: `bun run --cwd apps/api release:qc-lots [--apply]`.
 * Default only reads and prints. It writes only with `--apply`. A second run is safe.
 */
import prisma from "../src/config/prisma.js";
import { applyRelease, listGoodWithoutDestination, planRelease, type ReleaseResult, type ReleaseRow } from "../src/modules/application/qc/internal/release-step.shared.js";

const TITLES: Record<ReleaseResult, string> = {
    MOVED: "Pindah ke Gudang QC sebagai HOLD",
    KEPT: "Tetap alur lama",
    WAITING: "Menunggu, jalankan lagi setelah penyebabnya selesai",
};

const line = (row: ReleaseRow): string =>
    `  ${row.lot_code}  ${row.incoming_number}  ${row.item_name}  ${row.qty}  ${row.warehouse_name}${row.reason ? `  -> ${row.reason}` : ""}`;

/** Runs the step and returns the lines of its report. */
export const runRelease = async ({ apply }: { apply: boolean }): Promise<string[]> => {
    const plan = await planRelease(prisma);
    const rows = apply ? await applyRelease(prisma, plan) : plan;
    const orphans = await listGoodWithoutDestination(prisma);
    return [
        apply ? "APPLY" : "DRY RUN",
        ...(["MOVED", "KEPT", "WAITING"] as const).flatMap((result) => {
            const lots = rows.filter((row) => row.result === result);
            return [`${TITLES[result]}: ${lots.length} lot`, ...lots.map(line)];
        }),
        `GOOD di Gudang QC tanpa gudang tujuan: ${orphans.length} lot`,
        ...orphans.map((lot) => `  ${lot.lot_code}  ${lot.good_qty.toNumber()}`),
        ...(apply ? [] : ["No row written. Re-run with --apply to write."]),
    ];
};

if (import.meta.main) {
    for (const text of await runRelease({ apply: process.argv.includes("--apply") })) console.log(text);
    await prisma.$disconnect();
}
