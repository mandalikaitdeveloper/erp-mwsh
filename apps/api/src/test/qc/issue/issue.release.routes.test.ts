import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseQCIssueSchema } from "@erp/shared/qc/issue/issue.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { cleanupDirectScenario } from "../incoming/incoming.direct.fixture.js";
import { fakeS3Storage, jakartaDate, LOCAL_PURCHASE_KEYS, SYSTEM_ACTOR } from "../incoming/incoming.fixture.js";
import { countAllLots, receiveAtQc, seedItemQcContext, shipToQc } from "../qc-item.fixture.js";

// S4-2c T9: the release "Lepas ke Good" and its reversal through app.request (L558): 401, 403 per key, 403 for another PO category (N6),
// 400 at the route for a bad qty, replay and conflict (BR41), STALE_VERSION, the activity log (S02), and act-as (S14).
// bun test --serial src/test/qc/issue/issue.release.routes.test.ts
const BASE = "/api/app/qc/issue";
const ROLL_LINE = { unit: "ROLL", ratio: 500, item_unit: "PCS" };
const READ = PERMISSIONS.qc.issueRead;

fakeS3Storage();

const token = (perms: string[]) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });
const tokens = { full: "", noRelease: "", noReverse: "", importOnly: "", none: "" };
beforeAll(async () => {
    const all = [READ, PERMISSIONS.qc.issueReturn, PERMISSIONS.qc.issueRelease, PERMISSIONS.qc.issueReverse];
    tokens.full = await token([...all, ...LOCAL_PURCHASE_KEYS]);
    tokens.noRelease = await token([READ, PERMISSIONS.qc.issueReverse, ...LOCAL_PURCHASE_KEYS]);
    tokens.noReverse = await token([READ, PERMISSIONS.qc.issueRelease, ...LOCAL_PURCHASE_KEYS]);
    tokens.importOnly = await token([...all, "purchase:po:import:read"]);
    tokens.none = await token([]);
});
beforeEach(cleanupDirectScenario);
afterEach(cleanupDirectScenario);

const post = (t: string, path: string, payload: unknown) =>
    app.request(path, { method: "POST", headers: { Authorization: `Bearer ${t}`, "content-type": "application/json" }, body: JSON.stringify(payload) });
type IssueJson = { code?: string; data: { slug: string; version: number; replayed?: boolean; items?: Array<{ slug: string; released_qty?: number; releases?: Array<{ slug: string }> }> } };
const body = async (response: Response) => (await response.json()) as IssueJson;

/** A LOAN of 1 ROLL (item SHR-10, 500 PCS) of a lot decided GOOD 3, with 0.6 ROLL returned: the state in which a release is possible. */
const seedLoan = async (category?: "LOCAL" | "IMPORT") => {
    const ctx = await seedItemQcContext({ ordered: [3], lines: [ROLL_LINE], ...(category && { category }) });
    const created = await shipToQc(ctx, 3);
    await receiveAtQc(ctx, created.slug, [{ qty: 3 }]);
    const counted = await countAllLots(created.slug);
    const lot = counted.items![0]!.lots[0]!;
    await incomingService.recordDecisions(created.slug, {
        expected_version: counted.version, idempotency_key: crypto.randomUUID(),
        decision_items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, good_qty: 3, reject_qty: 0 }],
    }, SYSTEM_ACTOR);
    const lotRow = await prisma.qCLot.findUniqueOrThrow({ where: { slug: lot.slug } });
    const { issue } = await issueService.create({
        type: "LOAN", purpose: "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab QC", custodian_location: "Lab R&D", due_date: jakartaDate(7),
        idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.slug, expected_lot_version: lotRow.version, source_condition: "GOOD", qty: 1 }],
    }, SYSTEM_ACTOR);
    const itemSlug = issue.items![0]!.slug;
    const lotNow = await prisma.qCLot.findUniqueOrThrow({ where: { slug: lot.slug } });
    const { issue: returned } = await issueService.recordReturns(issue.slug, {
        expected_version: issue.version, idempotency_key: crypto.randomUUID(), event_items: [{ issue_item_slug: itemSlug, qty: 0.6, expected_lot_version: lotNow.version }],
    }, SYSTEM_ACTOR);
    return { ctx, issueSlug: returned.slug, itemSlug, version: returned.version, lotSlug: lot.slug };
};
type Loan = Awaited<ReturnType<typeof seedLoan>>;
const releaseBody = (loan: Loan, overrides: Record<string, unknown> = {}) => ({
    expected_version: loan.version, idempotency_key: crypto.randomUUID(), issue_item_slug: loan.itemSlug, qty: 0.6, reason: "Lolos pemeriksaan ulang", ...overrides,
});
const reverseBody = (version: number, overrides: Record<string, unknown> = {}) => ({ expected_version: version, idempotency_key: crypto.randomUUID(), reason: "Salah rilis", ...overrides });
const releasesUrl = (loan: Loan) => `${BASE}/${loan.issueSlug}/releases`;
const movementCount = (loan: Loan) => prisma.itemStockMovement.count({ where: { item_id: loan.ctx.po.item_ids[0]! } });
const logged = (needle: string) => prisma.loggingActivity.count({ where: { description: { contains: needle } } });

