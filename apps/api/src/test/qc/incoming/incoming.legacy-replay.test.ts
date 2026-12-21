import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { attachReceiveDocuments } from "../qc.fixture.js";
import { seedItemQcContext, shipToQc } from "../qc-item.fixture.js";
import { countBody, countedAs, countItem, MATCHES_SJ, NO_WEIGHT } from "./incoming.count-body.fixture.js";
import { cleanupItemIncoming } from "./incoming.item-cleanup.fixture.js";
import { recordSplit, splitBody } from "./incoming.split-decision.fixture.js";
import { jakartaDate, SYSTEM_ACTOR } from "./incoming.fixture.js";

// S11 over the release of the count by boxes and of the quality decision: the first result of a request is stored before the release, its answer is
// lost, and the client sends the same request again after the release. The stored result has no fields of these releases.
// The incoming comes from the shipment save (`shipToQc`): the LEGACY create service is gone (S4-2b T20).
beforeEach(cleanupItemIncoming);
afterEach(cleanupItemIncoming);

type Incoming = Awaited<ReturnType<typeof incomingService.receive>>["incoming"];
const lotOf = (incoming: Incoming) => incoming.items![0]!.lots[0]!;

const COUNT_FIELDS = ["opened_box_count", "minimum_opened_box_count", "opened_box_reason", "over_receipt_reason", "note", "box_lines"];
const LOT_FIELDS = ["surplus_remainder_qty", "quality_status", "stock_place", "available_qty", "handed_over_qty", "total_box_count", "packing_lines"];
const DECISION_FIELDS = ["result", "defects", "sample_defect_qty", "recommendation", "deviation_reason", "sample_decision_slug", "ba_number", "held_qty", "ba_files", "samples"];

/** Removes every response field of this release from a stored result. */
const withoutNewFields = (value: Prisma.JsonValue): Prisma.JsonValue => {
    if (Array.isArray(value)) return value.map(withoutNewFields);
    if (value === null || typeof value !== "object") return value;
    const isCount = "delta_qty" in value && "expected_qty" in value;
    const isDecision = "good_qty" in value && "occurred_on" in value;
    return Object.fromEntries(Object.entries(value)
        .filter(([key]) => !LOT_FIELDS.includes(key) && !(isCount && COUNT_FIELDS.includes(key)) && !(isDecision && DECISION_FIELDS.includes(key)))
        .map(([key, child]) => [key, withoutNewFields(child ?? null)]));
};

/** Rewrites the stored first result of one key to its shape from before the release. `reason` is the typed reason of its count. */
const makeLegacy = async (key: string, reason?: string): Promise<void> => {
    const event = await prisma.qCAuditEvent.findFirstOrThrow({ where: { idempotency_key: key } });
    const legacy = withoutNewFields(event.payload);
    const text = JSON.stringify(legacy);
    for (const field of ["surplus_remainder_qty", "stock_place", "sample_defect_qty"]) expect(text).not.toContain(field);
    expect(text).not.toContain("box_lines");
    const payload = reason === undefined ? legacy : JSON.parse(text.replaceAll('"reason":null', `"reason":${JSON.stringify(reason)}`)) as Prisma.JsonValue;
    await prisma.qCAuditEvent.update({ where: { id: event.id }, data: { payload: payload as Prisma.InputJsonValue } });
};

const arrived = async (): Promise<{ slug: string; receive: Parameters<typeof incomingService.receive>[1] }> => {
    const ctx = await seedItemQcContext({ ordered: [100] });
    const item = ctx.po.po_item_slugs[0]!;
    const created = await shipToQc(ctx, 30);
    // A result from before these releases has the COUNT rule: its lot is in Gudang QC. The shipment save makes a DIRECT incoming; its own test is below.
    await prisma.qCIncoming.update({ where: { slug: created.slug }, data: { coverage_rule: "COUNT" } });
    const incoming = await incomingService.detail(created.slug, SYSTEM_ACTOR);
    // The shipment save stores the Surat Jalan file; the receive also needs a Packing List file (BR24).
    await attachReceiveDocuments(incoming.slug, ["PACKING_LIST"]);
    return { slug: incoming.slug, receive: {
        expected_version: incoming.version, expected_po_version: incoming.po.version, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
        items: [{ po_item_slug: item, received_qty: 30 }],
    } };
};

