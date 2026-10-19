import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { ResponseQCAttachmentDownloadSchema, ResponseQCAttachmentSchema } from "@erp/shared/qc/attachment/attachment.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { DOCUMENT_FILE_MAX_BYTES } from "../../../lib/document-file.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as s3Lib from "../../../lib/s3.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { cleanupQcIncoming, LOCAL_PURCHASE_KEYS } from "../incoming/incoming.fixture.js";
import { seedCountedLot, type CountedLot } from "../qc-flow.fixture.js";

// Q12: every attachment route has a validator and a permission; the owner permission is checked in the service.
const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
const presignSpy = spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://s3.test/${key}`);
afterAll(() => {
    putSpy.mockRestore();
    deleteSpy.mockRestore();
    presignSpy.mockRestore();
});

const BASE = "/api/app/qc/attachment";
const tokens = { none: "", reader: "", writer: "", issueWriter: "" };
const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });
beforeAll(async () => {
    tokens.none = await token([]);
    tokens.reader = await token([PERMISSIONS.qc.incomingRead, ...LOCAL_PURCHASE_KEYS]);
    tokens.writer = await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCreate, ...LOCAL_PURCHASE_KEYS]);
    tokens.issueWriter = await token([PERMISSIONS.qc.issueRead, PERMISSIONS.qc.issueWrite, ...LOCAL_PURCHASE_KEYS]);
});
let lot: CountedLot;
beforeEach(async () => {
    await cleanupQcIncoming();
    lot = await seedCountedLot({ qty: 10 });
});
afterEach(cleanupQcIncoming);

const PDF = new Uint8Array(Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n"));
const form = (fields: Record<string, string>, file: File | null = new File([PDF], "sj.pdf", { type: "application/pdf" })) => {
    const body = new FormData();
    for (const [key, value] of Object.entries(fields)) body.append(key, value);
    if (file) body.append("file", file);
    return body;
};
const upload = (t: string, path: string, body: FormData) => app.request(path, { method: "POST", headers: { Authorization: `Bearer ${t}` }, body });

describe("QC attachment routes", () => {
    test("upload: 401, 403 for a reader or another owner type writer, 422 for a bad owner type or missing fields, 201 then 200", async () => {
        const version = (await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: lot.incoming.slug } })).version;
        const path = `${BASE}/INCOMING/${lot.incoming.slug}`;
        const fields = { title: "Foto SJ", expected_version: String(version), idempotency_key: crypto.randomUUID() };
        expect((await app.request(path, { method: "POST", body: form(fields) })).status).toBe(401);
        expect((await upload(tokens.none, path, form(fields))).status).toBe(403);
        expect((await upload(tokens.reader, path, form(fields))).status).toBe(403);
        expect((await upload(tokens.issueWriter, path, form(fields))).status).toBe(403);
        expect((await upload(tokens.writer, `${BASE}/LOT/${lot.incoming.slug}`, form(fields))).status).toBe(422);
        expect((await upload(tokens.writer, path, form(fields, null))).status).toBe(422);
        expect((await upload(tokens.writer, path, form({ ...fields, title: "" }))).status).toBe(422);
        expect((await upload(tokens.writer, path, form({ ...fields, owner_id: "x" }))).status).toBe(422);

        const first = await upload(tokens.writer, path, form(fields));
        expect(first.status).toBe(201);
        const created = await first.json() as { data: { slug: string; owner_version: number } };
        expect(ResponseQCAttachmentSchema.safeParse(created.data).success).toBe(true);
        expect((await upload(tokens.writer, path, form(fields))).status).toBe(200);
        expect(await prisma.loggingActivity.count({ where: { description: { contains: created.data.slug } } })).toBe(1);

        const download = await app.request(`${path}/${created.data.slug}/download`, { headers: { Authorization: `Bearer ${tokens.reader}` } });
        expect(download.status).toBe(200);
        expect(ResponseQCAttachmentDownloadSchema.safeParse(((await download.json()) as { data: unknown }).data).success).toBe(true);
        expect((await app.request(`${path}/${created.data.slug}/download`, { headers: { Authorization: `Bearer ${tokens.none}` } })).status).toBe(403);

        const remove = (t: string, payload: Record<string, unknown>) =>
            app.request(`${path}/${created.data.slug}`, { method: "DELETE", headers: { Authorization: `Bearer ${t}`, "content-type": "application/json" }, body: JSON.stringify(payload) });
        expect((await remove(tokens.reader, { expected_version: created.data.owner_version, idempotency_key: crypto.randomUUID(), reason: "Salah" })).status).toBe(403);
        expect((await remove(tokens.writer, { expected_version: created.data.owner_version, idempotency_key: crypto.randomUUID() })).status).toBe(422);
        const removed = await remove(tokens.writer, { expected_version: created.data.owner_version, idempotency_key: crypto.randomUUID(), reason: "Salah unggah" });
        expect(removed.status).toBe(200);
        expect(((await removed.json()) as { data: { deleted_at: string | null } }).data.deleted_at).not.toBeNull();
    });

    test("upload and download check the key of the owner type before the body limit and the owner lookup (SEC-QC-04)", async () => {
        const big = new File([new Uint8Array(DOCUMENT_FILE_MAX_BYTES + 2 * 1024 * 1024)], "besar.pdf", { type: "application/pdf" });
        const fields = { title: "Besar", expected_version: "1", idempotency_key: crypto.randomUUID() };
        const incomingPath = `${BASE}/INCOMING/${lot.incoming.slug}`;
        // A writer of another owner type gets 403 before the server reads the body or looks up the owner.
        expect((await upload(tokens.issueWriter, incomingPath, form(fields, big))).status).toBe(403);
        expect((await upload(tokens.issueWriter, `${BASE}/INCOMING/qci-unknown`, form(fields))).status).toBe(403);
        const issueReader = await token([PERMISSIONS.qc.issueRead, ...LOCAL_PURCHASE_KEYS]);
        const download = await app.request(`${BASE}/INCOMING/qci-unknown/qcat-unknown/download`, { headers: { Authorization: `Bearer ${issueReader}` } });
        expect(download.status).toBe(403);
        // The holder of the owner key still reaches the body limit and the owner lookup.
        expect((await upload(tokens.writer, incomingPath, form(fields, big))).status).toBe(413);
        expect((await upload(tokens.writer, `${BASE}/INCOMING/qci-unknown`, form(fields))).status).toBe(404);
    });

    test("delete checks the key of the owner type before the body validation and the owner lookup (Q12R CR-6)", async () => {
        const remove = (t: string, payload: Record<string, unknown>) =>
            app.request(`${BASE}/INCOMING/qci-unknown/qcat-unknown`, { method: "DELETE", headers: { Authorization: `Bearer ${t}`, "content-type": "application/json" }, body: JSON.stringify(payload) });
        const payload = { expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Salah" };
        // A writer of another owner type gets 403 before the body validation or the owner lookup.
        expect((await remove(tokens.issueWriter, payload)).status).toBe(403);
        expect((await remove(tokens.issueWriter, {})).status).toBe(403);
        // The holder of the owner key still reaches the body validation and the owner lookup.
        expect((await remove(tokens.writer, {})).status).toBe(422);
        expect((await remove(tokens.writer, payload)).status).toBe(404);
    });
});
