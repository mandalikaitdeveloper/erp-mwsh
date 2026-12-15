import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { seedItemTrackingPo } from "../../purchase/tracking/tracking.fixture.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { cleanupDirectScenario } from "../incoming/incoming.direct.fixture.js";
import { fakeS3Storage, SYSTEM_ACTOR } from "../incoming/incoming.fixture.js";
import { countAllLots, receiveAtQc, seedItemQcContext, shipToQc } from "../qc-item.fixture.js";

// S4-2b/S4-2c QA1, QA2 (L558): AC58 and BR45 through app.request. A lot with a posted `Penyerahan` refuses the receive, count, and
// decision corrections with 409 QC_LOT_HANDED_OVER; after the reversal the decision correction passes.
// bun test --serial src/test/qc/penyerahan/penyerahan.handed-over.routes.test.ts
const PENYERAHAN = "/api/app/qc/penyerahan";
const INCOMING = "/api/app/qc/incoming";
const ALL_PERMS = getAllPermissions().map((permission) => permission.key);

fakeS3Storage();

let superToken = "";
beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS, is_system: true, email: "superadmin@test.local" });
});
beforeEach(cleanupDirectScenario);
afterEach(cleanupDirectScenario);

const send = (path: string, payload: unknown) =>
    app.request(path, { method: "POST", headers: { Authorization: `Bearer ${superToken}`, "content-type": "application/json" }, body: JSON.stringify(payload) });
type Json = { code?: string; data: { version: number } };
const json = async (response: Response) => (await response.json()) as Json;

/** One incoming of 3 units, received, counted, decided GOOD 3, and 1 unit handed over through a posted `Penyerahan`. */
const seedHandedOver = async () => {
    const ctx = await seedItemQcContext({ ordered: [3] });
    const created = await shipToQc(ctx, 3);
    await receiveAtQc(ctx, created.slug, [{ qty: 3 }]);
    const counted = await countAllLots(created.slug);
    const lot = counted.items![0]!.lots[0]!;
    await incomingService.recordDecisions(created.slug, {
        expected_version: counted.version, idempotency_key: crypto.randomUUID(),
        decision_items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, good_qty: 3, reject_qty: 0 }],
    }, SYSTEM_ACTOR);
    const lotRow = await prisma.qCLot.findUniqueOrThrow({ where: { slug: lot.slug } });
    const count = await prisma.qCCount.findFirstOrThrow({ where: { lot_id: lotRow.id } });
    const decision = await prisma.qCDecision.findFirstOrThrow({ where: { lot_id: lotRow.id } });
    const draft = await prisma.qCPenyerahan.findFirstOrThrow({ where: { incoming: { slug: created.slug }, status: "DRAFT" }, include: { lines: { orderBy: { id: "asc" } } } });
    const submitted = await send(`${PENYERAHAN}/${draft.slug}/submit`, {
        expected_version: draft.version, idempotency_key: crypto.randomUUID(), lines: [{ line_slug: draft.lines[0]!.slug, qty: 1 }],
    });
    expect(submitted.status).toBe(200);
    return { ctx, incomingSlug: created.slug, lotSlug: lot.slug, countSlug: count.slug, decisionSlug: decision.slug, penyerahanSlug: draft.slug, penyerahanVersion: (await json(submitted)).data.version };
};
type Seeded = Awaited<ReturnType<typeof seedHandedOver>>;

const lotState = async (slug: string) => {
    const lot = await prisma.qCLot.findUniqueOrThrow({ where: { slug } });
    return { good: Number(lot.good_qty), handed: Number(lot.handed_over_qty), version: lot.version };
};
const correct = async (s: Seeded, kind: "RECEIVE" | "COUNT" | "DECISION", sourceSlug: string) => {
    const incoming = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: s.incomingSlug }, select: { version: true } });
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: s.ctx.po.po_id }, select: { version: true } });
    return send(`${INCOMING}/${s.incomingSlug}/corrections`, {
        expected_version: incoming.version, expected_po_version: po.version, idempotency_key: crypto.randomUUID(),
        correction_kind: kind, source_event_slug: sourceSlug, reason: "Koreksi uji",
    });
};

describe("AC58, BR45 (route): a correction of a lot with a posted Penyerahan", () => {
    test("count correction and decision correction → 409 QC_LOT_HANDED_OVER; after the reversal the decision correction passes", async () => {
        const s = await seedHandedOver();
        const before = await lotState(s.lotSlug);

        const countRefused = await correct(s, "COUNT", s.countSlug);
        const decisionRefused = await correct(s, "DECISION", s.decisionSlug);

        expect(countRefused.status).toBe(409);
        expect((await json(countRefused)).code).toBe("QC_LOT_HANDED_OVER");
        expect(decisionRefused.status).toBe(409);
        expect((await json(decisionRefused)).code).toBe("QC_LOT_HANDED_OVER");
        expect(await lotState(s.lotSlug)).toEqual(before);

        const reversed = await send(`${PENYERAHAN}/${s.penyerahanSlug}/reverse`, { expected_version: s.penyerahanVersion, idempotency_key: crypto.randomUUID(), reason: "Salah serah" });
        expect(reversed.status).toBe(200);
        const passed = await correct(s, "DECISION", s.decisionSlug);

        expect(passed.status).toBe(201);
        expect(await lotState(s.lotSlug)).toMatchObject({ good: 0, handed: 0 });
    });

    test("BR45: a receive correction of a lot with handed_over_qty > 0 → 409 QC_LOT_HANDED_OVER and nothing changes", async () => {
        const s = await seedHandedOver();
        const before = await lotState(s.lotSlug);
        const movements = await prisma.itemStockMovement.count({ where: { item_id: s.ctx.po.item_ids[0]! } });

        const refused = await correct(s, "RECEIVE", s.lotSlug);

        expect(refused.status).toBe(409);
        expect((await json(refused)).code).toBe("QC_LOT_HANDED_OVER");
        expect(await lotState(s.lotSlug)).toEqual(before);
        expect(await prisma.itemStockMovement.count({ where: { item_id: s.ctx.po.item_ids[0]! } })).toBe(movements);
    });
});
