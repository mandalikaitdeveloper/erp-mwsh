import { afterAll, afterEach, beforeEach, describe, expect, mock, setSystemTime, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../../config/prisma.js";
import * as s3Lib from "../../../../lib/s3.js";
import { create, reverse, uploadAttachment } from "../../../../modules/application/warehouse/item-stock/outlet-return/outlet-return.service.js";
import { PDF_BYTES, attachmentFile } from "../condition/condition.fixture.js";
import {
    GFG_SLUG,
    TEST_ACTOR,
    balanceQty,
    cleanupOutletReturns,
    newOutletReturnFixture,
    outletReturnBody,
    receiptsOf,
    type OutletReturnFixture,
} from "./outlet-return.fixture.js";

// Parallel identical requests with one idempotency key (S11, T08; api.md → Behavior rules). Each call runs on its own
// connection. One request wins, and each other request answers the first result as a replay. The database holds one
// document, one posting, or one attachment row. The S3 mock counts the objects: a replayed upload removes its own object (N8).

const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
const PARALLEL = 3;

const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});

let fixture: OutletReturnFixture;

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    putSpy.mockClear();
    deleteSpy.mockClear();
    fixture = await newOutletReturnFixture();
});

afterEach(() => {
    setSystemTime();
});

afterAll(async () => {
    await cleanupOutletReturns();
    mock.restore();
});

describe("outlet return receipt: parallel identical create (AC132, S11, T08)", () => {
    test("three identical creates in parallel make one receipt and one posting; the others answer the replay", async () => {
        const body = outletReturnBody(fixture);

        const results = await Promise.all(Array.from({ length: PARALLEL }, () => create(body, TEST_ACTOR)));

        expect(results.filter((result) => !result.replayed)).toHaveLength(1);
        expect(new Set(results.map((result) => result.document.slug)).size).toBe(1);
        expect(await receiptsOf(GFG_SLUG)).toHaveLength(1);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "RETURN")).toBe(2);
    });
});

describe("outlet return receipt: parallel identical reverse (AC130, S11, T08)", () => {
    test("two identical reverses in parallel make one reversal; the other answers the replay", async () => {
        const { document } = await create(outletReturnBody(fixture), TEST_ACTOR);
        const body = { expected_version: 1, reason: "Salah input", idempotency_key: randomUUID() };

        const results = await Promise.all([reverse(document.slug, body, TEST_ACTOR), reverse(document.slug, body, TEST_ACTOR)]);

        expect(results.filter((result) => !result.replayed)).toHaveLength(1);
        expect(new Set(results.map((result) => result.document.slug)).size).toBe(1);
        expect(results[0].document.status).toBe("REVERSED");
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "RETURN")).toBe(0);
    });
});

describe("outlet return receipt: parallel identical attachment upload (AC132, S11, N8)", () => {
    test("two identical uploads in parallel store one attachment row; the other answers the replay and its object is removed", async () => {
        const { document } = await create(outletReturnBody(fixture), TEST_ACTOR);
        const input = { title: "Bukti retur", idempotency_key: randomUUID() };

        const results = await Promise.all([
            uploadAttachment(document.slug, input, attachmentFile("bukti.pdf", PDF_BYTES, "application/pdf"), TEST_ACTOR),
            uploadAttachment(document.slug, input, attachmentFile("bukti.pdf", PDF_BYTES, "application/pdf"), TEST_ACTOR),
        ]);

        expect(results.filter((result) => !result.replayed)).toHaveLength(1);
        expect(new Set(results.map((result) => result.attachment.slug)).size).toBe(1);
        const rows = await prisma.itemStockDocumentAttachment.count({ where: { outlet_return: { slug: document.slug } } });
        expect(rows).toBe(1);
        // Every object that was put and not removed is the one stored object (N8).
        expect(putSpy.mock.calls.length - deleteSpy.mock.calls.length).toBe(1);
    });
});
