import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, setSystemTime, spyOn, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import * as ledger from "../../../../lib/item-stock-ledger.js";
import * as s3Lib from "../../../../lib/s3.js";
import * as attachmentShared from "../../../../modules/application/warehouse/item-stock/condition/condition-attachment.shared.js";
import { create, reverse, uploadAttachment } from "../../../../modules/application/warehouse/item-stock/condition/condition.service.js";
import * as stockRead from "../../../../modules/application/warehouse/item-stock/stock/stock-read.shared.js";
import {
    GFG_SLUG,
    PDF_BYTES,
    REJECT_ACTOR,
    REVERSAL_NOW,
    attachmentFile,
    attachmentsOf,
    balanceQty,
    cleanupRejects,
    documentIdOf,
    documentsOf,
    newRejectFixture,
    postNovemberReject,
    rejectBody,
    reverseBody,
    seedAttachmentRows,
    settle,
    type RejectFixture,
} from "./condition.fixture.js";

// S11 replay of an identical request that commits while the request runs. A request reads its replay first, then runs its
// stock or cap pre-check. An identical request that commits between those two steps must answer the first result (api.md →
// Behavior rules, "a concurrent identical request resolves to the winner"), not the pre-check error. The winner is started from
// inside a spy, so the commit lands at the exact point (L389). Each case first fails on the current code.

const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
let fixture: RejectFixture;

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    fixture = await newRejectFixture();
});

afterAll(async () => {
    await cleanupRejects();
});

describe("FG reject replay of a request that commits during its pre-check (S11)", () => {
    test("create: an identical reject that commits before the stock pre-check answers the first document, replayed", async () => {
        // GOOD is 10. The winner takes 6, so the loser's stock pre-check would see 4 and refuse 6, unless it answers the replay.
        const body = rejectBody(fixture, { qty: 6 });
        const real = ledger.assertItemStockCovers;
        let armed = true;
        let first: Awaited<ReturnType<typeof create>> | undefined;
        const spy = spyOn(ledger, "assertItemStockCovers").mockImplementation(async (...args: Parameters<typeof real>) => {
            if (armed) {
                armed = false;
                first = await create(body, REJECT_ACTOR);
            }
            return real(...args);
        });
        let second;
        try {
            second = await settle(create(body, REJECT_ACTOR));
        } finally {
            spy.mockRestore();
        }

        expect(first?.replayed).toBe(false);
        expect(second).toMatchObject({ ok: true, value: { replayed: true, document: { slug: first!.document.slug } } });
        expect(await documentsOf(fixture.fgId)).toHaveLength(1);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(4);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(6);
    });

    test("reverse: an identical reverse that commits before the document pre-check answers the first reversal, replayed", async () => {
        const original = await postNovemberReject(fixture, 4);
        setSystemTime(REVERSAL_NOW);
        const body = reverseBody({ expected_version: 1 });
        // The first statement of the reverse pre-check is the read-only snapshot. The winner commits before that statement.
        const real = stockRead.beginItemStockRead;
        let armed = true;
        let first: Awaited<ReturnType<typeof reverse>> | undefined;
        const spy = spyOn(stockRead, "beginItemStockRead").mockImplementation(async (...args: Parameters<typeof real>) => {
            if (armed) {
                armed = false;
                first = await reverse(original.slug, body, REJECT_ACTOR);
            }
            return real(...args);
        });
        let second;
        try {
            second = await settle(reverse(original.slug, body, REJECT_ACTOR));
        } finally {
            spy.mockRestore();
        }

        expect(first?.replayed).toBe(false);
        expect(second).toMatchObject({ ok: true, value: { replayed: true, document: { slug: first!.document.slug } } });
        const reversals = await prisma.itemStockConditionDocument.findMany({ where: { reversal_of_id: original.id } });
        expect(reversals).toHaveLength(1);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(0);
    });

    test("attachment: an identical upload that commits before the cap pre-check answers the first attachment, replayed, with no second object", async () => {
        // 29 files stand on the document. The winner makes 30, so the loser's cap pre-check would refuse 31 unless it answers the replay.
        const created = await create(rejectBody(fixture, { qty: 1 }), REJECT_ACTOR);
        const documentId = await documentIdOf(created.document.slug);
        await seedAttachmentRows(documentId, 29);
        const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
        const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
        // A spy that another test file left on the same module keeps its calls; count only the calls of this test.
        putSpy.mockClear();
        deleteSpy.mockClear();
        const input = { title: "Surat jalan", idempotency_key: randomUUID() };
        const file = attachmentFile("surat.pdf", PDF_BYTES, "application/pdf");

        // The loser's first replay lookup runs before the checks; its second lookup runs before the cap pre-check. The winner
        // commits between those two lookups, which is the second call of the spy.
        const real = attachmentShared.findRejectAttachmentReplay;
        let calls = 0;
        let first: Awaited<ReturnType<typeof uploadAttachment>> | undefined;
        const replaySpy = spyOn(attachmentShared, "findRejectAttachmentReplay").mockImplementation(async (...args: Parameters<typeof real>) => {
            calls += 1;
            if (calls === 2) {
                first = await uploadAttachment(created.document.slug, input, file, REJECT_ACTOR);
            }
            return real(...args);
        });
        let second;
        let putCalls = 0;
        let deleteCalls = 0;
        try {
            second = await settle(uploadAttachment(created.document.slug, input, file, REJECT_ACTOR));
            putCalls = putSpy.mock.calls.length;
            deleteCalls = deleteSpy.mock.calls.length;
        } finally {
            replaySpy.mockRestore();
            putSpy.mockRestore();
            deleteSpy.mockRestore();
        }

        expect(first?.replayed).toBe(false);
        expect(second).toMatchObject({ ok: true, value: { replayed: true, attachment: { slug: first!.attachment.slug } } });
        expect(await attachmentsOf(documentId)).toHaveLength(30);
        expect(putCalls).toBe(1);
        expect(deleteCalls).toBe(0);
    });
});
