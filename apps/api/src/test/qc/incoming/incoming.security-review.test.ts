import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import {
    QC_INCOMING_RECEIVE_PAYLOAD_FIELD,
    QC_INCOMING_RECEIVE_PACKING_LIST_FILES_FIELD,
    QC_INCOMING_RECEIVE_SJ_FILES_FIELD,
    type ResponseQCIncomingDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { countBody, countedAs, countItem, NO_WEIGHT } from "./incoming.count-body.fixture.js";
import {
    createInput,
    fakeS3Storage,
    jakartaDate,
    LOCAL_PURCHASE_KEYS,
    pdfFile,
    QC_INCOMING_KEYS,
} from "./incoming.fixture.js";
import { cleanupDirectScenario } from "./incoming.direct.fixture.js";
import { seedItemQcContext, shipToQc, unlinkFromShipment, type ItemQcContext } from "../qc-item.fixture.js";
import { receivedIncoming, send } from "./incoming.routes.fixture.js";

// bun run --cwd apps/api test src/test/qc/incoming/incoming.security-review.test.ts
// Be security review of po-arrival-document-open-po (2026-12-10): BE-SEC-01 (control characters in the activity log) and
// BE-SEC-03 (the 16 KiB payload cap counts bytes, not UTF-16 units). The receive route is multipart (T26).

const BASE = "/api/app/qc/incoming";
let localToken = "";
let ctx: ItemQcContext;

beforeAll(async () => {
    localToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", perms: [...QC_INCOMING_KEYS, ...LOCAL_PURCHASE_KEYS], is_system: false, email: "staff@test.local",
    });
});

beforeEach(async () => {
    await cleanupDirectScenario();
    // The shipment save stores its Surat Jalan file through the test fake, not the network.
    fakeS3Storage();
    ctx = await seedItemQcContext({ ordered: [100] });
});
afterEach(cleanupDirectScenario);

const receiveForm = (payloadText: string): FormData => {
    // The file store stays on the test fake, as in the other receive suites.
    fakeS3Storage();
    const form = new FormData();
    form.append(QC_INCOMING_RECEIVE_PAYLOAD_FIELD, payloadText);
    form.append(QC_INCOMING_RECEIVE_PACKING_LIST_FILES_FIELD, pdfFile());
    form.append(QC_INCOMING_RECEIVE_SJ_FILES_FIELD, pdfFile("sj.pdf", "sj"));
    return form;
};

const receivePayload = (sjNumber: string, versions: { incoming: number; po: number }) => ({
    delivery_note_number: sjNumber,
    delivery_note_date: jakartaDate(),
    expected_version: versions.incoming,
    expected_po_version: versions.po,
    idempotency_key: crypto.randomUUID(),
    received_on: jakartaDate(),
    items: [{ po_item_slug: ctx.po.po_item_slugs[0], received_qty: 60 }],
});

/** An arrival that waits for the receive with its shipment link cut, so the cancel is allowed (BR10). */
const awaitingUnlinked = async () => {
    const arrival = await shipToQc(ctx, 60);
    await unlinkFromShipment(arrival.slug);
    return arrival;
};

const activityRowsContaining = (text: string) =>
    prisma.loggingActivity.findMany({ where: { description: { contains: text } }, select: { description: true } });

