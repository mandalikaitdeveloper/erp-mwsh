import { beforeAll, describe, expect, test } from "bun:test";
import { QC_ARRIVAL_MAX_TOTAL_BYTES } from "@erp/shared/qc/incoming/incoming.schema";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";

// bun run --cwd apps/api test src/test/qc/incoming/incoming.body-limit.test.ts
// Case T50.3 of docs/plans/2026-12-04-qc-sampling-standard.md (QA finding Q6, S06): every JSON write of Incoming refuses a
// body above 2 MiB with 413 before it is parsed. The largest valid body is about 1.8 MB (100 decision lots with a reason
// of 500 and a note of 2,000 characters, each an escaped control character). The slug is unknown: no route reaches a row.

const BASE = "/api/app/qc/incoming";
const SLUG = `qci-unknown-${crypto.randomUUID()}`;
const OVER_LIMIT = 2 * 1024 * 1024 + 1;
// A receive file that puts the multipart body above the 100 MiB + 1 MiB arrival limit (S06).
const QC_INCOMING_RECEIVE_BODY_OVER_LIMIT = QC_ARRIVAL_MAX_TOTAL_BYTES + 2 * 1024 * 1024;
let superToken = "";

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: getAllPermissions().map((permission) => permission.key), is_system: true, email: "superadmin@test.local",
    });
});

const WRITES: Array<{ name: string; method: string; path: string }> = [
    { name: "POST create", method: "POST", path: BASE },
    { name: "PATCH update", method: "PATCH", path: `${BASE}/${SLUG}` },
    { name: "POST cancel", method: "POST", path: `${BASE}/${SLUG}/cancel` },
    { name: "POST counts", method: "POST", path: `${BASE}/${SLUG}/counts` },
    { name: "POST decisions", method: "POST", path: `${BASE}/${SLUG}/decisions` },
    { name: "POST corrections", method: "POST", path: `${BASE}/${SLUG}/corrections` },
];

const send = (method: string, path: string, body: string) =>
    app.request(path, { method, headers: { Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" }, body });

describe("T50.3 Incoming JSON writes refuse a body above 2 MiB (QA Q6, S06)", () => {
    for (const write of WRITES) {
        test(`T50.3 ${write.name} with a body above 2 MiB answers 413 PAYLOAD_TOO_LARGE before the validation`, async () => {
            const res = await send(write.method, write.path, JSON.stringify({ notes: "x".repeat(OVER_LIMIT) }));

            expect(res.status).toBe(413);
            expect(((await res.json()) as { code?: string }).code).toBe("PAYLOAD_TOO_LARGE");
        });
    }

    // T26 (S06, S22): the receive is multipart. Its limit is the arrival limit, 100 MiB plus 1 MiB, checked before the parse.
    test("T26 POST receive with a multipart body above 101 MiB answers 413 DOCUMENT_FILE_TOO_LARGE before the parse", async () => {
        const form = new FormData();
        form.append("payload", "{}");
        form.append("sj_files", new File([new Uint8Array(QC_INCOMING_RECEIVE_BODY_OVER_LIMIT)], "besar.pdf", { type: "application/pdf" }));

        const res = await app.request(`${BASE}/${SLUG}/receive`, { method: "POST", headers: { Authorization: `Bearer ${superToken}` }, body: form });

        expect(res.status).toBe(413);
        expect(((await res.json()) as { code?: string }).code).toBe("DOCUMENT_FILE_TOO_LARGE");
    });

    test("T26 POST receive with a JSON body answers 400 VALIDATION_ERROR, not 413, because the receive takes multipart only", async () => {
        const res = await send("POST", `${BASE}/${SLUG}/receive`, JSON.stringify({ notes: "x".repeat(OVER_LIMIT) }));

        expect(res.status).toBe(400);
        expect(((await res.json()) as { code?: string }).code).toBe("VALIDATION_ERROR");
    });

    test("T50.3 a body of 1.9 MB is not refused by the limit; the validation answers", async () => {
        const res = await send("POST", `${BASE}/${SLUG}/decisions`, JSON.stringify({ notes: "\u0001".repeat(320_000) }));

        expect(res.status).not.toBe(413);
    });
});
