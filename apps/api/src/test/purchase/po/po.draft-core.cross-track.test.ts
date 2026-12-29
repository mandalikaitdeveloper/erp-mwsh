import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { createSigner, type SignerFixture } from "../../forecast/sign-off/sign-off.fixtures.js";
import { tokenFor } from "../../forecast/sign-off/sign-off.route-helpers.js";
import { completeDraftForGate } from "./po-gate.fixture.js";
import { makeDiscountFixture } from "./po-discount.fixture.js";
import { poItemFixture, type PoItemRef } from "./po-item.fixture.js";
import { cleanupDeleteFlow, makeRecommendationDraft } from "./recommendation-approval/recommendation-approval.delete.fixtures.js";

// PU1 T59 (integration): the cross-track proofs that no single track can show alone (T07, T11; BR4, BR10, BR12, BR13, BR19, BR20).
// Every step goes through the HTTP routes: the draft save (be-draft), the read (be-read), the bulk submit (be-submit), and the
// Recommendation approve (be-basis + be-totals). The service rules have their own files in this folder.
const fx = makeDiscountFixture("pdxt");
const second = poItemFixture(`${fx.run}x-`);
const YEAR = 2087;
const INHERITED_POLICY_REVISION = "inherited:enabled";
let secondItem: PoItemRef;
let manager: SignerFixture;
let approveToken = "";
let writeToken = "";
let orderToken = "";
const bulkKeys: string[] = [];
const staff = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: fx.actor });

const call = (token: string, method: string, path: string, body?: unknown) => app.request(`/api/app/purchase/po${path}`, {
    method,
    headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});
const dataOf = async <T>(res: Response, status = 200): Promise<T> => {
    expect(res.status).toBe(status);
    return ((await res.json()) as { data: T }).data;
};

type Line = Record<string, unknown>;
type Created = { slug: string; version: number };
type HistoryRow = { type: string; actor: string; reason: string | null; changes: Array<{ field: string; line_slug: string | null; before: unknown; after: unknown }>; unit_label?: string; approver_name?: string | null };
type Detail = {
    priority_summary: string | null;
    blockers: Array<{ cause: string; owners: string[]; action: string }>;
    items: Array<{ slug: string; item_id?: string }>;
    line_details: Record<string, { priority: string }>;
};
const line = (extra: Line = {}): Line => ({ ...(fx.draftBody().items[0] as Line), ...extra });
const secondLine = (extra: Line = {}): Line => ({ ...line(), item_id: secondItem.id, unit_id: secondItem.unitId, ...extra });
const createBody = (items: Line[], extra: Line = {}) => ({ supplier_slug: fx.run, po_date: new Date().toISOString().slice(0, 10), items, idempotency_key: randomUUID(), ...extra });
const replaceBody = (draft: Created, items: Line[], extra: Line = {}) => ({ supplier_slug: fx.run, items, expected_version: draft.version, ...extra });
const createDraftRoute = async (items: Line[], extra: Line = {}) => dataOf<Created>(await call(writeToken, "POST", "", createBody(items, extra)), 201);
const history = async (slug: string, token = writeToken) => (await dataOf<{ items: HistoryRow[] }>(await call(token, "GET", `/${slug}/history`))).items;
const detailOf = async (slug: string) => dataOf<Detail>(await call(writeToken, "GET", `/${slug}`));
const bulkSubmit = async (drafts: Created[]) => {
    const key = randomUUID();
    bulkKeys.push(key);
    return dataOf<{ submitted_count: number; failed_count: number; results: Array<{ slug: string; outcome: string; code: string | null }> }>(await call(orderToken, "POST", "/bulk-submit", {
        items: drafts.map((draft) => ({ slug: draft.slug, expected_version: draft.version })), expected_policy_revision: INHERITED_POLICY_REVISION, idempotency_key: key,
    }));
};
const versionOf = async (slug: string) => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { version: true } })).version;

async function cleanup(): Promise<void> {
    await prisma.purchaseOrderBulkRequest.deleteMany({ where: { idempotency_key: { in: bulkKeys } } });
    bulkKeys.length = 0;
    await cleanupDeleteFlow();
    // The supplier of `fx` restricts on the supplier link of the second item, so the link goes first.
    await prisma.itemSupplier.deleteMany({ where: { item: { sku: { startsWith: `${fx.run}x-` } } } });
    await fx.cleanup();
    await second.cleanup();
}

// A test database has no release stamp, so the approve endpoint answers 503 until this fixture sets it (N9).
useApprovalRelease();
beforeAll(async () => {
    writeToken = await staff(["purchase:po:local:write", "purchase:po:local:read"]);
    orderToken = await staff(["purchase:po:local:write", "purchase:po:local:read", "purchase:po:local:order"]);
});
beforeEach(async () => {
    await cleanup();
    await fx.setup();
    const supplier = await prisma.supplier.findFirstOrThrow({ where: { code: fx.code } });
    secondItem = await second.createItem(`${fx.run}x-RM2`);
    await second.linkSupplier(secondItem.id, supplier.id, 1000);
});
afterEach(async () => { await prisma.purchaseOrderBulkRequest.deleteMany({ where: { idempotency_key: { in: bulkKeys } } }); });
afterAll(cleanup);

