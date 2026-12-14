import { beforeAll, describe, expect, test } from "bun:test";
import app from "../../app.js";
import { encryptAccess } from "../../lib/paseto.js";
import { TEST_STAFF_ID } from "../setup.js";

// remove-qc-handover AC1, AC6: the QC handover has no route, and the attachment contract has no handover owner.
let superToken = "";
beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: true, email: "super@test.local" });
});

const call = (method: string, path: string, body?: unknown) =>
    app.request(path, {
        method,
        headers: { Authorization: `Bearer ${superToken}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
        body: body === undefined ? undefined : JSON.stringify(body),
    });

describe("AC1: no handover route (a token with every permission still gets 404)", () => {
    test.each([
        ["GET", "/api/app/qc/handover"],
        ["GET", "/api/app/qc/handover/qch-any"],
        ["POST", "/api/app/qc/handover"],
        ["POST", "/api/app/qc/handover/qch-any/receive"],
        ["GET", "/api/app/qc/handover/destinations"],
    ])("%s %s answers 404", async (method, path) => {
        const response = await call(method, path, method === "POST" ? {} : undefined);
        expect(response.status).toBe(404);
    });
});

describe("AC6: an attachment owner HANDOVER is refused by the request schema", () => {
    test.each([
        ["POST", "/api/app/qc/attachment/HANDOVER/qch-any"],
        ["GET", "/api/app/qc/attachment/HANDOVER/qch-any/qcat-any/download"],
    ])("%s %s answers 4xx from validation, never 404 or 2xx", async (method, path) => {
        const response = await call(method, path);
        expect([400, 422]).toContain(response.status);
    });
});
