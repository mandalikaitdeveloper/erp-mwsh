import { expect, test } from "bun:test";
import { Glob } from "bun";
import { Node, Project } from "ts-morph";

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

// Read the source with ts-morph, not the module: an import loads config/env, and the arch gate runs without a
// DATABASE_URL in CI (sop-gate, ARCH_ONLY=1). getExportedDeclarations also follows `export *` and re-exports.
test("SEC-QC-03: the receipt service exports no direct receipt writer", () => {
    const project = new Project({ tsConfigFilePath: "tsconfig.json", skipAddingFilesFromTsConfig: true });
    const file = project.addSourceFileAtPath(OWNER);
    const runtimeExports = [...file.getExportedDeclarations()]
        .filter(([, declarations]) => declarations.some((declaration) =>
            !Node.isTypeAliasDeclaration(declaration) && !Node.isInterfaceDeclaration(declaration)))
        .map(([name]) => name)
        .sort();
    expect(runtimeExports).toEqual(["createReceiptWithReplayInfo", "reverseReceiptWithReplayInfo"]);
});
