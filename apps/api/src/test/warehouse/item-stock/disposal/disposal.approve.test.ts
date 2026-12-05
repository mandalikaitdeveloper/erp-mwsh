import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { approve, create, update, cancel } from "../../../../modules/application/warehouse/item-stock/disposal/disposal.service.js";
import { cleanupOpnames, createItemOpnameRow } from "../../stock-opname/fixtures.js";
import { TEST_SUPERADMIN_ID } from "../../../setup.js";
import {
    APPROVER,
    CREATOR,
    IPM_PREFIX,
    addAttachment,
    cleanupDisposals,
    disposalBody,
    disposalOf,
    newDisposalFixture,
    rejectBalance,
    type DisposalFixture,
} from "./disposal.fixture.js";

// Service tests of the disposal approval (README AC134, AC135, AC136, AC140; api.md → S7e delta; flow.md → S7e, Disposal lifecycle,
// Approve). Real Postgres. The approval posts OUT of REJECT for each line and releases the reservation (BR70, BR72).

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

describe("disposal approve: posts OUT of REJECT (AC134, BR70)", () => {
    test("approves 4 with one attachment: REJECT on hand is 1, Dipesan is 0, and the document is APPROVED", async () => {
        const { document } = await create(disposalBody(fixture), CREATOR);
        await addAttachment(document.slug);

        const result = await approve(document.slug, { expected_version: 1 }, APPROVER);

        expect(result.document).toMatchObject({ status: "APPROVED", version: 2, approved_by: APPROVER.email });
        expect(result.document.approved_at).not.toBeNull();
        expect(result.document.lines[0]).toMatchObject({ reserved_qty: 0 });
        expect(await rejectBalance(fixture.fgId)).toEqual({ qty: 1, reserved: 0 });
    });

    test("the approval writes one movement per line with the disposal id and the approval posting group", async () => {
        const { document } = await create(disposalBody(fixture), CREATOR);
        await addAttachment(document.slug);

        await approve(document.slug, { expected_version: 1 }, APPROVER);
        const row = await disposalOf(document.slug);
        const movements = await prisma.itemStockMovement.findMany({ where: { disposal_id: row.id } });

        expect(movements).toHaveLength(1);
        expect(movements[0]).toMatchObject({ stock_condition: "REJECT", posting_group_id: row.approval_posting_group_id });
    });

    test("the creator may approve an own document (AB31, BR70)", async () => {
        const { document } = await create(disposalBody(fixture), CREATOR);
        await addAttachment(document.slug);

        const result = await approve(document.slug, { expected_version: 1 }, CREATOR);

        expect(result.document).toMatchObject({ status: "APPROVED", approved_by: CREATOR.email });
    });
});

describe("disposal approve: refusals (AC135, AC140)", () => {
    test("approval without an attachment answers 400 STOCK_DISPOSAL_ATTACHMENT_REQUIRED and changes nothing", async () => {
        const { document } = await create(disposalBody(fixture), CREATOR);

        await expect(approve(document.slug, { expected_version: 1 }, APPROVER))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_DISPOSAL_ATTACHMENT_REQUIRED" });

        expect(await rejectBalance(fixture.fgId)).toEqual({ qty: 5, reserved: 4 });
        expect(await disposalOf(document.slug)).toMatchObject({ status: "WAITING_APPROVAL", version: 1 });
    });

    test("an old version answers 409 STALE_VERSION and posts nothing", async () => {
        const { document } = await create(disposalBody(fixture), CREATOR);
        await addAttachment(document.slug);
        await update(document.slug, { expected_version: 1, occurred_on: "2026-12-01", reason: "Revisi", lines: [{ item_id: fixture.fgId, qty: 3 }] }, CREATOR);

        await expect(approve(document.slug, { expected_version: 1 }, APPROVER))
            .rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });

        expect(await rejectBalance(fixture.fgId)).toEqual({ qty: 5, reserved: 3 });
    });

    test("during an active opname at the Warehouse, approve answers 409 STOCK_WAREHOUSE_FROZEN and the document waits (AC140)", async () => {
        const { document } = await create(disposalBody(fixture), CREATOR);
        await addAttachment(document.slug);
        await createItemOpnameRow({ warehouseId: fixture.gfgId, pjId: TEST_SUPERADMIN_ID, status: "COUNTING" });

        await expect(approve(document.slug, { expected_version: 1 }, APPROVER))
            .rejects.toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });

        expect(await rejectBalance(fixture.fgId)).toEqual({ qty: 5, reserved: 4 });
        expect(await disposalOf(document.slug)).toMatchObject({ status: "WAITING_APPROVAL" });
    });
});

describe("disposal approve: final after approval (BR70)", () => {
    test("an approved document refuses edit, cancel, and a second approval with 409 DISPOSAL_STATUS", async () => {
        const { document } = await create(disposalBody(fixture), CREATOR);
        await addAttachment(document.slug);
        await approve(document.slug, { expected_version: 1 }, APPROVER);

        await expect(update(document.slug, { expected_version: 2, occurred_on: "2026-12-01", reason: "Ubah", lines: [{ item_id: fixture.fgId, qty: 1 }] }, CREATOR))
            .rejects.toMatchObject({ statusCode: 409, code: "DISPOSAL_STATUS" });
        await expect(cancel(document.slug, { expected_version: 2, reason: "Batal" }, CREATOR))
            .rejects.toMatchObject({ statusCode: 409, code: "DISPOSAL_STATUS" });
        await expect(approve(document.slug, { expected_version: 2 }, APPROVER))
            .rejects.toMatchObject({ statusCode: 409, code: "DISPOSAL_STATUS" });

        expect(await rejectBalance(fixture.fgId)).toEqual({ qty: 1, reserved: 0 });
    });
});
