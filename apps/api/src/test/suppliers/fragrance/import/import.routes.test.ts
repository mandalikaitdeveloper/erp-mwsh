import { beforeAll, describe, expect, test } from "bun:test";
import app from "../../../../app.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { getAllPermissions } from "../../../../lib/permissions.js";
import { TEST_SUPERADMIN_ID } from "../../../setup.js";

// Route case for the body limit on the fragrance supplier CSV preview (T11 F-01). No service is mocked here.

const BASE = "/api/app/suppliers/fragrance/import";
let superToken: string;

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: getAllPermissions().map((p) => p.key),
        is_system: true, email: "superadmin@test.local",
    });
});

describe("fragrance supplier import preview body limit (T11 F-01)", () => {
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
