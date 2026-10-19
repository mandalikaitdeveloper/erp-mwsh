import { expect, test } from "bun:test";
import { Glob } from "bun";

// SEC-QC-03 — the legacy direct receipt writer posts GOOD stock without QC. Only its own service file
// may refer to it; the Purchase test fixtures are its only callers. HTTP receipts use createReceiptWithReplayInfo.
const LEGACY_WRITER = /\bcreateReceipt\b/;
const OWNER = "src/modules/application/purchase/po/receipt/receipt.service.ts";

test("SEC-QC-03: src/modules/** does not use the legacy createReceipt writer outside its service", async () => {
    const scanned: string[] = [];
    const offenders: string[] = [];
    for await (const path of new Glob("src/modules/**/*.ts").scan(".")) {
        scanned.push(path);
        if (path !== OWNER && LEGACY_WRITER.test(await Bun.file(path).text())) offenders.push(path);
    }
    // A wrong glob or cwd must fail, not pass with zero files.
    expect(scanned).toContain(OWNER);
    expect(offenders).toEqual([]);
});
