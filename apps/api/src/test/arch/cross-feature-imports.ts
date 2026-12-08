// S1 (A02): find imports from one top-level feature into another.
// A top-level feature is the first folder under `src/modules/application/`. Every non-test file of a
// feature counts (service, controller, worker, shared helper), and a relative specifier is resolved
// before the check: `../../forecast/...` reaches the forecast feature without naming the full path.
import { posix } from "node:path";

export interface SourceFile {
    /** Path relative to `apps/api`, for example `src/modules/application/purchase/po/po.service.ts`. */
    path: string;
    content: string;
}

export interface CrossFeatureImport {
    /** The importing file, relative to `apps/api`. */
    file: string;
    /** The resolved import target, relative to `apps/api`. */
    target: string;
}

export const featureOf = (path: string): string | null => {
    const m = path.match(/^src\/modules\/application\/([^/]+)\//);
    return m ? m[1]! : null;
};

// `from "./x"` (import and re-export) and `import("./x")`.
const SPECIFIER = /(?:\bfrom\s+|\bimport\s*\(\s*)["'](\.{1,2}\/[^"']+)["']/g;

export function findCrossFeatureImports(files: SourceFile[]): CrossFeatureImport[] {
    const hits: CrossFeatureImport[] = [];
    for (const file of files) {
        if (file.path.endsWith(".test.ts")) continue;
        const own = featureOf(file.path);
        if (!own) continue;
        for (const match of file.content.matchAll(SPECIFIER)) {
            const target = posix.normalize(posix.join(posix.dirname(file.path), match[1]!));
            const reached = featureOf(target);
            if (reached !== null && reached !== own) hits.push({ file: file.path, target });
        }
    }
    return hits;
}

export interface BaselineCheck {
    /** Hits that no baseline row covers: new violations. */
    unlisted: CrossFeatureImport[];
    /** Baseline rows that match no hit: the import moved, so the row must go. */
    stale: CrossFeatureImport[];
}

const keyOf = (entry: CrossFeatureImport): string => `${entry.file} -> ${entry.target}`;

export function compareWithBaseline(hits: CrossFeatureImport[], baseline: CrossFeatureImport[]): BaselineCheck {
    const listed = new Set(baseline.map(keyOf));
    const found = new Set(hits.map(keyOf));
    return {
        unlisted: hits.filter((hit) => !listed.has(keyOf(hit))),
        stale: baseline.filter((row) => !found.has(keyOf(row))).map(({ file, target }) => ({ file, target })),
    };
}
