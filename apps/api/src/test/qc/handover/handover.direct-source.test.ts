import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as handoverService from "../../../modules/application/qc/handover/handover.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { cleanupQcIncoming, jakartaDate, SYSTEM_ACTOR } from "../incoming/incoming.fixture.js";
import { receiveRequest, seedDirectScenario } from "../incoming/incoming.direct.fixture.js";

// Part B (data.md → Postings per rule): a DIRECT lot is already GOOD at its destination, so Penyerahan RM refuses it.

beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

describe("Penyerahan RM refuses a DIRECT lot as a source (HANDOVER_SOURCE_DIRECT)", () => {
    test("a DIRECT lot refuses a handover draft with 422 HANDOVER_SOURCE_DIRECT and creates no document", async () => {
        const s = await seedDirectScenario();
        await incomingService.receive(s.incoming.slug, receiveRequest(s, [{ index: 0, qty: 60 }, { index: 1, qty: 50 }]), SYSTEM_ACTOR);
        const lot = await prisma.qCLot.findFirstOrThrow({ where: { incoming: { slug: s.incoming.slug }, rm_id: s.po.rm_ids[0]! }, select: { slug: true, version: true } });

        await expect(handoverService.create({
            source_warehouse_slug: s.qcWarehouse.slug,
            destination_warehouse_slug: s.gudangRmB.slug,
            occurred_on: jakartaDate(),
            idempotency_key: crypto.randomUUID(),
            items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, qty: 10 }],
        }, SYSTEM_ACTOR)).rejects.toMatchObject({
            statusCode: 422,
            code: "HANDOVER_SOURCE_DIRECT",
            message: "Lot ini sudah masuk gudang tujuan saat diterima; tidak perlu Penyerahan RM.",
        });
        expect(await prisma.qCHandover.count()).toBe(0);
    });
});