describe("authentication (401)", () => {
    test("the release and its reversal answer 401 without a token", async () => {
        expect((await app.request(`${BASE}/qcg-x/releases`, { method: "POST", body: "{}" })).status).toBe(401);
        expect((await app.request(`${BASE}/qcg-x/releases/qcrl-x/reverse`, { method: "POST", body: "{}" })).status).toBe(401);
    });
});

describe("permission keys (403, N6)", () => {
    test("without qc:issue:release → 403 on the release; without qc:issue:reverse → 403 on its reversal; a token with no key → 403", async () => {
        const loan = await seedLoan();
        const before = await movementCount(loan);
        expect((await post(tokens.noRelease, releasesUrl(loan), releaseBody(loan))).status).toBe(403);
        expect((await post(tokens.none, releasesUrl(loan), releaseBody(loan))).status).toBe(403);

        const released = await post(tokens.full, releasesUrl(loan), releaseBody(loan));
        expect(released.status).toBe(201);
        const doc = (await body(released)).data;
        const releaseSlug = doc.items![0]!.releases![0]!.slug;
        const url = `${releasesUrl(loan)}/${releaseSlug}/reverse`;
        expect((await post(tokens.noReverse, url, reverseBody(doc.version))).status).toBe(403);
        expect((await post(tokens.none, url, reverseBody(doc.version))).status).toBe(403);
        expect(await movementCount(loan)).toBe(before + 2);
    });

    test("a document of another PO category → 403 on both writes (category action read)", async () => {
        const loan = await seedLoan();
        const before = await movementCount(loan);
        expect((await post(tokens.importOnly, releasesUrl(loan), releaseBody(loan))).status).toBe(403);
        const released = await post(tokens.full, releasesUrl(loan), releaseBody(loan));
        const doc = (await body(released)).data;
        const url = `${releasesUrl(loan)}/${doc.items![0]!.releases![0]!.slug}/reverse`;
        expect((await post(tokens.importOnly, url, reverseBody(doc.version))).status).toBe(403);
        expect(await movementCount(loan)).toBe(before + 2);
    });

    test("an unknown goods issue → 404", async () => {
        const loan = await seedLoan();
        expect((await post(tokens.full, `${BASE}/qcg-unknown/releases`, releaseBody(loan))).status).toBe(404);
    });
});

describe("body validation at the route (400)", () => {
    test("qty 0 and qty with 3 decimals → 400 before the service; no posting", async () => {
        const loan = await seedLoan();
        const before = await movementCount(loan);
        for (const qty of [0, 0.125, -1]) {
            const res = await post(tokens.full, releasesUrl(loan), releaseBody(loan, { qty }));
            expect(res.status).toBe(400);
            expect((await body(res)).code).toBe("VALIDATION_ERROR");
        }
        expect((await post(tokens.full, releasesUrl(loan), releaseBody(loan, { reason: "" }))).status).toBe(400);
        expect((await post(tokens.full, releasesUrl(loan), { ...releaseBody(loan), extra: 1 })).status).toBe(400);
        expect((await post(tokens.full, `${releasesUrl(loan)}/qcrl-x/reverse`, reverseBody(loan.version, { reason: "" }))).status).toBe(400);
        expect(await movementCount(loan)).toBe(before);
    });

    test("a quantity above returned − released → 422 QC_RELEASE_QTY_INVALID", async () => {
        const loan = await seedLoan();
        const res = await post(tokens.full, releasesUrl(loan), releaseBody(loan, { qty: 0.7 }));
        expect(res.status).toBe(422);
        expect((await body(res)).code).toBe("QC_RELEASE_QTY_INVALID");
    });
});

