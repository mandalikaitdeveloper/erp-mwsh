import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { ResponseRecommendationApprovePreviewSchema, ResponseRecommendationApproveSchema, type RecommendationApproveEntryDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import prisma from "../../../../config/prisma.js";
import { env } from "../../../../config/env.js";
import { redisClient } from "../../../../config/redis.js";
import type { SignOffUnit } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import { markLegacyUnits } from "../../../fixtures/recommendation-units.js";
import { discontinueUnit } from "../../../forecast/sign-off/recommendation-flow.fixtures.js";
import {
    actAsTokenFor, cleanupActAsPair, codeOf, createActAsPair, dataOf, endActAs, postJson, tokenFor,
} from "../../../forecast/sign-off/sign-off.route-helpers.js";
import { createSigner, type SignerFixture } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { createSupplier } from "../../../fixtures/legacy-move.fixture.js";
import { seedRevisedUnit } from "./recommendation-approval.draft-adjust.fixtures.js";
import { cleanupApproveFlow, createSnapshot, draftPosOf, emptyEntry, only, refOf, waitingUnit } from "./recommendation-approval.fixtures.js";

// T37 (be-approve): the route `POST approve` through the public URL: access, the body, the first result of every success status,
// the activity log, and the idempotency matrix of N10 (api.md → Request errors and unit causes, flow.md → Replay and
// idempotency). Units are Discontinue units of 2081, far from the periods of the other files.
const URL = "/api/app/purchase/po/recommendation-approval/approve";
const PREVIEW_URL = "/api/app/purchase/po/recommendation-approval/preview";
const YEAR = 2081;
const APPROVE_SCOPE = "recommendation:approve:";

let manager: SignerFixture;
let token: string;

// The cleanup removes every "@wosg.test" account, so the signer is made again after it for each test.
beforeEach(async () => {
    await cleanupApproveFlow();
    manager = await createSigner("ra-manager");
    token = await tokenFor(manager, ["forecast:rm:approve"]);
});
afterAll(cleanupApproveFlow);

// `units` is `unknown[]`: AB1 sends entries that the DTO does not allow.
const bodyOf = (units: unknown[], extra: Record<string, unknown> = {}) => ({ idempotency_key: crypto.randomUUID(), units, ...extra });
const approve = async (body: unknown, bearer: string = token) => postJson(URL, body, bearer);
const approved = async (res: Response) => ResponseRecommendationApproveSchema.parse(await dataOf(res));

/** Every row that an approve can write, as counts: a refused or skipped request leaves them as they were. */
const writtenRows = async () => ({
    approvers: await prisma.recommendationSignOff.count({ where: { role: "APPROVER", signer_email: { endsWith: "@wosg.test" } } }),
    approvedWorkOrders: await prisma.rMWorkOrder.count({ where: { status: "APPROVED", item: { sku: { startsWith: "WOSG-" } } } }),
    // The WO change rows too (A2-R1-F10): a skipped unit writes no `APPROVED` change row.
    workOrderChanges: await prisma.rMWorkOrderChange.count({ where: { item: { sku: { startsWith: "WOSG-" } } } }),
    purchaseOrders: await prisma.purchaseOrder.count(),
    allocations: await prisma.pOWorkOrderAllocation.count({ where: { recommendation_sign_off_id: { not: null } } }),
    events: await prisma.recommendationUnitEvent.count({ where: { actor_email: { endsWith: "@wosg.test" } } }),
    requests: await prisma.recommendationActionRequest.count({ where: { idempotency_scope: { startsWith: APPROVE_SCOPE } } }),
    logs: await prisma.loggingActivity.count({ where: { email: { endsWith: "@wosg.test" } } }),
});

describe("without the release (N9, A20)", () => {
    test("Given approval_released_at is null, then a valid request answers 503 RECOMMENDATION_NOT_RELEASED and writes nothing", async () => {
        const body = bodyOf([await emptyEntry(discontinueUnit(1, YEAR))]);
        const before = await writtenRows();

        const res = await approve(body);

        expect(res.status).toBe(503);
        expect(await codeOf(res)).toBe("RECOMMENDATION_NOT_RELEASED");
        expect(await writtenRows()).toEqual(before);
    });
});

describe("access (after the release)", () => {
    useApprovalRelease();

    test("AC26: Given no token, then 401", async () => {
        const res = await postJson(URL, bodyOf([await emptyEntry(discontinueUnit(1, YEAR))]));

        expect(res.status).toBe(401);
    });

    test("AB4, AC26: Given a token that holds only forecast:rm:submit, then 403 and nothing is written; with forecast:rm:approve the same body answers 200", async () => {
        const submitter = await createSigner("ra-submitter");
        const submitToken = await tokenFor(submitter, ["forecast:rm:submit"]);
        const body = bodyOf([await emptyEntry(discontinueUnit(1, YEAR))]);
        const before = await writtenRows();

        const forbidden = await approve(body, submitToken);

        expect(forbidden.status).toBe(403);
        expect(await writtenRows()).toEqual(before);
        expect((await approve(body)).status).toBe(200);
    });

    test("AC25: Given an act-as session that holds forecast:rm:approve, then 403 ACT_AS_BLOCKED and nothing is written", async () => {
        const pair = await createActAsPair(["forecast:rm:approve"]);
        try {
            const actAsToken = await actAsTokenFor(pair.actor, pair.target, ["forecast:rm:approve"]);
            const body = bodyOf([await emptyEntry(discontinueUnit(1, YEAR))]);
            const before = await writtenRows();

            const res = await approve(body, actAsToken);

            expect(res.status).toBe(403);
            expect(await codeOf(res)).toBe("ACT_AS_BLOCKED");
            expect(await writtenRows()).toEqual(before);
        } finally {
            await endActAs(pair.actor);
            await cleanupActAsPair();
        }
    });

    test("AC45: Given a single legacy unit, then 409 RECOMMENDATION_LEGACY_UNIT and nothing is stored; in a multi-unit request it is the cause LEGACY and the other units go on", async () => {
        const legacy = discontinueUnit(2, YEAR);
        await markLegacyUnits([legacy]);
        const legacyEntry: RecommendationApproveEntryDTO = { mode: "SIGNED", unit: refOf(legacy), fingerprint: "c".repeat(64), maker_sign_off_id: crypto.randomUUID() };
        const before = await writtenRows();

        const single = await approve(bodyOf([legacyEntry]));

        expect(single.status).toBe(409);
        expect(await codeOf(single)).toBe("RECOMMENDATION_LEGACY_UNIT");
        expect(await writtenRows()).toEqual(before);

        const empty = await emptyEntry(discontinueUnit(3, YEAR));
        const multi = await approve(bodyOf([legacyEntry, empty]));

        expect(multi.status).toBe(200);
        const data = await approved(multi);
        expect(data.results.map((row) => [row.result, row.cause])).toEqual([["SKIPPED", "LEGACY"], ["CONFIRMED_EMPTY", null]]);
        expect(data).toMatchObject({ skipped_count: 1, confirmed_empty_count: 1, replayed: false });
    });

    test("AB1: Given a body that carries a quantity, a price, or a supplier, then 400 and nothing is written", async () => {
        const entry = await emptyEntry(discontinueUnit(4, YEAR));
        const before = await writtenRows();

        const bodies = [
            bodyOf([{ ...entry, quantity: 100 }]),
            bodyOf([{ ...entry, unit_price: 1 }]),
            bodyOf([{ ...entry, supplier_id: 1 }]),
            bodyOf([entry], { quantity: 100 }),
            bodyOf([entry], { supplier_id: 1, price: 1 }),
        ];
        for (const body of bodies) expect((await approve(body)).status).toBe(400);

        expect(await writtenRows()).toEqual(before);
    });

    test("AC38, AC44, AB11: Given a duplicate unit, more than 200 units, EMPTY entries of two months, a missing or bad key, or a bad grouping, then 400; a body over 64 KiB answers 413 first", async () => {
        const entry = await emptyEntry(discontinueUnit(5, YEAR));
        const signed = (month: number, year: number): RecommendationApproveEntryDTO => ({
            mode: "SIGNED", unit: { kind: "DISCONTINUE", key: "DISCONTINUE", month, year }, fingerprint: "a".repeat(64), maker_sign_off_id: crypto.randomUUID(),
        });
        const many = Array.from({ length: 201 }, (_unused, index) => signed((index % 12) + 1, 2100 - Math.floor(index / 12) - 1));
        const before = await writtenRows();

        const bodies: unknown[] = [
            bodyOf([entry, entry]),
            bodyOf(many),
            bodyOf([await emptyEntry(discontinueUnit(6, YEAR)), await emptyEntry(discontinueUnit(7, YEAR))]),
            { units: [entry] },
            { idempotency_key: "not-a-uuid", units: [entry] },
            bodyOf([entry], { grouping: "BOTH" }),
            bodyOf([]),
        ];
        for (const body of bodies) expect((await approve(body)).status).toBe(400);
        const large = await approve({ ...bodyOf([signed(1, YEAR)]), padding: "x".repeat(70 * 1024) });

        expect(large.status).toBe(413);
        expect(await codeOf(large)).toBe("PAYLOAD_TOO_LARGE");
        expect(await writtenRows()).toEqual(before);
    });
});

describe("the first result and the activity log (AC32, AC37)", () => {
    useApprovalRelease();

    test("AC7, AC32, AC37: Given a ready unit, then 200 with the Draft PO, one activity log row names the Manager SC and the Draft PO, and the response parses with the shared schema", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(1, YEAR);
        const { entry } = await waitingUnit(unit, [{ suffix: "R1", quantity: 5, supplierId: supplier.id }]);

        const res = await approve(bodyOf([entry]));

        expect(res.status).toBe(200);
        const data = await approved(res);
        expect(data).toMatchObject({ approved_count: 1, skipped_count: 0, already_approved_count: 0, draft_po_count: 1, replayed: false });
        const po = only(await draftPosOf(supplier.id));
        expect(data.results[0]).toMatchObject({ result: "APPROVED", cause: null, draft_pos: [{ po_slug: po.slug, po_category: "LOCAL", supplier_name: "T15 a" }] });
        const logs = await prisma.loggingActivity.findMany({ where: { email: manager.email } });
        expect(logs).toHaveLength(1);
        expect(logs[0]).toMatchObject({ email: manager.email });
        expect(logs[0]!.description).toContain("Setujui Rekomendasi RM Discontinue Januari 2081");
        expect(logs[0]!.description).toContain(po.slug);
        expect(Date.now() - logs[0]!.created_at.getTime()).toBeLessThan(60_000);
    });

    test("AC32: Given a request of two units, one approved and one empty, then one log row per changed unit and none for a skipped unit", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const ready = await waitingUnit(discontinueUnit(1, YEAR), [{ suffix: "R2", quantity: 5, supplierId: supplier.id }]);
        const empty = await emptyEntry(discontinueUnit(2, YEAR));
        const skipped = await waitingUnit(discontinueUnit(3, YEAR), [{ suffix: "R3", quantity: 5 }]);

        const res = await approve(bodyOf([ready.entry, empty, skipped.entry]));

        expect(res.status).toBe(200);
        const logs = await prisma.loggingActivity.findMany({ where: { email: manager.email }, orderBy: { id: "asc" } });
        expect(logs).toHaveLength(2);
        expect(logs[0]!.description).toContain("Discontinue Januari 2081");
        expect(logs[1]!.description).toContain("Konfirmasi kosong Rekomendasi RM Discontinue Februari 2081");
    });

    test("BR27, BR16: Given a revised unit that adjusts one Draft PO and deletes one, then one log row names both slugs and no row is added per draft", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(4, YEAR);
        const seeded = await seedRevisedUnit(unit, supplier.id, [
            { key: "LOGA", approved: 120, drafts: [{ key: "LA1", qty: 100, createdAt: "2027-01-05T00:00:00.000Z" }, { key: "LA5", qty: 50, createdAt: "2027-01-08T00:00:00.000Z" }] },
            { key: "LOGB", approved: 0, drafts: [{ key: "LB1", qty: 30, createdAt: "2027-01-09T00:00:00.000Z" }] },
        ]);
        const adjustedSlug = seeded.workOrders[0]!.lines[1]!.poSlug;
        const deletedSlug = seeded.workOrders[1]!.lines[0]!.poSlug;

        const res = await approve(bodyOf([seeded.entry]));

        expect(res.status).toBe(200);
        const data = await approved(res);
        expect(data.results[0]).toMatchObject({ result: "APPROVED", adjusted_draft_pos: [{ po_slug: adjustedSlug }], deleted_draft_po_slugs: [deletedSlug] });
        const logs = await prisma.loggingActivity.findMany({ where: { email: manager.email } });
        expect(logs).toHaveLength(1);
        expect(logs[0]!.description).toContain(`disesuaikan: ${adjustedSlug}`);
        expect(logs[0]!.description).toContain(`dihapus: ${deletedSlug}`);
        await prisma.purchaseOrderDeletionAudit.deleteMany({ where: { actor_email: manager.email } });
        await prisma.recommendationUnitEvent.deleteMany({ where: { year: YEAR, po_slug: deletedSlug } });
    });

    test("AC32: Given a unit that is skipped in every entry, then 200 and no activity log row", async () => {
        const skipped = await waitingUnit(discontinueUnit(1, YEAR), [{ suffix: "R4", quantity: 5 }]);

        const res = await approve(bodyOf([skipped.entry, await emptyEntry(discontinueUnit(2, YEAR), crypto.randomUUID())]));

        expect(res.status).toBe(200);
        expect(await prisma.loggingActivity.count({ where: { email: manager.email } })).toBe(0);
    });
});

