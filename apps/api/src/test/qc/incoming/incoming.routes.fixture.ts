import { QC_INCOMING_RECEIVE_PACKING_LIST_FILES_FIELD, QC_INCOMING_RECEIVE_PAYLOAD_FIELD, QC_INCOMING_RECEIVE_SJ_FILES_FIELD, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { createInput, fakeS3Storage, jakartaDate, LOCAL_PURCHASE_KEYS, pdfFile, QC_INCOMING_KEYS, SYSTEM_ACTOR, type QcContext } from "./incoming.fixture.js";

// Tokens and request senders of the Incoming route tests: incoming.routes, incoming.count.routes, and incoming.decision.routes.

export const BASE = "/api/app/qc/incoming";
/** One byte above the 2 MiB limit of a JSON write (S06). */
export const OVER_JSON_LIMIT = 2 * 1024 * 1024 + 1;

/** A staff token (not a system account) with exactly these permission keys. */
export const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });

export const routeTokens = async () => ({
    none: await token([]),
    readOnly: await token([PERMISSIONS.qc.incomingRead, ...LOCAL_PURCHASE_KEYS]),
    local: await token([...QC_INCOMING_KEYS, ...LOCAL_PURCHASE_KEYS]),
});

export const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
export const send = (t: string, method: string, path: string, payload: Record<string, unknown>) =>
    app.request(path, { method, headers: { ...auth(t), "content-type": "application/json" }, body: JSON.stringify(payload) });

/**
 * A LEGACY-style incoming. The route refuses creates after the receipt flow release (AB5), so the fixture goes through
 * the service, which stays for these documents (README BR12).
 */
export const legacyIncoming = async (input: ReturnType<typeof createInput>): Promise<{ data: ResponseQCIncomingDTO }> => {
    const { incoming } = await incomingService.create(input, SYSTEM_ACTOR);
    return { data: incoming };
};

// T26: the receive route is multipart (api.md → Receive request). Part `payload` holds the JSON fields; `files` are Packing List files. Without them the form has one file of each kind (BR24).
export const SJ_FIELDS = { sj_number: "SJ-ROUTE-01", sj_date: jakartaDate() };
export const receiveForm = (payload: Record<string, unknown>, files?: File[]): FormData => {
    // A test file that restored its own spies still stores its files without S3 (same as arrivalFiles).
    fakeS3Storage();
    const form = new FormData();
    form.append(QC_INCOMING_RECEIVE_PAYLOAD_FIELD, JSON.stringify({ ...SJ_FIELDS, ...payload }));
    if (!files) form.append(QC_INCOMING_RECEIVE_SJ_FILES_FIELD, pdfFile("sj.pdf", "sj"));
    for (const file of files ?? [pdfFile()]) form.append(QC_INCOMING_RECEIVE_PACKING_LIST_FILES_FIELD, file);
    return form;
};
export const sendReceive = (t: string, path: string, payload: Record<string, unknown>, files?: File[]) =>
    app.request(path, { method: "POST", headers: auth(t), body: receiveForm(payload, files) });

/** An incoming of 100 from the first PO item, received through the route and not counted yet. */
export const receivedIncoming = async (ctx: QcContext, t: string): Promise<ResponseQCIncomingDTO> => {
    const created = await legacyIncoming(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 100 }] }));
    const received = await sendReceive(t, `${BASE}/${created.data.slug}/receive`, {
        expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
        items: [{ po_item_slug: ctx.po.po_item_slugs[0], received_qty: 100 }],
    });
    return ((await received.json()) as { data: ResponseQCIncomingDTO }).data;
};