describe("AC16, AC31, BR13: a replace through PUT, then GET /:slug/history", () => {
    test("AC16: a price change from 1500 to 1450 shows one DRAFT_UPDATED row with the actor, before, and after", async () => {
        const draft = await createDraftRoute([line({ unit_price: 1500 })]);

        await dataOf(await call(writeToken, "PUT", `/${draft.slug}`, replaceBody(draft, [line({ unit_price: 1450 })])));

        const rows = (await history(draft.slug)).filter((row) => row.type === "DRAFT_UPDATED");
        expect(rows).toHaveLength(1);
        expect(rows[0]?.actor).toBe(fx.actor);
        expect(rows[0]?.changes.filter((change) => change.field === "unit_price")).toEqual([
            { field: "unit_price", line_slug: expect.any(String), before: "1500.0000", after: "1450.0000" },
        ]);
    });

    test("AC31: an ETA change from 10 Jan 2027 to 15 Jan 2027 without a reason saves and shows the two dates with an empty reason", async () => {
        const draft = await createDraftRoute([line()], { expected_delivery_date: "2027-01-10" });

        await dataOf(await call(writeToken, "PUT", `/${draft.slug}`, replaceBody(draft, [line()], { expected_delivery_date: "2027-01-15" })));

        const rows = (await history(draft.slug)).filter((row) => row.type === "DRAFT_UPDATED");
        expect(rows).toHaveLength(1);
        expect(rows[0]?.reason).toBeNull();
        expect(rows[0]?.changes).toEqual([{ field: "expected_delivery_date", line_slug: null, before: "2027-01-10", after: "2027-01-15" }]);
    });

    test("a draft saved through POST / shows its DRAFT_CREATED row first, then the replace row", async () => {
        const draft = await createDraftRoute([line({ unit_price: 1500 })]);
        await dataOf(await call(writeToken, "PUT", `/${draft.slug}`, replaceBody(draft, [line({ unit_price: 1450 })])));

        const types = (await history(draft.slug)).map((row) => row.type);

        // The list is newest first.
        expect(types).toEqual(["DRAFT_UPDATED", "DRAFT_CREATED"]);
    });
});

describe("AC35, BR20: the Recommendation approve, then GET /:slug/history", () => {
    test("each Draft PO that the approve made shows DRAFT_GENERATED as its first row with the unit label and the approver name", async () => {
        manager = await createSigner("pdxt-manager");
        approveToken = await tokenFor(manager, ["forecast:rm:approve"]);
        const readToken = await tokenFor(manager, ["purchase:po:local:read"]);

        const { po, approveResponse } = await makeRecommendationDraft({ year: YEAR, months: [7], approveToken });

        const rows = await history(po.slug, readToken);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ type: "DRAFT_GENERATED", reason: null, unit_label: approveResponse.results[0]!.label });
        expect(typeof rows[0]?.approver_name).toBe("string");
        expect(rows[0]?.actor).not.toBe(manager.email);
    });
});

describe("AC23, BR4, BR19: Priority of a manual draft through the routes", () => {
    test("no Priority chosen reads NON_PRIORITY on both lines and the summary; line 1 set to PRIORITY gives MIXED", async () => {
        const draft = await createDraftRoute([line(), secondLine()]);

        const before = await detailOf(draft.slug);

        expect(before.priority_summary).toBe("NON_PRIORITY");
        expect(Object.values(before.line_details).map((detail) => detail.priority)).toEqual(["NON_PRIORITY", "NON_PRIORITY"]);

        await dataOf(await call(writeToken, "PUT", `/${draft.slug}`, replaceBody(draft, [line({ priority: "PRIORITY" }), secondLine()])));

        const after = await detailOf(draft.slug);
        expect(after.priority_summary).toBe("MIXED");
        expect(Object.values(after.line_details).map((detail) => detail.priority).sort()).toEqual(["NON_PRIORITY", "PRIORITY"]);
    });
});

describe("AC12, BR10: the blockers of a draft saved through POST /", () => {
    test("a line without quantity and price, no ETA, and no payment term give the 3 blockers, each with the owner PURCHASE_STAFF and an action", async () => {
        const draft = await createDraftRoute([{ item_id: fx.item().id, unit_id: fx.item().unitId }]);

        const data = await detailOf(draft.slug);

        expect(data.blockers.map((blocker) => blocker.cause)).toEqual(["LINES_INCOMPLETE", "ETA_MISSING", "PAYMENT_TERMS_INVALID"]);
        for (const blocker of data.blockers) {
            expect(blocker.owners).toEqual(["PURCHASE_STAFF"]);
            expect(blocker.action.length).toBeGreaterThan(0);
        }
    });
});

describe("AC14, BR12, BR13: the bulk submit of drafts saved through POST /", () => {
    test("incomplete drafts fail with PO_INCOMPLETE and stay DRAFT; a complete draft is SUBMITTED and its history shows SUBMITTED", async () => {
        const incompleteA = await createDraftRoute([{ item_id: fx.item().id, unit_id: fx.item().unitId }]);
        const incompleteB = await createDraftRoute([line({ unit_price: null })]);
        const complete = await createDraftRoute([line()], { expected_delivery_date: "2027-01-10" });
        await completeDraftForGate(complete.slug);
        const completeVersion = await versionOf(complete.slug);

        const result = await bulkSubmit([incompleteA, incompleteB, { slug: complete.slug, version: completeVersion }]);

        expect(result).toMatchObject({ submitted_count: 1, failed_count: 2 });
        expect(result.results.map((row) => [row.slug, row.outcome, row.code])).toEqual([
            [incompleteA.slug, "FAILED", "PO_INCOMPLETE"],
            [incompleteB.slug, "FAILED", "PO_INCOMPLETE"],
            [complete.slug, "SUBMITTED", null],
        ]);
        for (const draft of [incompleteA, incompleteB]) {
            expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug }, select: { status: true } })).status).toBe("DRAFT");
        }
        const types = (await history(complete.slug)).map((row) => row.type);
        expect(types).toContain("SUBMITTED");
        expect(types).toContain("DRAFT_CREATED");
    });
});