const counted = async (): Promise<Incoming> => {
    const { slug, receive } = await arrived();
    const { incoming } = await incomingService.receive(slug, receive, SYSTEM_ACTOR);
    return (await incomingService.recordCounts(slug, countBody(incoming, [countItem(lotOf(incoming), { ...countedAs(27), ...NO_WEIGHT })]), SYSTEM_ACTOR)).incoming;
};

describe("replay of a result from before the count by boxes and the quality decision (S11, BR43)", () => {
    test("Terima Fisik returns its first result and posts nothing again", async () => {
        const { slug, receive } = await arrived();
        const first = await incomingService.receive(slug, receive, SYSTEM_ACTOR);
        await makeLegacy(receive.idempotency_key);

        const retry = await incomingService.receive(slug, receive, SYSTEM_ACTOR);

        expect(retry.replayed).toBe(true);
        expect(lotOf(retry.incoming)).toEqual({ ...lotOf(first.incoming), surplus_remainder_qty: 0 });
        expect(await prisma.qCLot.count({ where: { incoming: { slug } } })).toBe(1);
    });

    test("a decision returns its first result, and the count shows no lines and its typed reason as the note", async () => {
        const incoming = await counted();
        const body = splitBody(incoming, lotOf(incoming), { good: 27, reject: 0 });
        await recordSplit(incoming.slug, body, SYSTEM_ACTOR);
        await makeLegacy(body.idempotency_key, "Kurang 3");

        const retry = await recordSplit(incoming.slug, body, SYSTEM_ACTOR);

        expect(retry.replayed).toBe(true);
        // The old release had no HOLD decision, no cacat, and no status; the stock follows the rule of the migration.
        expect(lotOf(retry.incoming)).toMatchObject({
            quality_status: null, stock_place: "QC_WAREHOUSE", available_qty: 0, handed_over_qty: 0, total_box_count: null,
            decisions: [{ good_qty: 27, result: "DECIDED", defects: [], sample_defect_qty: null, recommendation: null, ba_number: null, held_qty: null, ba_files: [], samples: [] }],
        });
        expect(lotOf(retry.incoming)).toMatchObject({ good_qty: 27, counts: [{ actual_qty: 27, reason: "Kurang 3", note: "Kurang 3", box_lines: [], opened_box_count: null, minimum_opened_box_count: null }] });
        expect(await prisma.qCDecision.count({ where: { lot: { slug: lotOf(incoming).slug } } })).toBe(1);
    });

    test("the stock of a DIRECT result is at its destination, as in the migration", async () => {
        const { slug, receive } = await arrived();
        await incomingService.receive(slug, receive, SYSTEM_ACTOR);
        await makeLegacy(receive.idempotency_key);
        const event = await prisma.qCAuditEvent.findFirstOrThrow({ where: { idempotency_key: receive.idempotency_key } });
        const payload = JSON.parse(JSON.stringify(event.payload).replace(/"coverage_rule":"[A-Z]+"/, '"coverage_rule":"DIRECT"')) as Prisma.InputJsonValue;
        await prisma.qCAuditEvent.update({ where: { id: event.id }, data: { payload } });

        expect(lotOf((await incomingService.receive(slug, receive, SYSTEM_ACTOR)).incoming).stock_place).toBe("DESTINATION");
    });

    test("a Koreksi Hitung without a replacement returns its first result", async () => {
        const incoming = await counted();
        const correction = {
            expected_version: incoming.version, expected_po_version: incoming.po.version, idempotency_key: crypto.randomUUID(),
            correction_kind: "COUNT" as const, source_event_slug: lotOf(incoming).counts[0]!.slug, reason: "Salah hitung",
        };
        await incomingService.correct(incoming.slug, correction, SYSTEM_ACTOR);
        await makeLegacy(correction.idempotency_key);

        const retry = await incomingService.correct(incoming.slug, correction, SYSTEM_ACTOR);

        expect(retry.replayed).toBe(true);
        expect(lotOf(retry.incoming)).toMatchObject({ accepted_qty: 30, counts: [{ reversed: true, note: null, box_lines: [] }] });
    });

    test("a result of this release returns unchanged", async () => {
        const { slug, receive } = await arrived();
        const { incoming } = await incomingService.receive(slug, receive, SYSTEM_ACTOR);
        const body = countBody(incoming, [countItem(lotOf(incoming), { ...MATCHES_SJ, ...NO_WEIGHT })]);
        const first = await incomingService.recordCounts(slug, body, SYSTEM_ACTOR);

        expect(await incomingService.recordCounts(slug, body, SYSTEM_ACTOR)).toEqual({ incoming: first.incoming, replayed: true });
    });
});
