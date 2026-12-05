import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { cancel, create, update } from "../../../../modules/application/warehouse/item-stock/disposal/disposal.service.js";
import { cleanupOpnames, createItemOpnameRow } from "../../stock-opname/fixtures.js";
import { TEST_SUPERADMIN_ID } from "../../../setup.js";
import {
    CREATOR,
    IPM_PREFIX,
    cleanupDisposals,
    disposalBody,
    disposalOf,
    newDisposalFixture,
    rejectBalance,
    type DisposalFixture,
} from "./disposal.fixture.js";

// Service tests of the disposal edit and cancel (README AC135, AC140; api.md → S7e delta, Request rules; flow.md → S7e, Disposal
// lifecycle). Real Postgres. An edit changes the reservation by the diff of the old and new quantity (BR72).

const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
let fixture: DisposalFixture;

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    await cleanupOpnames(IPM_PREFIX);
    fixture = await newDisposalFixture();
});

afterEach(() => {
    setSystemTime();
});

afterAll(async () => {
    await cleanupOpnames(IPM_PREFIX);
    await cleanupDisposals();
});

// The body of an edit: the expected version, the date, the reason, and the lines. The key is not part of an edit.
const editBody = (fixtureDoc: DisposalFixture, qty: number, expectedVersion = 1) => ({
    expected_version: expectedVersion,
    occurred_on: "2026-12-01",
    reason: "Barang rusak, revisi",
    lines: [{ item_id: fixtureDoc.fgId, qty }],
});

describe("disposal edit: the reservation changes by the diff (AC135, BR72)", () => {
    test("raising 4 to 5 adds 1 to Dipesan; the version goes to 2", async () => {
        const { document } = await create(disposalBody(fixture), CREATOR);

        const result = await update(document.slug, editBody(fixture, 5), CREATOR);

        expect(result.document).toMatchObject({ version: 2, status: "WAITING_APPROVAL", total_qty: 5 });
        expect(await rejectBalance(fixture.fgId)).toEqual({ qty: 5, reserved: 5 });
        expect(result.document.lines[0]).toMatchObject({ qty: 5, reserved_qty: 5 });
    });

    test("lowering 4 to 2 releases 2 from Dipesan and keeps REJECT on hand at 5", async () => {
        const { document } = await create(disposalBody(fixture), CREATOR);

        await update(document.slug, editBody(fixture, 2), CREATOR);

        expect(await rejectBalance(fixture.fgId)).toEqual({ qty: 5, reserved: 2 });
    });

    test("raising 4 to 6 is refused with STOCK_INSUFFICIENT and the document keeps 4 and version 1", async () => {
        const { document } = await create(disposalBody(fixture), CREATOR);

        await expect(update(document.slug, editBody(fixture, 6), CREATOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });

        expect(await rejectBalance(fixture.fgId)).toEqual({ qty: 5, reserved: 4 });
        expect(await disposalOf(document.slug)).toMatchObject({ version: 1 });
    });

    test("an old version answers 409 STALE_VERSION and changes nothing", async () => {
        const { document } = await create(disposalBody(fixture), CREATOR);
        await update(document.slug, editBody(fixture, 3), CREATOR);

        await expect(update(document.slug, editBody(fixture, 2, 1), CREATOR))
            .rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });

        expect(await rejectBalance(fixture.fgId)).toEqual({ qty: 5, reserved: 3 });
    });

    test("during an active opname, raising the quantity answers 409 STOCK_WAREHOUSE_FROZEN and changes nothing (AC140)", async () => {
        const { document } = await create(disposalBody(fixture), CREATOR);
        await createItemOpnameRow({ warehouseId: fixture.gfgId, pjId: TEST_SUPERADMIN_ID, status: "COUNTING" });

        await expect(update(document.slug, editBody(fixture, 5), CREATOR))
            .rejects.toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });

        expect(await rejectBalance(fixture.fgId)).toEqual({ qty: 5, reserved: 4 });
    });
});

describe("disposal cancel: the reservation is released (AC135, BR70)", () => {
    test("cancel releases all of Dipesan, keeps REJECT on hand at 5, and sets the cancel fields", async () => {
        const { document } = await create(disposalBody(fixture), CREATOR);

        const result = await cancel(document.slug, { expected_version: 1, reason: "Salah input" }, CREATOR);

        expect(result.document).toMatchObject({ status: "CANCELLED", version: 2, cancelled_by: CREATOR.email, cancel_reason: "Salah input" });
        expect(result.document.lines[0]).toMatchObject({ reserved_qty: 0 });
        expect(await rejectBalance(fixture.fgId)).toEqual({ qty: 5, reserved: 0 });
    });

    test("cancel during an active opname passes and releases the reservation (ADR 0025 D7: a release passes the freeze)", async () => {
        const { document } = await create(disposalBody(fixture), CREATOR);
        await createItemOpnameRow({ warehouseId: fixture.gfgId, pjId: TEST_SUPERADMIN_ID, status: "COUNTING" });

        const result = await cancel(document.slug, { expected_version: 1, reason: "Salah input" }, CREATOR);

        expect(result.document.status).toBe("CANCELLED");
        expect(await rejectBalance(fixture.fgId)).toEqual({ qty: 5, reserved: 0 });
    });

    test("an old version answers 409 STALE_VERSION and keeps the reservation", async () => {
        const { document } = await create(disposalBody(fixture), CREATOR);

        await expect(cancel(document.slug, { expected_version: 2, reason: "Salah input" }, CREATOR))
            .rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });

        expect(await rejectBalance(fixture.fgId)).toEqual({ qty: 5, reserved: 4 });
    });

    test("a cancelled document refuses edit and cancel again with 409 DISPOSAL_STATUS", async () => {
        const { document } = await create(disposalBody(fixture), CREATOR);
        await cancel(document.slug, { expected_version: 1, reason: "Salah input" }, CREATOR);

        await expect(update(document.slug, editBody(fixture, 2, 2), CREATOR))
            .rejects.toMatchObject({ statusCode: 409, code: "DISPOSAL_STATUS" });
        await expect(cancel(document.slug, { expected_version: 2, reason: "Lagi" }, CREATOR))
            .rejects.toMatchObject({ statusCode: 409, code: "DISPOSAL_STATUS" });
    });
});
