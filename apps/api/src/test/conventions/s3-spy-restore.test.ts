import { describe, expect, test } from "bun:test";
import { Glob } from "bun";
import { dirname, join, relative } from "node:path";

// `bun run test:serial` (the CI job backend-integration) runs every file in one process, so a spy on the shared `s3Lib`
// module or the `S3Client` prototype outlives its file unless the file restores it. A leaked fake broke lib/s3.test.ts
// after #1030 and hid a missing presign fake in sign-off.item-key.test.ts (L617).
const TEST_ROOT = dirname(import.meta.dir);
const S3_SPY = /spyOn\(\s*(s3Lib|S3Client\.prototype)\b/;
const RESTORE = /\.mockRestore\(\)|\bmock\.restore\(\)/;

describe("S3 spies restore", () => {
    test("every test file or fixture that spies on s3Lib or S3Client also restores", async () => {
        const offenders: string[] = [];
        for await (const path of new Glob("**/*.ts").scan({ cwd: TEST_ROOT })) {
            if (path.startsWith("conventions/")) continue;
            const source = await Bun.file(join(TEST_ROOT, path)).text();
            if (S3_SPY.test(source) && !RESTORE.test(source)) offenders.push(relative(TEST_ROOT, join(TEST_ROOT, path)));
        }
        expect(offenders.sort()).toEqual([]);
    });
});
