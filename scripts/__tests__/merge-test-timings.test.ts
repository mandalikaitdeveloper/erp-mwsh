import { describe, expect, test } from "bun:test";
import { mergeTestTimings } from "../merge-test-timings.ts";

describe("merge test timings", () => {
    test("merges the files of all inputs and sorts the keys", () => {
        const merged = mergeTestTimings([
            { version: 1, files: { "src/test/b.test.ts": 20 } },
            { version: 1, files: { "src/test/a.test.ts": 10 } },
        ]);
        expect(merged).toEqual({ version: 1, files: { "src/test/a.test.ts": 10, "src/test/b.test.ts": 20 } });
        expect(Object.keys(merged.files)).toEqual(["src/test/a.test.ts", "src/test/b.test.ts"]);
    });
    test("a later input wins on a duplicate key", () => {
        const merged = mergeTestTimings([
            { version: 1, files: { "src/test/a.test.ts": 10 } },
            { version: 1, files: { "src/test/a.test.ts": 99 } },
        ]);
        expect(merged.files).toEqual({ "src/test/a.test.ts": 99 });
    });
    test("rejects an invalid input", () => {
        for (const input of [null, [], { version: 2, files: {} }, { version: 1 }, { version: 1, files: { a: "x" } }, { version: 1, files: { a: -1 } }]) {
            expect(() => mergeTestTimings([input])).toThrow("Invalid test timings");
        }
    });
});
