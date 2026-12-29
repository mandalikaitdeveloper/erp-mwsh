import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseRecommendationApproveSchema, type RecommendationApproveEntryDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import prisma from "../../../../config/prisma.js";
import type { SignOffUnit } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import { setRecommendationStage } from "../../../fixtures/recommendation-units.js";
import { discontinueUnit } from "../../../forecast/sign-off/recommendation-flow.fixtures.js";
import { codeOf, dataOf, postJson, tokenFor } from "../../../forecast/sign-off/sign-off.route-helpers.js";
import { createSigner, type SignerFixture } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { createSupplier } from "../../../fixtures/legacy-move.fixture.js";
import { addItem, cleanupApproveFlow, emptyEntry, waitingUnit } from "./recommendation-approval.fixtures.js";

// CODE review r1 of be-approve (T42), route level: A2-R1-F1 (the log of an ended empty confirmation) and A2-R1-F5 (a Projection that
// does not exist answers 404). Discontinue units of 2095, far from the periods of the other files.
const URL = "/api/app/purchase/po/recommendation-approval/approve";
const YEAR = 2095;

let manager: SignerFixture;
let token: string;

beforeEach(async () => {
    await cleanupApproveFlow();
    manager = await createSigner("ra-r1-manager");
    token = await tokenFor(manager, ["forecast:rm:approve"]);
});
afterAll(cleanupApproveFlow);
useApprovalRelease();

const bodyOf = (units: unknown[], extra: Record<string, unknown> = {}) => ({ idempotency_key: crypto.randomUUID(), units, ...extra });
const approve = async (body: unknown) => postJson(URL, body, token);

const writtenRows = async () => ({
    approvers: await prisma.recommendationSignOff.count({ where: { role: "APPROVER", signer_email: { endsWith: "@wosg.test" } } }),
    approvedWorkOrders: await prisma.rMWorkOrder.count({ where: { status: "APPROVED", item: { sku: { startsWith: "WOSG-" } } } }),
    purchaseOrders: await prisma.purchaseOrder.count(),
    requests: await prisma.recommendationActionRequest.count({ where: { idempotency_scope: { startsWith: "recommendation:approve:" } } }),
    logs: await prisma.loggingActivity.count({ where: { email: { endsWith: "@wosg.test" } } }),
});

describe("A2-R1-F1: an ended empty confirmation is logged", () => {
    test("Given unit A holds an active empty confirmation and has a WO of 5 now, then a batch that skips A with NOT_EMPTY still ends the confirmation and writes a log row for it; a replay writes none", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const ready = await waitingUnit(discontinueUnit(1, YEAR), [{ suffix: "E1", quantity: 5, supplierId: supplier.id }]);
        const staleUnit = discontinueUnit(2, YEAR);
        const { approver: stale } = await setRecommendationStage(staleUnit, "CONFIRMED_EMPTY");
        await addItem(staleUnit, { suffix: "E2", quantity: 5 });
        const staleEntry: RecommendationApproveEntryDTO = await emptyEntry(staleUnit, stale!.id);
        const key = crypto.randomUUID();

        const first = await approve({ idempotency_key: key, units: [ready.entry, staleEntry] });

        expect(first.status).toBe(200);
        const data = ResponseRecommendationApproveSchema.parse(await dataOf(first));
        expect(data.results.map((row) => [row.result, row.cause])).toEqual([["APPROVED", null], ["SKIPPED", "NOT_EMPTY"]]);
        expect(await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: stale!.id } })).toMatchObject({ end_reason: "EMPTY_ENDED", ended_by: manager.email });
        const logs = await prisma.loggingActivity.findMany({ where: { email: manager.email }, orderBy: { id: "asc" } });
        expect(logs).toHaveLength(2);
        expect(logs[0]!.description).toContain("Konfirmasi kosong Rekomendasi RM Discontinue Februari 2095 diakhiri");
        expect(logs[1]!.description).toContain("Setujui Rekomendasi RM Discontinue Januari 2095");

        const replay = await approve({ idempotency_key: key, units: [ready.entry, staleEntry] });

        expect(replay.status).toBe(200);
        expect(ResponseRecommendationApproveSchema.parse(await dataOf(replay)).replayed).toBe(true);
        expect(await prisma.loggingActivity.count({ where: { email: manager.email } })).toBe(2);
    });
});

describe("A2-R1-F5: a Projection that does not exist", () => {
    test("Given an EMPTY entry of a Prodev unit whose Projection does not exist and a ready unit, then 404 NOT_FOUND and nothing is stored (not a 500 from the foreign key)", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const ready = await waitingUnit(discontinueUnit(1, YEAR), [{ suffix: "P1", quantity: 5, supplierId: supplier.id }]);
        // The empty fingerprint of the unit as the screen computes it: the entry passes the id and fingerprint checks and reaches the write.
        const missingUnit: SignOffUnit = { scope: "PRODEV", projectionId: crypto.randomUUID(), month: 3, year: YEAR };
        const missing = await emptyEntry(missingUnit);
        const before = await writtenRows();

        const res = await approve(bodyOf([ready.entry, missing]));

        expect(res.status).toBe(404);
        expect(await codeOf(res)).toBe("NOT_FOUND");
        expect(await writtenRows()).toEqual(before);
    });
});
