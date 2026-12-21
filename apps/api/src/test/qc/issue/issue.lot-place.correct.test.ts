import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { readLotUnits } from "../../../modules/application/qc/internal/lot-unit.shared.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { countedAs, countItem } from "../incoming/incoming.count-body.fixture.js";
import { cleanupIssueLots, issueInput, lotState, lotVersion, seedCountedLot, SYSTEM_ACTOR, type IssueLot } from "./issue.item.fixture.js";

// A lot whose whole GOOD came back from a loan as HOLD keeps its decision (lot-release flow.md, Penyerahan). These tests call the incoming
// service (`correct`, `detail`), which loads only after T7b (plan N1): the file is red until then, and it has no skip.
const cleanup = async () => {
    // A COUNT correction writes a receipt quantity correction that points at the incoming correction (RESTRICT). `cleanupIssueLots`
    // deletes the incoming corrections first and the receipt rows only by count, so these rows go before it (reversal rows first).
    const ofCorrection = { incoming_correction: { incoming: { po: { supplier: { code: { startsWith: "PIQC-S-" } } } } } };
    await prisma.purchaseReceiptQuantityCorrection.deleteMany({ where: { ...ofCorrection, reversal_of_id: { not: null } } });
    await prisma.purchaseReceiptQuantityCorrection.deleteMany({ where: ofCorrection });
    await cleanupIssueLots();
    await ensureQcWarehouse();
};
beforeEach(cleanup);
afterEach(cleanup);

const loanOf = async (lot: IssueLot, qty: number) => (await issueService.create(await issueInput(lot, { type: "LOAN", qty, condition: "GOOD" }), SYSTEM_ACTOR)).issue;
const returnOf = async (lot: IssueLot, issue: Awaited<ReturnType<typeof loanOf>>, qty: number) => (await issueService.recordReturns(issue.slug, {
    expected_version: issue.version, idempotency_key: crypto.randomUUID(),
    event_items: [{ issue_item_slug: issue.items![0]!.slug, qty, expected_lot_version: await lotVersion(lot) }],
}, SYSTEM_ACTOR)).issue;
// Only a lot in KG takes weights (BR16): the box body follows the item unit of the lot, not the KG default of `countItem`.
const unitOf = async (lot: IssueLot) => (await readLotUnits(prisma, [lot.lot_id])).get(lot.lot_id) ?? "";
const reversal =(issue: { version: number }) => ({ expected_version: issue.version, idempotency_key: crypto.randomUUID(), reason: "Salah catat" });

describe("a lot of the old rule whose whole GOOD came back from a loan as HOLD", () => {
    test("its active decision refuses a Koreksi Hitung and a receive correction (lot-release flow.md, Penyerahan)", async () => {
        const lot = await seedCountedLot({ qty: 100, good: 100 });
        await returnOf(lot, await loanOf(lot, 100), 100);
        const before = await lotState(lot.lot_slug);
        expect(before).toMatchObject({ accepted: 100, good: 0, hold: 100, loan: 0 });
        const incoming = await incomingService.detail(lot.incoming_slug, SYSTEM_ACTOR);
        const current = incoming.items![0]!.lots[0]!;
        const correction = { expected_version: incoming.version, expected_po_version: incoming.po.version, reason: "Salah hitung" };
        const refused = { statusCode: 400, code: "QC_DOWNSTREAM_EXISTS" };

        await expect(incomingService.correct(incoming.slug, {
            ...correction, idempotency_key: crypto.randomUUID(), correction_kind: "COUNT", source_event_slug: current.counts.at(-1)!.slug,
            count_items: [countItem(current, countedAs(90, "Kurang 10"))],
        }, SYSTEM_ACTOR)).rejects.toMatchObject(refused);
        await expect(incomingService.correct(incoming.slug, {
            ...correction, idempotency_key: crypto.randomUUID(), correction_kind: "RECEIVE", source_event_slug: lot.lot_slug,
        }, SYSTEM_ACTOR)).rejects.toMatchObject(refused);
        expect(await lotState(lot.lot_slug)).toEqual(before);
    });

    test("QC works back: the return, the loan, the decision, and then the count", async () => {
        const lot = await seedCountedLot({ qty: 100, good: 100 });
        const loan = await loanOf(lot, 100);
        const returned = await returnOf(lot, loan, 100);
        const afterReturn = (await issueService.reverseReturn(loan.slug, returned.items![0]!.returns[0]!.slug, reversal(returned), SYSTEM_ACTOR)).issue;
        await issueService.reverse(loan.slug, reversal(afterReturn), SYSTEM_ACTOR);
        const correct = async (kind: "DECISION" | "COUNT") => {
            const incoming = await incomingService.detail(lot.incoming_slug, SYSTEM_ACTOR);
            const current = incoming.items![0]!.lots[0]!;
            return incomingService.correct(incoming.slug, {
                expected_version: incoming.version, expected_po_version: incoming.po.version, reason: "Salah", idempotency_key: crypto.randomUUID(), correction_kind: kind,
                source_event_slug: (kind === "COUNT" ? current.counts : current.decisions).at(-1)!.slug,
                ...(kind === "COUNT" && { count_items: [countItem(current, { ...countedAs(90, "Kurang 10"), unit: await unitOf(lot) })] }),
            }, SYSTEM_ACTOR);
        };
        await correct("DECISION");
        await correct("COUNT");
        expect(await lotState(lot.lot_slug)).toMatchObject({ accepted: 90, good: 0, hold: 90, loan: 0 });
    });
});
