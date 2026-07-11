import { test, expect } from "bun:test";

// S1: a service must not import another top-level feature's files. A top-level
// feature = first path segment under modules/application/. Promoted from
// report-only to a hard assertion after the codebase was confirmed clean
// (zero cross-feature service imports). Cross-feature sharing belongs in lib.
test("S1: services do not import across top-level features", async () => {
    const featureOf = (path: string): string | null => {
        const m = path.match(/src\/modules\/application\/([^/]+)\//);
        return m ? m[1]! : null;
    };

    const crossImports: string[] = [];
    const glob = new Bun.Glob("src/modules/application/**/*.service.ts");
    for await (const path of glob.scan(".")) {
        const ownFeature = featureOf(path);
        if (!ownFeature) continue;
        const content = await Bun.file(path).text();
        const importRe = /from\s+["'](\.[^"']+)["']/g;
        for (const match of content.matchAll(importRe)) {
            const spec = match[1]!;
            // Resolve only the feature segment if the import reaches into
            // modules/application/<otherFeature>/...
            const reaches = spec.match(/modules\/application\/([^/]+)\//);
            if (reaches && reaches[1] !== ownFeature) {
                crossImports.push(`${path} -> ${spec}`);
            }
        }
    }

    if (crossImports.length > 0) {
        console.log(
            `[S1] ${crossImports.length} cross-feature service import(s):\n  ` +
                crossImports.join("\n  "),
        );
    }
    // Cross-feature service imports are forbidden — share via src/lib/** instead.
    expect(crossImports).toEqual([]);
});
