import { expect, test } from "bun:test";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { readBoundedFile, replaceJsonFile } from "../../../lib/atomic-json-file.js";
import { parseSnapshot, ACTIVE_JSON_MAX_BYTES } from "../../../modules/application/outlet/view/view.shared.js";

test("bounded file reader detects missing, oversize and complete atomic replacements", async () => {
    const dir = await mkdtemp(join(tmpdir(), "outlet-snapshot-"));
    const path = join(dir, "snapshot.json");
    try {
        expect(await readBoundedFile(path, 128)).toBeNull();
        await writeFile(path, "x".repeat(129));
        await expect(readBoundedFile(path, 128)).rejects.toThrow();
        const old = Buffer.from(JSON.stringify([{ outlet_code: "O", product_code: "P", date: "2026-04-01", quantity: 1 }]));
        const next = Buffer.from(JSON.stringify([{ outlet_code: "O", product_code: "P", date: "2026-04-01", quantity: 2 }]));
        await writeFile(path, old);
        const results = await Promise.all([
            readBoundedFile(path, 4096),
            replaceJsonFile(path, next, async () => {}),
            readBoundedFile(path, 4096),
        ]);
        for (const bytes of [results[0], results[2]]) {
            expect(bytes).not.toBeNull();
            const snapshot = parseSnapshot(bytes!, 2026, 4);
            expect(snapshot.revision).toBe(createHash("sha256").update(bytes!).digest("hex"));
            expect([1, 2]).toContain(snapshot.rows[0]!.quantity);
        }
    } finally { await rm(dir, { recursive: true, force: true }); }
});
test("reader cap covers worst-case valid sanitizer serialization", () => {
    const worst = { outlet_code: "\u0000".repeat(50), product_code: "\u0000".repeat(100), date: "2026-04-01", quantity: Number.MAX_VALUE };
    expect(Buffer.byteLength(JSON.stringify(worst)) * 50_000 + 50_001).toBeLessThan(ACTIVE_JSON_MAX_BYTES);
});
test("snapshot validation rejects duplicate tuples, wrong periods, malformed and invalid rows", () => {
    const row = { outlet_code: "O", product_code: "P", date: "2026-04-01", quantity: 0 };
    for (const raw of ["{", "[]", JSON.stringify([row, row]), JSON.stringify([{ ...row, date: "2026-05-01" }]), JSON.stringify([{ ...row, quantity: -1 }])]) {
        expect(() => parseSnapshot(Buffer.from(raw), 2026, 4)).toThrow();
    }
});
