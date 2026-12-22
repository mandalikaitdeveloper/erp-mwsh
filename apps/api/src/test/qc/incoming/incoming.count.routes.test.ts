import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseQCIncomingSchema, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { seedItemQcContext, type ItemQcContext } from "../qc-item.fixture.js";
import { countBody, countedAs, countItem as bodyCountItem, MATCHES_SJ, NO_WEIGHT, type CountRow } from "./incoming.count-body.fixture.js";
import { LOCAL_PURCHASE_KEYS, QC_INCOMING_KEYS } from "./incoming.fixture.js";
import { cleanupItemIncoming } from "./incoming.item-cleanup.fixture.js";
import { auth, BASE, OVER_JSON_LIMIT, receivedIncoming, routeTokens, send, token } from "./incoming.routes.fixture.js";

// The count routes of an Incoming: POST /:slug/counts and the COUNT kind of POST /:slug/corrections, on items (T6f). The item unit of the
// fixture PO is not KG, so a count item carries no weights (BR16).
let tokens: Awaited<ReturnType<typeof routeTokens>>;
beforeAll(async () => {
    tokens = await routeTokens();
});
let ctx: ItemQcContext;
beforeEach(async () => {
    await cleanupItemIncoming();
    ctx = await seedItemQcContext({ ordered: [100] });
});
afterEach(cleanupItemIncoming);

const countItem = (lot: Parameters<typeof bodyCountItem>[0], row: CountRow) => bodyCountItem(lot, { ...row, ...NO_WEIGHT });

