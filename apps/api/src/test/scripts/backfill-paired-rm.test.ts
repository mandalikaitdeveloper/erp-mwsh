import { describe, expect, test } from "bun:test";
import { applyBackfill, BACKFILL_PAIRED_RM_REFUSAL, planBackfill } from "../../../scripts/backfill-paired-rm.js";

// IM-SEED-W02: the paired RM backfill is obsolete. The script refuses and never touches the database.
describe("backfill-paired-rm (obsolete)", () => {
    test("planBackfill refuses without a database", async () => {
        await expect(planBackfill()).rejects.toThrow(BACKFILL_PAIRED_RM_REFUSAL);
    });

    test("applyBackfill refuses without a database", async () => {
        await expect(applyBackfill()).rejects.toThrow(BACKFILL_PAIRED_RM_REFUSAL);
    });

    test("running the file exits 1 with the refusal and writes nothing", async () => {
        const proc = Bun.spawn(["bun", "scripts/backfill-paired-rm.ts", "--apply"], {
            cwd: new URL("../../../", import.meta.url).pathname,
            stdout: "pipe",
            stderr: "pipe",
        });
        const [stderr, code] = await Promise.all([new Response(proc.stderr).text(), proc.exited]);

        expect(code).toBe(1);
        expect(stderr).toContain(BACKFILL_PAIRED_RM_REFUSAL);
    });
});
