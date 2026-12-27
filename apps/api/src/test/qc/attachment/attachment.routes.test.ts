import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { ResponseQCAttachmentDownloadSchema, ResponseQCAttachmentSchema } from "@erp/shared/qc/attachment/attachment.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { DOCUMENT_FILE_MAX_BYTES } from "../../../lib/document-file.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as s3Lib from "../../../lib/s3.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { issueInput, LOCAL_PURCHASE_KEYS, SYSTEM_ACTOR, type IssueLot } from "../issue/issue.item.fixture.js";
import { cleanupPenyerahan } from "../penyerahan/penyerahan.fixture.js";
import { incomingVersion as versionOf, seedAwaiting, seedLot } from "./attachment.fixture.js";
import { cleanupTracking } from "../../purchase/tracking/tracking.fixture.js";
import { cleanupShipping, createShipmentDoc, SHIPPER, seedFinishedPo } from "../../purchase/tracking/tracking.shipping.fixture.js";

// Q12: every attachment route has a validator and a permission; the owner permission is checked in the service (item flow, back-merge T7b).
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
let lot: IssueLot;
beforeEach(async () => {
    await cleanupPenyerahan();
    lot = await seedLot();
});
afterEach(cleanupPenyerahan);

const PDF = new Uint8Array(Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n"));
const form = (fields: Record<string, string>, file: File | null = new File([PDF], "sj.pdf", { type: "application/pdf" })) => {
    const body = new FormData();
    for (const [key, value] of Object.entries(fields)) body.append(key, value);
    if (file) body.append("file", file);
    return body;
};
const upload = (t: string, path: string, body: FormData) => app.request(path, { method: "POST", headers: { Authorization: `Bearer ${t}` }, body });
const removeRequest = (t: string, path: string, payload: Record<string, unknown>) =>
    app.request(path, { method: "DELETE", headers: { Authorization: `Bearer ${t}`, "content-type": "application/json" }, body: JSON.stringify(payload) });
type ErrorBody = { code: string };

const uploadTyped = async (slug: string, documentType: string) => {
    const response = await upload(tokens.writer, `${BASE}/INCOMING/${slug}`, form({
        document_type: documentType, title: `Berkas ${documentType}`, expected_version: String(await versionOf(slug)), idempotency_key: crypto.randomUUID(),
    }));
    expect(response.status).toBe(201);
    return (await response.json() as { data: { slug: string; owner_version: number; document_type: string } }).data;
};

describe("QC attachment routes", () => {
    test("upload: 401, 403 for a reader or another owner type writer, 422 for a bad owner type or missing fields, 201 then 200", async () => {
        const version = await versionOf(lot.incoming_slug);
        const path = `${BASE}/INCOMING/${lot.incoming_slug}`;
        const fields = { document_type: "OTHER", title: "Foto SJ", expected_version: String(version), idempotency_key: crypto.randomUUID() };
        expect((await app.request(path, { method: "POST", body: form(fields) })).status).toBe(401);
        expect((await upload(tokens.none, path, form(fields))).status).toBe(403);
        expect((await upload(tokens.reader, path, form(fields))).status).toBe(403);
        expect((await upload(tokens.issueWriter, path, form(fields))).status).toBe(403);
        expect((await upload(tokens.writer, `${BASE}/LOT/${lot.incoming_slug}`, form(fields))).status).toBe(422);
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

        const remove = (t: string, payload: Record<string, unknown>) => removeRequest(t, `${path}/${created.data.slug}`, payload);
        expect((await remove(tokens.reader, { expected_version: created.data.owner_version, idempotency_key: crypto.randomUUID(), reason: "Salah" })).status).toBe(403);
        expect((await remove(tokens.writer, { expected_version: created.data.owner_version, idempotency_key: crypto.randomUUID() })).status).toBe(422);
        // This arrival is received, so the file stays (BR7, AC12).
        const refused = await remove(tokens.writer, { expected_version: created.data.owner_version, idempotency_key: crypto.randomUUID(), reason: "Salah unggah" });
        expect(refused.status).toBe(409);
        expect(((await refused.json()) as ErrorBody).code).toBe("QC_ATTACHMENT_LOCKED");
    });

    test("upload with a document type: 201 returns it; a missing or unknown type is 400; another owner type accepts only OTHER", async () => {
        const { slug } = await seedAwaiting();
        const path = `${BASE}/INCOMING/${slug}`;
        const base = async () => ({ title: "Surat Jalan", expected_version: String(await versionOf(slug)), idempotency_key: crypto.randomUUID() });

        const created = await upload(tokens.writer, path, form({ ...(await base()), document_type: "DELIVERY_NOTE" }));
        expect(created.status).toBe(201);
        expect(ResponseQCAttachmentSchema.parse((await created.json() as { data: unknown }).data).document_type).toBe("DELIVERY_NOTE");

        const missing = await upload(tokens.writer, path, form(await base()));
        expect(missing.status).toBe(400);
        expect(((await missing.json()) as ErrorBody).code).toBe("VALIDATION_ERROR");
        const unknown = await upload(tokens.writer, path, form({ ...(await base()), document_type: "INVOICE" }));
        expect(unknown.status).toBe(400);
        expect(((await unknown.json()) as ErrorBody).code).toBe("VALIDATION_ERROR");
        // The two files of the arrival and the one upload; the 400 requests stored nothing.
        expect(await prisma.qCAttachment.count({ where: { incoming: { slug } } })).toBe(3);

        // An ISSUE accepts OTHER, or no type, and refuses the Incoming types.
        const issue = (await issueService.create(await issueInput(lot, { type: "CONSUMPTION", qty: 1, condition: "HOLD" }), SYSTEM_ACTOR)).issue;
        const issuePath = `${BASE}/ISSUE/${issue.slug}`;
        const issueFields = { title: "Bukti sampel", expected_version: String(issue.version), idempotency_key: crypto.randomUUID() };
        const wrong = await upload(tokens.issueWriter, issuePath, form({ ...issueFields, document_type: "DELIVERY_NOTE" }));
        expect(wrong.status).toBe(400);
        expect(((await wrong.json()) as ErrorBody).code).toBe("VALIDATION_ERROR");
        const accepted = await upload(tokens.issueWriter, issuePath, form({ ...issueFields, document_type: "OTHER" }));
        expect(accepted.status).toBe(201);
        expect(((await accepted.json()) as { data: { document_type: string } }).data.document_type).toBe("OTHER");
    });

    test("delete: a second Surat Jalan file goes with 200 and an activity log; the last one is 400 QC_ARRIVAL_DOCUMENT_REQUIRED", async () => {
        // The Packing List goes first (a Surat Jalan file stays), then two Surat Jalan files remain: the first of the arrival and one upload.
        const { slug, deliveryNote, packingList } = await seedAwaiting();
        const second = await uploadTyped(slug, "DELIVERY_NOTE");
        const path = `${BASE}/INCOMING/${slug}`;
        const body = async () => ({ expected_version: await versionOf(slug), idempotency_key: crypto.randomUUID(), reason: "Salah unggah" });
        expect((await removeRequest(tokens.writer, `${path}/${packingList}`, await body())).status).toBe(200);

        const removed = await removeRequest(tokens.writer, `${path}/${second.slug}`, await body());
        expect(removed.status).toBe(200);
        expect(((await removed.json()) as { data: { deleted_at: string | null } }).data.deleted_at).not.toBeNull();
        expect(await prisma.loggingActivity.count({ where: { description: { contains: `QC attachment ${second.slug}` }, activity: "DELETE" } })).toBe(1);

        const last = await removeRequest(tokens.writer, `${path}/${deliveryNote}`, await body());
        expect(last.status).toBe(400);
        expect(((await last.json()) as ErrorBody).code).toBe("QC_ARRIVAL_DOCUMENT_REQUIRED");
        expect(await prisma.qCAttachment.count({ where: { incoming: { slug }, document_type: "DELIVERY_NOTE", deleted_at: null } })).toBe(1);
    });

    test("delete after the receive is 409 QC_ATTACHMENT_LOCKED and an upload to the received arrival still works (AC12, AC13)", async () => {
        const slug = lot.incoming_slug;
        const added = await uploadTyped(slug, "OTHER");
        const refused = await removeRequest(tokens.writer, `${BASE}/INCOMING/${slug}/${added.slug}`, { expected_version: await versionOf(slug), idempotency_key: crypto.randomUUID(), reason: "Salah" });
        expect(refused.status).toBe(409);
        expect(((await refused.json()) as ErrorBody).code).toBe("QC_ATTACHMENT_LOCKED");
        expect(await prisma.qCAttachment.count({ where: { incoming: { slug }, deleted_at: null } })).toBe(3);
    });

    test("upload and download check the key of the owner type before the body limit and the owner lookup (SEC-QC-04)", async () => {
        const big = new File([new Uint8Array(DOCUMENT_FILE_MAX_BYTES + 2 * 1024 * 1024)], "besar.pdf", { type: "application/pdf" });
        const fields = { title: "Besar", expected_version: "1", idempotency_key: crypto.randomUUID() };
        const incomingPath = `${BASE}/INCOMING/${lot.incoming_slug}`;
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

    test("download and delete without a token are 401 (CODE r1 F1)", async () => {
        const path = `${BASE}/INCOMING/${lot.incoming_slug}/qcat-unknown`;
        expect((await app.request(`${path}/download`)).status).toBe(401);
        const noToken = await app.request(path, { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Salah" }) });
        expect(noToken.status).toBe(401);
        // A malformed token is refused the same way.
        expect((await app.request(`${path}/download`, { headers: { Authorization: "Bearer not-a-token" } })).status).toBe(401);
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

describe("QC attachment download route: disposition query (BR11, AC20-AC23, AB5, AB6)", () => {
    const headerOf = () => presignSpy.mock.calls.at(-1)![2]!.contentDisposition as string;
    const seedFile = async () => {
        const slug = lot.incoming_slug;
        const response = await upload(tokens.writer, `${BASE}/INCOMING/${slug}`, form({
            document_type: "OTHER", title: "Foto SJ", expected_version: String(await versionOf(slug)), idempotency_key: crypto.randomUUID(),
        }, new File([PDF], "sj final.pdf", { type: "application/pdf" })));
        expect(response.status).toBe(201);
        presignSpy.mockClear();
        return `${BASE}/INCOMING/${slug}/${((await response.json()) as { data: { slug: string } }).data.slug}/download`;
    };
    const get = (t: string, url: string) => app.request(url, { headers: { Authorization: `Bearer ${t}` } });

    test("AC21: disposition=attachment gives 200 and signs an attachment disposition with the encoded file name", async () => {
        const url = await seedFile();
        const response = await get(tokens.reader, `${url}?disposition=attachment`);
        expect(response.status).toBe(200);
        expect(ResponseQCAttachmentDownloadSchema.safeParse(((await response.json()) as { data: unknown }).data).success).toBe(true);
        expect(headerOf()).toBe(`attachment; filename*=UTF-8''${encodeURIComponent("sj final.pdf")}`);
    });

    test("AC20: no query and disposition=inline keep the inline disposition", async () => {
        const url = await seedFile();
        expect((await get(tokens.reader, url)).status).toBe(200);
        expect(headerOf()).toStartWith("inline; filename*=UTF-8''");
        expect((await get(tokens.reader, `${url}?disposition=inline`)).status).toBe(200);
        expect(headerOf()).toStartWith("inline; filename*=UTF-8''");
    });

    test("AC22, AB5: disposition=download, a CR/LF value, an empty value, and an extra field give 422 VALIDATION_ERROR and sign nothing", async () => {
        const url = await seedFile();
        for (const query of ["disposition=download", "disposition=inline%0D%0ASet-Cookie:%20x=1", "disposition=", "disposition=attachment&x=1"]) {
            const response = await get(tokens.reader, `${url}?${query}`);
            expect([query, response.status]).toEqual([query, 422]);
            expect(((await response.json()) as ErrorBody).code).toBe("VALIDATION_ERROR");
        }
        expect(presignSpy).not.toHaveBeenCalled();
    });

    test("401 without a token and 403 without the owner key, also with a bad disposition (the permission check runs before the query validation)", async () => {
        const url = await seedFile();
        expect((await app.request(`${url}?disposition=attachment`)).status).toBe(401);
        expect((await get(tokens.none, `${url}?disposition=attachment`)).status).toBe(403);
        const issueReader = await token([PERMISSIONS.qc.issueRead, ...LOCAL_PURCHASE_KEYS]);
        expect((await get(issueReader, `${url}?disposition=download`)).status).toBe(403);
        expect(presignSpy).not.toHaveBeenCalled();
    });

    test("PU4 BR11: DELETE of the last Packing List of a shipment incoming answers 422 at documents and keeps the file", async () => {
        // The lot of beforeEach holds a shipment too. Its cleanup runs first, so the PO item cleanups of the two fixtures never meet a restricted row.
        await cleanupPenyerahan();
        const po = await seedFinishedPo({ quantities: [100], category: "LOCAL" });
        try {
            const { shipment } = await createShipmentDoc(po.po_slug, {
                idempotency_key: crypto.randomUUID(), transport_method: "SEA", items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: 60 }],
            } as Parameters<typeof createShipmentDoc>[1], SHIPPER);
            const slug = shipment.qc_incoming!.slug;
            const packingList = shipment.documents!.find((file) => file.document_type === "PACKING_LIST")!;

            const refused = await removeRequest(tokens.writer, `${BASE}/INCOMING/${slug}/${packingList.slug}`, {
                expected_version: await versionOf(slug), idempotency_key: crypto.randomUUID(), reason: "Salah unggah",
            });

            expect(refused.status).toBe(422);
            const body = await refused.json() as ErrorBody & { details: Array<{ path: string[] }> };
            expect(body.code).toBe("QC_ARRIVAL_DOCUMENT_REQUIRED");
            expect(body.details[0]!.path).toEqual(["documents"]);
            expect((await prisma.qCAttachment.findUniqueOrThrow({ where: { slug: packingList.slug }, select: { deleted_at: true } })).deleted_at).toBeNull();
        } finally {
            await cleanupTracking();
            await cleanupShipping();
        }
    });

    test("AC23, AB6: an ISSUE download without the owner read key is 403, also with a bad disposition", async () => {
        const path = `${BASE}/ISSUE/qc-unknown/qcat-unknown/download`;
        expect((await get(tokens.reader, `${path}?disposition=attachment`)).status).toBe(403);
        expect((await get(tokens.reader, `${path}?disposition=download`)).status).toBe(403);
    });
});
