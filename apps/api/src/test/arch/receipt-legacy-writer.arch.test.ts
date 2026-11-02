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

// Read the source, not the module: an import loads config/env, and the arch gate runs without a
// DATABASE_URL in CI (sop-gate, ARCH_ONLY=1).
test("SEC-QC-03: the receipt service exports no direct receipt writer", async () => {
    const source = await Bun.file(OWNER).text();
    const exported = [...source.matchAll(/^export\s+(?:async\s+)?(?:function\*?\s+|(?:const|let|var)\s+)([A-Za-z_$][\w$]*)/gm)]
        .map((match) => match[1]!);
    expect(source).not.toMatch(/^export\s*\{/m);
    expect(source).not.toMatch(/^export\s+default\b/m);
    expect(exported.sort()).toEqual(["createReceiptWithReplayInfo", "reverseReceiptWithReplayInfo"]);
});