describe("BE-SEC-01: user text in the activity log keeps no control character", () => {
    test("BE-SEC-01: a receive with a line break in the SJ number logs one line without the break", async () => {
        // The shipment save leaves out the SJ fields (BR1), so the receive stores the SJ data of its payload.
        const incoming = await shipToQc(ctx, 60, { delivery_note_number: null, delivery_note_date: null });
        const path = `${BASE}/${incoming.slug}/receive`;

        const res = await app.request(path, {
            method: "POST",
            headers: { Authorization: `Bearer ${localToken}` },
            body: receiveForm(JSON.stringify(receivePayload("SJ-LOG\nFORGED", { incoming: incoming.version, po: incoming.po.version }))),
        });

        expect(res.status).toBe(201);
        const rows = await activityRowsContaining("SJ SJ-LOGFORGED");
        expect(rows).toHaveLength(1);
        expect(rows[0]!.description.includes("\n")).toBe(false);
    });

    test("BE-SEC-01: a refused create with a line break in the SJ number logs one line without the break", async () => {
        const res = await app.request(BASE, {
            method: "POST",
            headers: { Authorization: `Bearer ${localToken}`, "content-type": "application/json" },
            body: JSON.stringify(createInput(ctx, { delivery_note_number: "SJ-REF\nFORGED" })),
        });

        expect(res.status).toBe(409);
        const rows = await activityRowsContaining("SJ SJ-REFFORGED");
        expect(rows).toHaveLength(1);
        expect(rows[0]!.description.includes("\n")).toBe(false);
    });

    // L139, C4 of the CODE review r1 of the automatic SJ number: every request text in the logs of this controller is one line.
    test("L139: a refused create with a line break in the PO slug logs one line without the break", async () => {
        const res = await app.request(BASE, {
            method: "POST",
            headers: { Authorization: `Bearer ${localToken}`, "content-type": "application/json" },
            body: JSON.stringify({ ...createInput(ctx, { delivery_note_number: "SJ-REF-PO" }), po_slug: "PO-REF\nFORGED" }),
        });

        expect(res.status).toBe(409);
        expect((await activityRowsContaining("SJ-REF-PO")).map((row) => row.description))
            .toEqual(["Refused QC Incoming create for PO PO-REFFORGED, SJ SJ-REF-PO: arrival starts from Tracking"]);
    });

    test("L139: a cancel with a multiline reason logs one line without the breaks", async () => {
        const incoming = await awaitingUnlinked();

        const res = await send(localToken, "POST", `${BASE}/${incoming.slug}/cancel`, {
            expected_version: incoming.version, idempotency_key: crypto.randomUUID(), reason: "Batal\r\nFORGED\tline",
        });

        expect(res.status).toBe(200);
        expect((await activityRowsContaining(`Cancelled QC Incoming ${incoming.incoming_number}`)).map((row) => row.description))
            .toEqual([`Cancelled QC Incoming ${incoming.incoming_number} (${incoming.slug}): BatalFORGEDline`]);
    });

    test("L139: a correction with a multiline reason logs one line without the breaks", async () => {
        const received = await receivedIncoming(ctx, localToken);
        const counted = await send(localToken, "POST", `${BASE}/${received.slug}/counts`, countBody(received, [countItem(received.items![0]!.lots[0]!, { ...countedAs(98), ...NO_WEIGHT })]));
        expect(counted.status).toBe(201);
        const countedBody = ((await counted.json()) as { data: ResponseQCIncomingDTO }).data;
        const sourceSlug = countedBody.items![0]!.lots[0]!.counts[0]!.slug;

        const res = await send(localToken, "POST", `${BASE}/${received.slug}/corrections`, {
            expected_version: countedBody.version, expected_po_version: countedBody.po.version, idempotency_key: crypto.randomUUID(),
            correction_kind: "COUNT", source_event_slug: sourceSlug, reason: "Salah\nhitung\r\tX",
        });

        expect(res.status).toBe(201);
        expect((await activityRowsContaining(`Corrected QC Incoming ${received.incoming_number}`)).map((row) => row.description))
            .toEqual([`Corrected QC Incoming ${received.incoming_number} (${received.slug}): COUNT ${sourceSlug} (SalahhitungX)`]);
    });

    // qc-full-inspection T11: the same rule for the reason of a cancel (S26, L139).
    test("a cancel with a line break in the reason logs one line without the break, and the stored reason keeps it", async () => {
        const incoming = await awaitingUnlinked();

        const res = await app.request(`${BASE}/${incoming.slug}/cancel`, {
            method: "POST",
            headers: { Authorization: `Bearer ${localToken}`, "content-type": "application/json" },
            body: JSON.stringify({ expected_version: incoming.version, idempotency_key: crypto.randomUUID(), reason: "Batal\nFORGED" }),
        });

        expect(res.status).toBe(200);
        const rows = await activityRowsContaining(`(${incoming.slug}): Batal`);
        expect(rows.map((row) => row.description.endsWith(": BatalFORGED"))).toEqual([true]);
        expect(await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: incoming.slug }, select: { cancel_reason: true } })).toEqual({ cancel_reason: "Batal\nFORGED" });
    });
});

describe("BE-SEC-03: the receive payload cap counts bytes (128 KiB)", () => {
    // The payload is valid JSON: 6 bytes of prefix, filler, and 2 bytes of suffix. A euro sign is 3 bytes, one UTF-16 unit.
    const euroPayload = (bytes: number) => {
        const filler = (bytes - 8) / 3;
        return `{"x":"${"€".repeat(filler)}"}`;
    };

    test("BE-SEC-03: a payload of 128 KiB + 3 bytes in multibyte characters is refused with 422", async () => {
        const payload = euroPayload(128 * 1024 + 3);
        expect(Buffer.byteLength(payload, "utf8")).toBe(128 * 1024 + 3);
        expect(payload.length).toBeLessThanOrEqual(128 * 1024);

        const res = await app.request(`${BASE}/qci-unknown-${crypto.randomUUID()}/receive`, {
            method: "POST",
            headers: { Authorization: `Bearer ${localToken}` },
            body: receiveForm(payload),
        });

        expect(res.status).toBe(422);
        expect(((await res.json()) as { message?: string }).message).toBe("Bagian payload terlalu besar (maksimal 128 KiB)");
    });

    test("BE-SEC-03: a payload of exactly 128 KiB in multibyte characters passes the size check", async () => {
        // "é" is 2 bytes: 8 bytes of prefix and suffix plus 65532 letters make exactly 128 KiB.
        const payload = `{"x":"${"é".repeat((128 * 1024 - 8) / 2)}"}`;
        expect(Buffer.byteLength(payload, "utf8")).toBe(128 * 1024);

        const res = await app.request(`${BASE}/qci-unknown-${crypto.randomUUID()}/receive`, {
            method: "POST",
            headers: { Authorization: `Bearer ${localToken}` },
            body: receiveForm(payload),
        });

        expect(((await res.json()) as { message?: string }).message).not.toBe("Bagian payload terlalu besar (maksimal 128 KiB)");
    });
});
