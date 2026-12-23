import { readFileSync, writeFileSync } from "node:fs";

export interface TestTimings {
    version: 1;
    files: Record<string, number>;
}

function isTestTimings(value: unknown): value is TestTimings {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
    if (!("version" in value) || value.version !== 1) return false;
    if (!("files" in value) || typeof value.files !== "object" || value.files === null || Array.isArray(value.files)) return false;
    return Object.values(value.files).every((ms) => typeof ms === "number" && Number.isFinite(ms) && ms >= 0);
}

export function mergeTestTimings(inputs: unknown[]): TestTimings {
    const files: Record<string, number> = {};
    for (const input of inputs) {
        if (!isTestTimings(input)) throw new Error("Invalid test timings: expected { version: 1, files: Record<string, number> }.");
        Object.assign(files, input.files);
    }
    const sorted = Object.fromEntries(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
    return { version: 1, files: sorted };
}

if (import.meta.main) {
    const [output, ...inputs] = process.argv.slice(2);
    if (!output || inputs.length === 0) {
        console.error("Usage: bun scripts/merge-test-timings.ts <output> <input>...");
        process.exit(1);
    }
    try {
        const merged = mergeTestTimings(inputs.map((path) => JSON.parse(readFileSync(path, "utf8")) as unknown));
        writeFileSync(output, `${JSON.stringify(merged, null, 2)}\n`);
        console.log(`Merged ${inputs.length} file(s), ${Object.keys(merged.files).length} test files: ${output}`);
    } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exit(1);
    }
}