describe("POST /qc/incoming/:slug/counts and /corrections", () => {
    test("counts need qc:incoming:count and the category receive key; 201 then corrections need qc:incoming:correct", async () => {
        const received = await receivedIncoming(ctx, tokens.local);
        const lot = received.items![0]!.lots[0]!;
        const countPath = `${BASE}/${received.slug}/counts`;
        const request = countBody(received, [countItem(lot, countedAs(98, "Kurang 2"))]);
        const noCount = await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingReceive, ...LOCAL_PURCHASE_KEYS]);
        expect((await send(noCount, "POST", countPath, request)).status).toBe(403);
        expect((await send(tokens.local, "POST", countPath, { ...request, count_items: [{ ...request.count_items[0], opened_box_count: undefined }] })).status).toBe(422);
        // 0 of 1 box opened is below the formula.
        const tooFew = await send(tokens.local, "POST", countPath, { ...request, count_items: [{ ...request.count_items[0], opened_box_count: 0, weights: [] }] });
        expect(tooFew.status).toBe(422);
        expect(await tooFew.json()).toMatchObject({ code: "VALIDATION_ERROR", details: [{ path: ["count_items", 0, "opened_box_count"] }] });
        const counted = await send(tokens.local, "POST", countPath, request);
        expect(counted.status).toBe(201);
        const countedBody = (await counted.json()) as { data: ResponseQCIncomingDTO };
        expect(ResponseQCIncomingSchema.safeParse(countedBody.data).success).toBe(true);
        expect((await send(tokens.local, "POST", countPath, request)).status).toBe(200);

        const correctionPath = `${BASE}/${received.slug}/corrections`;
        const correctionBody = {
            expected_version: countedBody.data.version, expected_po_version: countedBody.data.po.version, idempotency_key: crypto.randomUUID(),
            correction_kind: "COUNT", source_event_slug: countedBody.data.items![0]!.lots[0]!.counts[0]!.slug, reason: "Salah hitung",
        };
        // BR15: a COUNT correction needs the count keys, not the correct key (the 403 cases are in the AC31 test).
        const correctWithoutCount = await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCorrect, ...LOCAL_PURCHASE_KEYS]);
        expect((await send(correctWithoutCount, "POST", correctionPath, correctionBody)).status).toBe(403);
        const noReceiveKey = await token([...QC_INCOMING_KEYS, PERMISSIONS.qc.categoryLocalRead, PERMISSIONS.purchase.localReverse]);
        expect((await send(noReceiveKey, "POST", correctionPath, correctionBody)).status).toBe(403);
        expect((await send(tokens.local, "POST", correctionPath, { ...correctionBody, expected_po_version: undefined })).status).toBe(422);
        expect((await send(tokens.local, "POST", correctionPath, { ...correctionBody, correction_kind: "OTHER" })).status).toBe(422);
        const corrected = await send(tokens.local, "POST", correctionPath, correctionBody);
        expect(corrected.status).toBe(201);
        expect(await prisma.loggingActivity.count({ where: { description: { contains: "Corrected QC Incoming" } } })).toBe(1);
    });

    test("AC24, AC27: a COUNT correction carries one replacement count; another shape gives 422 and a replay is stable", async () => {
        const received = await receivedIncoming(ctx, tokens.local);
        const lot = received.items![0]!.lots[0]!;
        const counted = await send(tokens.local, "POST", `${BASE}/${received.slug}/counts`, countBody(received, [countItem(lot, countedAs(98, "Kurang 2"))]));
        const countedBody = (await counted.json()) as { data: ResponseQCIncomingDTO };
        const countedLot = countedBody.data.items![0]!.lots[0]!;
        const path = `${BASE}/${received.slug}/corrections`;
        const body = {
            expected_version: countedBody.data.version, expected_po_version: countedBody.data.po.version, idempotency_key: crypto.randomUUID(),
            correction_kind: "COUNT", source_event_slug: countedLot.counts[0]!.slug, reason: "Salah hitung",
            count_items: [countItem(countedLot, countedAs(99, "Salah hitung"))],
        };

        const twoRows = await send(tokens.local, "POST", path, { ...body, count_items: [body.count_items[0], body.count_items[0]] });
        expect(twoRows.status).toBe(422);
        const withReceive = await send(tokens.local, "POST", path, { ...body, correction_kind: "RECEIVE" });
        expect(withReceive.status).toBe(422);
        expect(await prisma.qCCount.count({ where: { lot: { slug: lot.slug } } })).toBe(1);

        const corrected = await send(tokens.local, "POST", path, body);
        expect(corrected.status).toBe(201);
        const correctedBody = (await corrected.json()) as { data: ResponseQCIncomingDTO };
        expect(correctedBody.data.items![0]!.lots[0]).toMatchObject({ accepted_qty: 99 });
        expect(correctedBody.data.items![0]!.lots[0]!.counts).toHaveLength(2);
        expect((await send(tokens.local, "POST", path, body)).status).toBe(200);
        const conflict = await send(tokens.local, "POST", path, { ...body, count_items: [{ ...body.count_items[0], over_receipt_reason: "Alasan lain" }] });
        expect(conflict.status).toBe(409);
        expect(await conflict.json()).toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    });

    test("AC31, BR15: a COUNT correction needs the count keys; RECEIVE and DECISION corrections keep the correct key", async () => {
        const received = await receivedIncoming(ctx, tokens.local);
        const lot = received.items![0]!.lots[0]!;
        const counted = await send(tokens.local, "POST", `${BASE}/${received.slug}/counts`, countBody(received, [countItem(lot, countedAs(98, "Kurang 2"))]));
        const countedBody = (await counted.json()) as { data: ResponseQCIncomingDTO };
        const countedLot = countedBody.data.items![0]!.lots[0]!;
        const path = `${BASE}/${received.slug}/corrections`;
        const base = { expected_version: countedBody.data.version, expected_po_version: countedBody.data.po.version, reason: "Salah hitung" };
        const countCorrection = () => ({
            ...base, idempotency_key: crypto.randomUUID(), correction_kind: "COUNT", source_event_slug: countedLot.counts[0]!.slug,
            count_items: [countItem(countedLot, countedAs(99, "Salah hitung"))],
        });
        const otherBody = (kind: "RECEIVE" | "DECISION") => ({ ...base, idempotency_key: crypto.randomUUID(), correction_kind: kind, source_event_slug: countedLot.slug });
        const holder = (keys: string[]) => token(keys);

        // 401 stays.
        expect((await app.request(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(countCorrection()) })).status).toBe(401);
        // A COUNT correction without the count key is 403, even with the correct and reverse keys.
        const correctOnly = await holder([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCorrect, ...LOCAL_PURCHASE_KEYS]);
        expect((await send(correctOnly, "POST", path, countCorrection())).status).toBe(403);
        // The count key without the category receive key is 403.
        const noReceive = await holder([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCount, PERMISSIONS.qc.categoryLocalRead, PERMISSIONS.purchase.localReverse]);
        expect((await send(noReceive, "POST", path, countCorrection())).status).toBe(403);
        // RECEIVE and DECISION corrections without the correct key are 403, even with the count keys.
        const countOnly = await holder([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCount, ...LOCAL_PURCHASE_KEYS]);
        expect((await send(countOnly, "POST", path, otherBody("RECEIVE"))).status).toBe(403);
        expect((await send(countOnly, "POST", path, otherBody("DECISION"))).status).toBe(403);
        expect(await prisma.qCCount.count({ where: { lot: { slug: lot.slug } } })).toBe(1);

        // The count key and the category receive key are enough: no correct key, no reverse key.
        const countHolder = await holder([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCount, PERMISSIONS.qc.categoryLocalRead, PERMISSIONS.purchase.localReceive]);
        const corrected = await send(countHolder, "POST", path, countCorrection());
        expect(corrected.status).toBe(201);
        expect(await prisma.qCCount.count({ where: { lot: { slug: lot.slug } } })).toBe(2);
    });

    test("401 for a count without a token and with a malformed Bearer token", async () => {
        const received = await receivedIncoming(ctx, tokens.local);
        const lot = received.items![0]!.lots[0]!;
        const countPath = `${BASE}/${received.slug}/counts`;
        const body = JSON.stringify(countBody(received, [countItem(lot, MATCHES_SJ)]));

        expect((await app.request(countPath, { method: "POST", headers: { "content-type": "application/json" }, body })).status).toBe(401);
        expect((await app.request(countPath, { method: "POST", headers: { Authorization: "Bearer not-a-token", "content-type": "application/json" }, body })).status).toBe(401);
        expect(await prisma.qCCount.count({ where: { lot: { slug: lot.slug } } })).toBe(0);
    });

    test("a count equal to Jumlah diterima is 201 with delta 0 and no reason stored", async () => {
        const received = await receivedIncoming(ctx, tokens.local);
        const lot = received.items![0]!.lots[0]!;

        const counted = await send(tokens.local, "POST", `${BASE}/${received.slug}/counts`, countBody(received, [countItem(lot, countedAs(100))]));

        expect(counted.status).toBe(201);
        const body = (await counted.json()) as { data: ResponseQCIncomingDTO };
        expect(body.data.items![0]!.lots[0]!.counts[0]).toMatchObject({ delta_qty: 0, reason: null });
    });

    test("AC9, BR8: findings for 4 of 3 opened boxes give 422 at the opened boxes; 2 of 3 are counted", async () => {
        const received = await receivedIncoming(ctx, tokens.local);
        const lot = received.items![0]!.lots[0]!;
        // A typed finding needs a lot that is not weighed (BR16): the item unit of the fixture PO is not KG.
        const withFindings = (box_count: number) => ({
            ...countBody(received, [countItem(lot, countedAs(100))]),
            count_items: [{
                lot_slug: lot.slug, expected_lot_version: lot.version, outcome: "RELEASED", box_lines: [{ box_content_qty: 25, box_count: 4, has_remainder_box: false }],
                opened_box_count: 3, findings: [{ line_position: 1, box_count, content_qty: 24 }],
            }],
        });

        const refused = await send(tokens.local, "POST", `${BASE}/${received.slug}/counts`, withFindings(4));
        expect(refused.status).toBe(422);
        expect(((await refused.json()) as { details: Array<{ path: unknown }> }).details.map((issue) => issue.path)).toEqual([["count_items", 0, "opened_box_count"]]);
        expect(await prisma.qCCount.count({ where: { lot: { slug: lot.slug } } })).toBe(0);

        const counted = await send(tokens.local, "POST", `${BASE}/${received.slug}/counts`, withFindings(2));
        expect(counted.status).toBe(201);
        expect(((await counted.json()) as { data: ResponseQCIncomingDTO }).data.items![0]!.lots[0]!.counts[0]).toMatchObject({ actual_qty: 98, delta_qty: -2 });
    });

    test("AC12, AB1: a typed result or two lots in the body give 422 and store nothing", async () => {
        const received = await receivedIncoming(ctx, tokens.local);
        const lot = received.items![0]!.lots[0]!;
        const line = { box_content_qty: 25, box_count: 4, has_remainder_box: false };
        const valid = { ...countItem(lot, countedAs(100)), box_lines: [line] };
        const refused: Array<[string, Record<string, unknown>[]]> = [
            ["typed quantity", [{ ...valid, actual_qty: 100 }]],
            ["Sesuai SJ", [{ ...valid, matches_delivery_note: true }]],
            ["typed difference", [{ ...valid, difference_qty: 0 }]],
            ["typed reason of a difference", [{ ...valid, reason: "Kurang 2" }]],
            ["typed reason of too few opened boxes", [{ ...valid, opened_box_reason: "Forklift rusak" }]],
            ["typed minimum", [{ ...valid, minimum_opened_box_count: 0 }]],
            ["normal boxes", [{ ...valid, box_lines: [{ ...line, normal_box_count: 4 }] }]],
            ["contents of the box sisa", [{ ...valid, box_lines: [{ ...line, remainder_qty: 5 }] }]],
            ["T of a weighed box", [{ ...valid, opened_box_count: 1, weights: [{ line_position: 1, weight_qty: 25, is_remainder_box: false, tolerance_qty: 1 }] }]],
            ["two lots", [valid, valid]],
        ];

        const statuses = await Promise.all(refused.map(async ([name, count_items]) => {
            const body = { ...countBody(received, [countItem(lot, countedAs(100))]), count_items };
            return [name, (await send(tokens.local, "POST", `${BASE}/${received.slug}/counts`, body)).status];
        }));

        expect(statuses).toEqual(refused.map(([name]) => [name, 422]));
        expect(await prisma.qCCount.count({ where: { lot: { slug: lot.slug } } })).toBe(0);
    });

    test("AB1: a second count on a counted lot with fresh versions is 409 QC_LOT_ALREADY_COUNTED and changes nothing", async () => {
        const received = await receivedIncoming(ctx, tokens.local);
        const lot = received.items![0]!.lots[0]!;
        const countPath = `${BASE}/${received.slug}/counts`;
        const first = await send(tokens.local, "POST", countPath, countBody(received, [countItem(lot, countedAs(98, "Kurang 2"))]));
        expect(first.status).toBe(201);
        const fresh = (await first.json()) as { data: ResponseQCIncomingDTO };
        const before = await prisma.qCLot.findUniqueOrThrow({ where: { slug: lot.slug }, select: { hold_qty: true, accepted_qty: true, version: true } });

        const second = await send(tokens.local, "POST", countPath, countBody(fresh.data, [countItem(fresh.data.items![0]!.lots[0]!, countedAs(97, "Hitung ulang"))]));

        expect(second.status).toBe(409);
        expect(((await second.json()) as { code: string }).code).toBe("QC_LOT_ALREADY_COUNTED");
        expect(await prisma.qCLot.findUniqueOrThrow({ where: { slug: lot.slug }, select: { hold_qty: true, accepted_qty: true, version: true } })).toEqual(before);
        expect(await prisma.qCCount.count({ where: { lot: { slug: lot.slug } } })).toBe(1);
    });

    test("(Q12R CR-5) the list row of a counted Incoming parses and keeps the summary without the detail sections", async () => {
        const received = await receivedIncoming(ctx, tokens.local);
        const lot = received.items![0]!.lots[0]!;
        expect((await send(tokens.local, "POST", `${BASE}/${received.slug}/counts`, countBody(received, [countItem(lot, countedAs(98, "Kurang 2"))]))).status).toBe(201);
        const list = await app.request(`${BASE}?po_slug=${ctx.po.po_slug}`, { headers: auth(tokens.readOnly) });
        expect(list.status).toBe(200);
        const [row] = ((await list.json()) as { data: { items: unknown[] } }).data.items;
        const parsed = ResponseQCIncomingSchema.parse(row);
        expect(parsed).toMatchObject({ slug: received.slug, status: "QUALITY_CHECK", po: { status: "PARTIALLY_RECEIVED" } });
        expect(parsed.summary).toMatchObject({
            received_qty: 100, accepted_qty: 98, count_adjustment_qty: -2, hold_qty: 98, supplier_open_qty: 2, lot_count: 1, counted_lot_count: 1,
        });
        expect([parsed.items, parsed.timeline, parsed.attachments]).toEqual([undefined, undefined, undefined]);
    });

    test("a count returns 403 without the category read key (code-be r1 F3)", async () => {
        const received = await receivedIncoming(ctx, tokens.local);
        const lot = received.items![0]!.lots[0]!;
        const noCategoryRead = await token([...QC_INCOMING_KEYS, PERMISSIONS.purchase.localReceive, PERMISSIONS.purchase.localReverse]);

        const refused = await send(noCategoryRead, "POST", `${BASE}/${received.slug}/counts`, countBody(received, [countItem(lot, countedAs(98, "Kurang 2"))]));

        expect(refused.status).toBe(403);
        expect(await prisma.qCCount.count({ where: { lot: { slug: lot.slug } } })).toBe(0);
    });

    test("T50.3 a count with a body above 2 MiB answers 413 PAYLOAD_TOO_LARGE before the validation (S06)", async () => {
        const res = await send(tokens.local, "POST", `${BASE}/qci-unknown/counts`, { notes: "x".repeat(OVER_JSON_LIMIT) });

        expect(res.status).toBe(413);
        expect(((await res.json()) as { code?: string }).code).toBe("PAYLOAD_TOO_LARGE");
    });
});
