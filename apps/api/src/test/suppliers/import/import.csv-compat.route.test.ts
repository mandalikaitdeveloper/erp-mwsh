import { describe, test, expect, beforeAll } from "bun:test";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";

// Route case for a CSV row that is longer than its header (AC16). No service is mocked here.

const BASE = "/api/app/suppliers/import";
const ALL_PERMS = getAllPermissions().map((p) => p.key);

let superToken: string;

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS,
        is_system: true, email: "superadmin@test.local",
    });
});

describe("supplier import preview with a malformed CSV row (AC16)", () => {
    test("AC16: a row with more columns than the header gets 400, not 500", async () => {
        const form = new FormData();
        form.append("file", new File(["NAME,CODE\nPT Satu,S-1,EXTRA"], "supplier.csv", { type: "text/csv" }));

        const res = await app.request(`${BASE}/preview`, {
            method: "POST",
            headers: { Authorization: `Bearer ${superToken}` },
            body: form,
        });

        expect(res.status).toBe(400);
        const body = await res.json() as { message: string; code: string };
        expect(body.message).toBe("Format CSV tidak valid");
        expect(body.code).toBe("INVALID_CSV_FORMAT");
    });
});

describe("supplier import preview body limit (T11 F-01)", () => {
    test("POST /preview answers 413 for a multipart body above 10 MB + 1 MiB", async () => {
        const form = new FormData();
        form.append("file", new File([new Uint8Array(11 * 1024 * 1024 + 1)], "large.csv", { type: "text/csv" }));

        const res = await app.request(`${BASE}/preview`, {
            method: "POST",
            headers: { Authorization: `Bearer ${superToken}` },
            body: form,
        });

        expect(res.status).toBe(413);
        expect(await res.json()).toMatchObject({ message: "Ukuran multipart melebihi batas 10 MB" });
    });
});
