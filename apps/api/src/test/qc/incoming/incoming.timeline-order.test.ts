import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { seedItemQcContext, shipToQc } from "../qc-item.fixture.js";
import { cleanupDirectScenario } from "./incoming.direct.fixture.js";
import { SYSTEM_ACTOR } from "./incoming.fixture.js";

// S12e (release BR29, AC46): events of one incoming with the same `created_at` follow the arrival flow (the creation
// event first), whatever their random ids say. The fixture gives the tie-break order opposite to the flow (L481).
beforeEach(cleanupDirectScenario);
afterEach(cleanupDirectScenario);

describe("S12e BR29: QC incoming timeline order", () => {
    test("AC46: INCOMING_CREATED shows before ATTACHMENT_ADDED of the same time, also when the attachment id sorts first", async () => {
        const ctx = await seedItemQcContext({ ordered: [100] });
        const incoming = await shipToQc(ctx, 60);
        const row = await prisma.qCIncoming.findFirstOrThrow({ where: { slug: incoming.slug }, select: { id: true } });
        const sameTime = new Date("2026-12-19T03:00:00.000Z");
        // The shipment save stores two files (Surat Jalan and Packing List), so two attachment events exist: the first one gets the low id.
        const attachments = await prisma.qCAuditEvent.findMany({ where: { incoming_id: row.id, event_type: "ATTACHMENT_ADDED" }, orderBy: { id: "asc" } });
        await prisma.qCAuditEvent.update({ where: { id: attachments[0]!.id }, data: { id: "00000000-0000-4000-8000-000000000001", created_at: sameTime } });
        for (const [index, event] of attachments.slice(1).entries()) {
            await prisma.qCAuditEvent.update({ where: { id: event.id }, data: { id: `00000000-0000-4000-8000-00000000000${index + 2}`, created_at: sameTime } });
        }
        await prisma.qCAuditEvent.updateMany({ where: { incoming_id: row.id, event_type: "INCOMING_CREATED" }, data: { id: "ffffffff-ffff-4fff-bfff-ffffffffffff", created_at: sameTime } });

        const detail = await incomingService.detail(incoming.slug, SYSTEM_ACTOR);

        expect(detail.timeline?.map((event) => event.event_type)).toEqual(["INCOMING_CREATED", ...attachments.map(() => "ATTACHMENT_ADDED" as const)]);
    });

    test("events at different times keep the time order", async () => {
        const ctx = await seedItemQcContext({ ordered: [100] });
        const incoming = await shipToQc(ctx, 60);
        const row = await prisma.qCIncoming.findFirstOrThrow({ where: { slug: incoming.slug }, select: { id: true } });
        await prisma.qCAuditEvent.updateMany({ where: { incoming_id: row.id, event_type: "ATTACHMENT_ADDED" }, data: { created_at: new Date("2026-12-19T03:00:00.000Z") } });
        await prisma.qCAuditEvent.updateMany({ where: { incoming_id: row.id, event_type: "INCOMING_CREATED" }, data: { created_at: new Date("2026-12-19T03:00:01.000Z") } });

        const detail = await incomingService.detail(incoming.slug, SYSTEM_ACTOR);

        const attachmentCount = await prisma.qCAuditEvent.count({ where: { incoming_id: row.id, event_type: "ATTACHMENT_ADDED" } });
        expect(attachmentCount).toBeGreaterThan(0);
        expect(detail.timeline?.map((event) => event.event_type)).toEqual([...Array.from({ length: attachmentCount }, () => "ATTACHMENT_ADDED" as const), "INCOMING_CREATED"]);
    });
});
