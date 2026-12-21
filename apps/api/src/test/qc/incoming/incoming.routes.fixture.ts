import { QC_INCOMING_RECEIVE_PACKING_LIST_FILES_FIELD, QC_INCOMING_RECEIVE_PAYLOAD_FIELD, QC_INCOMING_RECEIVE_SJ_FILES_FIELD, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { shipToQc, type ItemQcContext } from "../qc-item.fixture.js";
import { fakeS3Storage, jakartaDate, LOCAL_PURCHASE_KEYS, pdfFile, QC_INCOMING_KEYS } from "./incoming.fixture.js";

// Tokens and request senders of the Incoming route tests: incoming.routes, incoming.count.routes, and incoming.decision.routes.
// An incoming exists only through the shipment save (`shipToQc`, BR28): the LEGACY create service is gone (S4-2b T20).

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

// T26: the receive route is multipart (api.md → Receive request). Part `payload` holds the JSON fields; `files` are Packing List files.
// Without them the form has one file of each kind (BR24). The default payload carries the delivery note number and date (BR15 names).
export const DELIVERY_NOTE_FIELDS = { delivery_note_number: "SJ-ROUTE-01", delivery_note_date: jakartaDate() };
export const receiveForm = (payload: Record<string, unknown>, files?: File[]): FormData => {
    // A test file that restored its own spies still stores its files without S3 (same as arrivalFiles).
    fakeS3Storage();
    const form = new FormData();
    form.append(QC_INCOMING_RECEIVE_PAYLOAD_FIELD, JSON.stringify({ ...DELIVERY_NOTE_FIELDS, ...payload }));
    if (!files) form.append(QC_INCOMING_RECEIVE_SJ_FILES_FIELD, pdfFile("sj.pdf", "sj"));
    for (const file of files ?? [pdfFile()]) form.append(QC_INCOMING_RECEIVE_PACKING_LIST_FILES_FIELD, file);
    return form;
};
export const sendReceive = (t: string, path: string, payload: Record<string, unknown>, files?: File[]) =>
    app.request(path, { method: "POST", headers: auth(t), body: receiveForm(payload, files) });

/** The receive payload of line 0 on the current versions of an incoming from `shipToQc`. */
export const receivePayload = (incoming: Pick<ResponseQCIncomingDTO, "version" | "po">, ctx: ItemQcContext, receivedQty: number, over: Record<string, unknown> = {}) => ({
    expected_version: incoming.version, expected_po_version: incoming.po.version, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
    items: [{ po_item_slug: ctx.po.po_item_slugs[0], received_qty: receivedQty }],
    ...over,
});

/** An incoming of 100 from the first PO item, received through the route and not counted yet. */
export const receivedIncoming = async (ctx: ItemQcContext, t: string): Promise<ResponseQCIncomingDTO> => {
    const shipped = await shipToQc(ctx, 100);
    const received = await sendReceive(t, `${BASE}/${shipped.slug}/receive`, receivePayload(shipped, ctx, 100));
    return ((await received.json()) as { data: ResponseQCIncomingDTO }).data;
};