describe("release and reversal: replay, conflict, stale version, activity log", () => {
    test("201 with the detail; the same key and payload replays 200 with no second posting and no second log line", async () => {
        const loan = await seedLoan();
        const payload = releaseBody(loan);
        const before = await movementCount(loan);
        const first = await post(tokens.full, releasesUrl(loan), payload);
        expect(first.status).toBe(201);
        const doc = (await body(first)).data;
        expect(ResponseQCIssueSchema.safeParse(doc).success).toBe(true);
        expect(doc.replayed).toBe(false);
        expect(doc.items![0]!.released_qty).toBe(0.6);
        const afterFirst = await movementCount(loan);
        expect(afterFirst).toBe(before + 2);
        expect(await logged(loan.issueSlug)).toBe(1); // the setup services write no log; the route writes one line

        const retry = await post(tokens.full, releasesUrl(loan), payload);
        expect(retry.status).toBe(200);
        expect((await body(retry)).data.replayed).toBe(true);
        expect(await movementCount(loan)).toBe(afterFirst);
        expect(await prisma.qCIssueRelease.count()).toBe(1);
        expect(await logged(loan.issueSlug)).toBe(1);
    });

    test("the same key with another payload → 409 IDEMPOTENCY_CONFLICT", async () => {
        const loan = await seedLoan();
        const payload = releaseBody(loan);
        expect((await post(tokens.full, releasesUrl(loan), payload)).status).toBe(201);
        const res = await post(tokens.full, releasesUrl(loan), { ...payload, qty: 0.5 });
        expect(res.status).toBe(409);
        expect((await body(res)).code).toBe("IDEMPOTENCY_CONFLICT");
        expect(await prisma.qCIssueRelease.count()).toBe(1);
    });

    test("a stale expected_version → 409 STALE_VERSION on the release and on the reversal", async () => {
        const loan = await seedLoan();
        const stale = await post(tokens.full, releasesUrl(loan), releaseBody(loan, { expected_version: loan.version - 1 }));
        expect(stale.status).toBe(409);
        expect((await body(stale)).code).toBe("STALE_VERSION");

        const doc = (await body(await post(tokens.full, releasesUrl(loan), releaseBody(loan)))).data;
        const url = `${releasesUrl(loan)}/${doc.items![0]!.releases![0]!.slug}/reverse`;
        const staleReverse = await post(tokens.full, url, reverseBody(loan.version));
        expect(staleReverse.status).toBe(409);
        expect((await body(staleReverse)).code).toBe("STALE_VERSION");
    });

    test("the reversal: 201, the same key replays 200 once, a second reversal → 409 QC_RELEASE_ALREADY_REVERSED, one log line per write", async () => {
        const loan = await seedLoan();
        const doc = (await body(await post(tokens.full, releasesUrl(loan), releaseBody(loan)))).data;
        const releaseSlug = doc.items![0]!.releases![0]!.slug;
        const url = `${releasesUrl(loan)}/${releaseSlug}/reverse`;
        const payload = reverseBody(doc.version);
        const before = await movementCount(loan);

        const reversed = await post(tokens.full, url, payload);
        expect(reversed.status).toBe(201);
        const after = (await body(reversed)).data;
        expect(after.items![0]!.released_qty).toBe(0);
        expect(await movementCount(loan)).toBe(before + 2);
        expect(await logged(releaseSlug)).toBe(1);
        expect(await logged(loan.issueSlug)).toBe(2);

        const retry = await post(tokens.full, url, payload);
        expect(retry.status).toBe(200);
        expect(await movementCount(loan)).toBe(before + 2);
        expect(await logged(loan.issueSlug)).toBe(2);

        const again = await post(tokens.full, url, reverseBody(after.version));
        expect(again.status).toBe(409);
        expect((await body(again)).code).toBe("QC_RELEASE_ALREADY_REVERSED");
        expect((await post(tokens.full, `${releasesUrl(loan)}/qcrl-unknown/reverse`, reverseBody(after.version))).status).toBe(404);
    });
});

// S14: an act-as session needs a real session row, so the refusal of both routes is proved in
// src/test/middleware/forbid-act-as.routes.test.ts (a real act-as token for each guarded route, plus the guard-list equality).