describe("idempotency (BR12, S11, AC16, AC16d, AC16e, AB2, AB13)", () => {
    useApprovalRelease();

    test("AC16, AB2, AC32: Given the same key and body twice, then the second answer is 200 with replayed true and the same Draft POs, and nothing else is written, not even a log row", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const { entry } = await waitingUnit(discontinueUnit(1, YEAR), [{ suffix: "I1", quantity: 5, supplierId: supplier.id }]);
        const body = bodyOf([entry]);

        const first = await approved(await approve(body));
        const after = await writtenRows();
        const second = await approve(body);

        expect(second.status).toBe(200);
        const replay = await approved(second);
        expect(replay).toEqual({ ...first, replayed: true });
        expect(first.replayed).toBe(false);
        expect(await writtenRows()).toEqual(after);
        expect(after.requests).toBe(1);
        expect(after.logs).toBe(1);
    });

    test("L469: Given the same key in upper case, then it is the same key and the answer is the stored first result", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const { entry } = await waitingUnit(discontinueUnit(1, YEAR), [{ suffix: "I2", quantity: 5, supplierId: supplier.id }]);
        const key = crypto.randomUUID();

        await approve({ idempotency_key: key, units: [entry] });
        const again = await approve({ idempotency_key: key.toUpperCase(), units: [entry] });

        expect((await approved(again)).replayed).toBe(true);
        expect((await writtenRows()).requests).toBe(1);
    });

    test("AC16d, AB13: Given the key of a stored approve and another grouping, then 409 IDEMPOTENCY_CONFLICT and nothing changes", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const { entry } = await waitingUnit(discontinueUnit(1, YEAR), [{ suffix: "I3", quantity: 5, supplierId: supplier.id }]);
        const key = crypto.randomUUID();
        await approve({ idempotency_key: key, grouping: "MERGE", units: [entry] });
        const before = await writtenRows();

        const res = await approve({ idempotency_key: key, grouping: "SEPARATE", units: [entry] });
        const otherUnits = await approve({ idempotency_key: key, grouping: "MERGE", units: [entry, await emptyEntry(discontinueUnit(2, YEAR))] });

        expect(res.status).toBe(409);
        expect(await codeOf(res)).toBe("IDEMPOTENCY_CONFLICT");
        expect(otherUnits.status).toBe(409);
        expect(await writtenRows()).toEqual(before);
    });

    test("N10: Given another actor with the same key and body, then the key scope is per actor, so it is no replay (the unit reads ALREADY_APPROVED); a new key by the same actor gives the same result", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const { entry } = await waitingUnit(discontinueUnit(1, YEAR), [{ suffix: "I4", quantity: 5, supplierId: supplier.id }]);
        const other = await createSigner("ra-manager2");
        const otherToken = await tokenFor(other, ["forecast:rm:approve"]);
        const key = crypto.randomUUID();
        await approve({ idempotency_key: key, units: [entry] });

        const byOther = await approved(await approve({ idempotency_key: key, units: [entry] }, otherToken));
        const newKey = await approved(await approve(bodyOf([entry])));

        expect(byOther).toMatchObject({ replayed: false, approved_count: 0, already_approved_count: 1, draft_po_count: 0 });
        expect(newKey).toMatchObject({ replayed: false, already_approved_count: 1 });
        expect(byOther.results[0]).toMatchObject({ result: "ALREADY_APPROVED", cause: null });
        expect((await writtenRows()).requests).toBe(3);
        expect(await draftPosOf(supplier.id)).toHaveLength(1);
    });

    test("N10: Given a request that failed with a 4xx, then no key row exists and the retry with the same key runs the action again", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const [a, b] = ["I5", "I6"].map((suffix, index) => ({ suffix, quantity: 5, supplierId: supplier.id, priority: index === 0 ? "PRIORITY" as const : "NON_PRIORITY" as const }));
        const { entry } = await waitingUnit(discontinueUnit(1, YEAR), [a!, b!]);
        const key = crypto.randomUUID();

        const refused = await approve({ idempotency_key: key, units: [entry] });
        expect(refused.status).toBe(409);
        expect(await codeOf(refused)).toBe("RECOMMENDATION_GROUPING_REQUIRED");
        expect((await writtenRows()).requests).toBe(0);
        const retry = await approve({ idempotency_key: key, grouping: "SEPARATE", units: [entry] });

        expect(retry.status).toBe(200);
        expect(await approved(retry)).toMatchObject({ approved_count: 1, draft_po_count: 2, replayed: false });
    });

    test("AC16 (race): Given two parallel requests with one key, then one runs and the other reads its stored result at the unit lock; one set of Draft POs exists", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const { entry } = await waitingUnit(discontinueUnit(1, YEAR), [{ suffix: "I7", quantity: 5, supplierId: supplier.id }]);
        const body = bodyOf([entry]);

        const [one, two] = await Promise.all([approve(body), approve(body)]);

        expect([one.status, two.status]).toEqual([200, 200]);
        const flags = [(await approved(one)).replayed, (await approved(two)).replayed].sort();
        expect(flags).toEqual([false, true]);
        expect(await draftPosOf(supplier.id)).toHaveLength(1);
        expect((await writtenRows()).requests).toBe(1);
    });

    test("AC16, AB2 (race): Given two parallel requests with two keys for one unit, then one approves and the other reads ALREADY_APPROVED; one set of Draft POs exists", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const { entry } = await waitingUnit(discontinueUnit(1, YEAR), [{ suffix: "I8", quantity: 5, supplierId: supplier.id }]);

        const [one, two] = await Promise.all([approve(bodyOf([entry])), approve(bodyOf([entry]))]);

        const results = [await approved(one), await approved(two)];
        expect(results.map((data) => data.approved_count).sort()).toEqual([0, 1]);
        expect(results.map((data) => data.already_approved_count).sort()).toEqual([0, 1]);
        expect(await draftPosOf(supplier.id)).toHaveLength(1);
    });

    test("AC16e: Given a request that approved unit A and skipped unit B (SUPPLIER_MISSING) and a supplier fixed afterwards, then the same key returns the stored result with B skipped, and a new key approves B", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const good = await waitingUnit(discontinueUnit(1, YEAR), [{ suffix: "E1", quantity: 5, supplierId: supplier.id }]);
        const bad = await waitingUnit(discontinueUnit(2, YEAR), [{ suffix: "E2", quantity: 5 }]);
        const body = bodyOf([good.entry, bad.entry]);

        const first = await approved(await approve(body));
        await prisma.itemSupplier.create({ data: { item_id: bad.items[0]!.item.id, supplier_id: supplier.id, unit_price: 10, currency: "IDR", is_preferred: true } });
        const after = await writtenRows();
        const replay = await approved(await approve(body));
        const later = await approved(await approve(bodyOf([bad.entry])));

        expect(first.results[1]).toMatchObject({ result: "SKIPPED", cause: "SUPPLIER_MISSING" });
        expect(replay).toEqual({ ...first, replayed: true });
        expect((await writtenRows()).requests).toBe(after.requests + 1);
        expect(later).toMatchObject({ approved_count: 1, skipped_count: 0, replayed: false });
        expect(later.results[0]).toMatchObject({ result: "APPROVED" });
    });

    test("P3-R5-F3: Given a multi-unit request where every unit is skipped, then 200 with the cause of each unit, approved_count 0, no APPROVER row, Draft PO, allocation, or WO change, and one stored request; after a unit changes the same key returns the stored result with replayed true", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const noSupplier = await waitingUnit(discontinueUnit(1, YEAR), [{ suffix: "F1", quantity: 5 }]);
        const draftUnit = discontinueUnit(2, YEAR);
        await prisma.rMWorkOrder.create({
            data: { item_id: noSupplier.items[0]!.item.id, item_type: "RM", source: "DISCONTINUE", month: draftUnit.month, year: draftUnit.year, quantity: 3, created_by: "wosg.writer@wosg.test", updated_by: "wosg.writer@wosg.test" },
        });
        const draftEntry: RecommendationApproveEntryDTO = { mode: "SIGNED", unit: refOf(draftUnit), fingerprint: "d".repeat(64), maker_sign_off_id: crypto.randomUUID() };
        const before = await writtenRows();
        const body = bodyOf([noSupplier.entry, draftEntry]);

        const first = await approve(body);

        expect(first.status).toBe(200);
        const data = await approved(first);
        expect(data).toMatchObject({ approved_count: 0, skipped_count: 2, already_approved_count: 0, confirmed_empty_count: 0, draft_po_count: 0, replayed: false });
        expect(data.results.map((row) => [row.result, row.cause])).toEqual([["SKIPPED", "SUPPLIER_MISSING"], ["SKIPPED", "WRONG_STAGE"]]);
        expect(await writtenRows()).toEqual({ ...before, requests: 1 });
        await prisma.itemSupplier.create({ data: { item_id: noSupplier.items[0]!.item.id, supplier_id: supplier.id, unit_price: 10, currency: "IDR", is_preferred: true } });

        const replay = await approved(await approve(body));

        expect(replay).toEqual({ ...data, replayed: true });
        // Before the request, after the first response, and after the replay, every count is the same, the WO change rows included.
        expect(await writtenRows()).toEqual({ ...before, requests: 1 });
    });
});

