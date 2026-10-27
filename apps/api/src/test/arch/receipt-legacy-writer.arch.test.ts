import { expect, test } from "bun:test";
import { Glob } from "bun";

// SEC-QC-03 — the legacy direct receipt writer posted GOOD stock without QC. It is deleted (#179):
// no module defines or calls it, and the receipt service exports only the replay-or-refuse HTTP entry.
const LEGACY_WRITER = /\b(createReceipt|postLegacyReceipt|postReceiptTransaction|reverseReceipt)\b/;
const OWNER = "src/modules/application/purchase/po/receipt/receipt.service.ts";

test("SEC-QC-03: src/modules/** has no legacy receipt writer", async () => {
    const scanned: string[] = [];
    const offenders: string[] = [];
    for await (const path of new Glob("src/modules/**/*.ts").scan(".")) {
        scanned.push(path);
        if (LEGACY_WRITER.test(await Bun.file(path).text())) offenders.push(path);
    }
    // A wrong glob or cwd must fail, not pass with zero files.
    expect(scanned).toContain(OWNER);
    expect(offenders).toEqual([]);
});

test("SEC-QC-03: the receipt service exports no direct receipt writer", async () => {
    const receiptService = await import("../../modules/application/purchase/po/receipt/receipt.service.js");
    expect(Object.keys(receiptService).filter((name) => typeof receiptService[name as keyof typeof receiptService] === "function").sort())
        .toEqual(["createReceiptWithReplayInfo", "reverseReceiptWithReplayInfo"]);
});