describe("the shared rate limit of preview and approve (PN3, P3-R3-F14, P3-R14-F2)", () => {
    useApprovalRelease();
    const clearLimiter = async () => {
        const keys = await redisClient.keys("ratelimit:*:recommendation-approval:*");
        if (keys.length > 0) await redisClient.del(...keys);
    };
    beforeEach(clearLimiter);
    afterEach(clearLimiter);

    test("Given five previews and five approves of one actor, then the eleventh (a preview) and the twelfth (an approve) each answer 429 RATE_LIMIT_EXCEEDED with Retry-After 60; a second actor of the same IP then sends a valid preview and a valid approve, and both answer 200", async () => {
        const unit: SignOffUnit = discontinueUnit(1, YEAR);
        const entry = await emptyEntry(unit);
        const key = crypto.randomUUID();
        const supplier = await createSupplier("a", "LOCAL");
        const second = await createSigner("ra-manager3");
        const secondToken = await tokenFor(second, ["forecast:rm:approve"]);
        const ready = await waitingUnit(discontinueUnit(2, YEAR), [{ suffix: "L1", quantity: 5, supplierId: supplier.id }]);
        await createSnapshot();
        const previous = env.NODE_ENV;
        env.NODE_ENV = "production";
        try {
            for (let index = 0; index < 5; index += 1) expect((await postJson(PREVIEW_URL, { units: [entry] }, token)).status).toBe(200);
            // The same key and body: the first approve confirms the empty unit, the next four replay it. Each one counts in the quota.
            for (let index = 0; index < 5; index += 1) expect((await approve({ idempotency_key: key, units: [entry] })).status).toBe(200);
            const previewLimited = await postJson(PREVIEW_URL, { units: [entry] }, token);
            const approveLimited = await approve({ idempotency_key: key, units: [entry] });

            expect(previewLimited.status).toBe(429);
            expect(await codeOf(previewLimited)).toBe("RATE_LIMIT_EXCEEDED");
            expect(previewLimited.headers.get("Retry-After")).toBe("60");
            expect(approveLimited.status).toBe(429);
            expect(await codeOf(approveLimited)).toBe("RATE_LIMIT_EXCEEDED");
            expect(approveLimited.headers.get("Retry-After")).toBe("60");

            // The key is the actor, not the IP: a 403 would hide the quota, so the second actor holds the key and the request is valid.
            const preview = await postJson(PREVIEW_URL, { units: [ready.entry] }, secondToken);
            const run = await approve({ idempotency_key: crypto.randomUUID(), units: [ready.entry] }, secondToken);
            expect(preview.status).toBe(200);
            expect(ResponseRecommendationApprovePreviewSchema.parse(await dataOf(preview))).toMatchObject({ unit_count: 1 });
            expect(run.status).toBe(200);
            expect(await approved(run)).toMatchObject({ approved_count: 1 });
        } finally {
            env.NODE_ENV = previous;
        }
    }, 60_000);
});
