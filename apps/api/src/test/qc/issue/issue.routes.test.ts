import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseQCIssueSchema } from "@erp/shared/qc/issue/issue.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { addDays, cleanupIssueLots, jakartaToday, LOCAL_PURCHASE_KEYS, lotVersion, seedCountedLot, type IssueLot } from "./issue.item.fixture.js";

// Q07 Langkah 4: every Goods Issue route has a validator, a permission, and an activity log on mutation.
// Back-merge T7: the lot is an item lot (receive and count services); the stock is the item ledger. The assertions stay.
const jakartaDate = (offsetDays = 0): string => (offsetDays === 0 ? jakartaToday() : addDays(offsetDays));
const cleanupDirectScenario = async () => {
    await cleanupIssueLots();
    await ensureQcWarehouse();
};
const BASE = "/api/app/qc/issue";
const ALL_PERMS = getAllPermissions().map((permission) => permission.key);
const ISSUE_KEYS = [PERMISSIONS.qc.issueRead, PERMISSIONS.qc.issueWrite, PERMISSIONS.qc.issueReturn, PERMISSIONS.qc.issueSettle, PERMISSIONS.qc.issueReverse];
const tokens = { super: "", none: "", readOnly: "", staff: "" };
const token = (perms: string[], is_system = false, sub = TEST_STAFF_ID) =>
    encryptAccess({ sub, role: is_system ? "superadmin" : "staff", perms, is_system, email: is_system ? "superadmin@test.local" : "staff@test.local" });

beforeAll(async () => {
    tokens.super = await token(ALL_PERMS, true, TEST_SUPERADMIN_ID);
    tokens.none = await token([]);
    tokens.readOnly = await token([PERMISSIONS.qc.issueRead, ...LOCAL_PURCHASE_KEYS]);
    tokens.staff = await token([...ISSUE_KEYS, ...LOCAL_PURCHASE_KEYS]);
});
let lot: IssueLot;
/** The lot version after the count: the request bodies below carry it, and each posting raises it by one. */
let v0 = 0;
beforeEach(async () => {
    await cleanupDirectScenario();
    lot = await seedCountedLot({ qty: 20 });
    v0 = await lotVersion(lot);
});
afterEach(cleanupDirectScenario);

const json = (t: string) => ({ Authorization: `Bearer ${t}`, "content-type": "application/json" });
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const send = (t: string, path: string, payload: Record<string, unknown>) =>
    app.request(path, { method: "POST", headers: json(t), body: JSON.stringify(payload) });
const loanBody = (overrides: Record<string, unknown> = {}) => ({
    type: "LOAN", purpose: "CUSTOMS", occurred_on: jakartaDate(), recipient_name: "Petugas Bea Cukai", custodian_location: "Kantor BC",
    due_date: jakartaDate(3), idempotency_key: crypto.randomUUID(),
    items: [{ lot_slug: lot.lot_slug, expected_lot_version: v0, source_condition: "HOLD", qty: 5 }],
    ...overrides,
});
type IssueBody = { data: { slug: string; version: number; status: string; items?: Array<{ slug: string; returns: Array<{ slug: string }>; settlements: Array<{ slug: string }> }> } };

describe("POST /qc/issue", () => {
    test("401, 403 without qc:issue:write, 422 for invalid combinations, 201 then 200 on retry", async () => {
        expect((await app.request(BASE, { method: "POST", body: JSON.stringify(loanBody()) })).status).toBe(401);
        expect((await send(tokens.none, BASE, loanBody())).status).toBe(403);
        expect((await send(tokens.readOnly, BASE, loanBody())).status).toBe(403);
        expect((await send(tokens.staff, BASE, loanBody({ purpose: "OTHER" }))).status).toBe(422);
        expect((await send(tokens.staff, BASE, loanBody({ type: "CONSUMPTION", due_date: undefined }))).status).toBe(422);
        expect((await send(tokens.staff, BASE, loanBody({ due_date: jakartaDate(-5) }))).status).toBe(422);
        expect((await send(tokens.staff, BASE, loanBody({ status: "SETTLED" }))).status).toBe(422);
        expect((await send(tokens.staff, BASE, loanBody({
            items: [{ lot_slug: lot.lot_slug, expected_lot_version: v0, source_condition: "HOLD", qty: 1 }, { lot_slug: lot.lot_slug, expected_lot_version: v0, source_condition: "HOLD", qty: 1 }],
        }))).status).toBe(422);
        // Review r1 F1: REJECT stock stays in QC custody.
        const reject = await send(tokens.staff, BASE, loanBody({ items: [{ lot_slug: lot.lot_slug, expected_lot_version: v0, source_condition: "REJECT", qty: 1 }] }));
        expect(reject.status).toBe(422);
        expect(await reject.json()).toMatchObject({ code: "VALIDATION_ERROR" });
        const payload = loanBody();
        const first = await send(tokens.staff, BASE, payload);
        expect(first.status).toBe(201);
        const created = await first.json() as IssueBody;
        expect(ResponseQCIssueSchema.safeParse(created.data).success).toBe(true);
        expect((await send(tokens.staff, BASE, payload)).status).toBe(200);
        expect((await send(tokens.staff, BASE, { ...payload, recipient_name: "Lain" })).status).toBe(409);
        expect(await prisma.loggingActivity.count({ where: { description: { contains: created.data.slug } } })).toBe(1);
    });
});

describe("GET and event routes /qc/issue", () => {
    const POSTING = { expected_version: 1, idempotency_key: crypto.randomUUID() };
    const REVERSAL = { ...POSTING, reason: "Salah" };
    const EVENT = { ...POSTING, reason: "Rusak", event_items: [{ issue_item_slug: "qcgi-any", qty: 1, expected_lot_version: 1 }] };
    const { issueRead, issueWrite, issueReturn, issueSettle, issueReverse } = PERMISSIONS.qc;
    test.each([
        ["list", "", null, issueRead], ["detail", "/:slug", null, issueRead], ["create", "", POSTING, issueWrite],
        ["return", "/:slug/returns", EVENT, issueReturn], ["settlement", "/:slug/settlements", EVENT, issueSettle],
        ["reversal", "/:slug/reverse", REVERSAL, issueReverse], ["reversal of a return", "/:slug/returns/qcgr-any/reverse", REVERSAL, issueReverse],
        ["reversal of a settlement", "/:slug/settlements/qcgs-any/reverse", REVERSAL, issueReverse],
    ] as const)("%s: 401 without a token, 403 without its own key, and nothing changes", async (_name, route, payload, key) => {
        const { data } = await (await send(tokens.staff, BASE, loanBody())).json() as IssueBody;
        const path = `${BASE}${route.replace(":slug", data.slug)}`;
        const request = (headers: Record<string, string>) =>
            app.request(path, payload ? { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(payload) } : { headers });
        const stateOf = async () => [await prisma.qCIssue.findMany({ select: { status: true, version: true } }), await prisma.itemStockMovement.count({ where: { item_id: lot.item_id } })];
        const before = await stateOf();
        const others = await token([...ISSUE_KEYS.filter((candidate) => candidate !== key), ...LOCAL_PURCHASE_KEYS]);

        expect((await request({})).status).toBe(401);
        expect((await request(auth(others))).status).toBe(403);
        expect(await stateOf()).toEqual(before);
    });

    test("special-test api.md: the list row gives lot_code and no special_test, the detail adds reversal_blocked; 401 on both reads", async () => {
        const { data } = await (await send(tokens.staff, BASE, loanBody())).json() as IssueBody;
        const lotCode = (await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_id }, select: { lot_code: true } })).lot_code;

        const list = await app.request(`${BASE}?lot_slug=${lot.lot_slug}`, { headers: auth(tokens.readOnly) });
        const detail = await app.request(`${BASE}/${data.slug}`, { headers: auth(tokens.readOnly) });

        expect([list.status, detail.status]).toEqual([200, 200]);
        const [row] = ((await list.json()) as { data: { items: Array<Record<string, unknown>> } }).data.items;
        expect(ResponseQCIssueSchema.safeParse(row).success).toBe(true);
        expect([row?.lot_code, row && "special_test" in row, row && "reversal_blocked" in row]).toEqual([lotCode, false, false]);
        const read = ((await detail.json()) as { data: Record<string, unknown> }).data;
        expect(ResponseQCIssueSchema.safeParse(read).success).toBe(true);
        expect([read.lot_code, "special_test" in read, read.reversal_blocked]).toEqual([lotCode, false, null]);
        expect((await app.request(`${BASE}?lot_slug=${lot.lot_slug}`)).status).toBe(401);
        expect((await app.request(`${BASE}/${data.slug}`)).status).toBe(401);
    });

    test("list take: 500 is accepted, 501 is 422 VALIDATION_ERROR, and no take answers 25 (ADR 0026)", async () => {
        const take = (search: string) => app.request(`${BASE}${search}`, { headers: auth(tokens.readOnly) });
        const max = await take("?take=500");
        expect(max.status).toBe(200);
        expect(((await max.json()) as { data: { take: number } }).data.take).toBe(500);
        const over = await take("?take=501");
        expect(over.status).toBe(422);
        expect(((await over.json()) as { code: string }).code).toBe("VALIDATION_ERROR");
        expect(((await (await take("")).json()) as { data: { take: number } }).data.take).toBe(25);
    });

    test("read needs qc:issue:read; returns, settlements, and reversals need their own keys", async () => {
        const created = await (await send(tokens.staff, BASE, loanBody())).json() as IssueBody;
        const slug = created.data.slug;
        const itemSlug = created.data.items![0]!.slug;
        const list = await app.request(`${BASE}?lot_slug=${lot.lot_slug}`, { headers: auth(tokens.readOnly) });
        expect(list.status).toBe(200);
        expect(((await list.json()) as { data: { items: Array<{ slug: string }> } }).data.items.map((item) => item.slug)).toEqual([slug]);
        expect((await app.request(`${BASE}/${slug}`, { headers: auth(tokens.readOnly) })).status).toBe(200);
        expect((await app.request(`${BASE}/${slug}`, { headers: auth(tokens.none) })).status).toBe(403);
        expect((await app.request(`${BASE}/qcg-unknown`, { headers: auth(tokens.staff) })).status).toBe(404);

        const returnBody = { expected_version: 1, idempotency_key: crypto.randomUUID(), event_items: [{ issue_item_slug: itemSlug, qty: 2, expected_lot_version: v0 + 1 }] };
        expect((await send(tokens.readOnly, `${BASE}/${slug}/returns`, returnBody)).status).toBe(403);
        const returned = await send(tokens.staff, `${BASE}/${slug}/returns`, returnBody);
        expect(returned.status).toBe(201);
        const returnedBody = await returned.json() as IssueBody;
        expect(returnedBody.data.status).toBe("PARTIALLY_RETURNED");
        expect((await send(tokens.staff, `${BASE}/${slug}/returns`, returnBody)).status).toBe(200);

        const settleBody = { expected_version: returnedBody.data.version, idempotency_key: crypto.randomUUID(), event_items: [{ issue_item_slug: itemSlug, qty: 1, expected_lot_version: v0 + 2 }] };
        expect((await send(tokens.staff, `${BASE}/${slug}/settlements`, settleBody)).status).toBe(422);
        const settled = await send(tokens.staff, `${BASE}/${slug}/settlements`, { ...settleBody, reason: "Rusak di lokasi" });
        expect(settled.status).toBe(201);
        const settledBody = await settled.json() as IssueBody;

        const settlementSlug = settledBody.data.items![0]!.settlements[0]!.slug;
        const reverseBody = { expected_version: settledBody.data.version, idempotency_key: crypto.randomUUID(), reason: "Salah" };
        expect((await send(tokens.readOnly, `${BASE}/${slug}/settlements/${settlementSlug}/reverse`, reverseBody)).status).toBe(403);
        const reversedSettlement = await send(tokens.staff, `${BASE}/${slug}/settlements/${settlementSlug}/reverse`, reverseBody);
        expect(reversedSettlement.status).toBe(201);
        const afterSettlement = await reversedSettlement.json() as IssueBody;
        const returnSlug = afterSettlement.data.items![0]!.returns[0]!.slug;
        const reversedReturn = await send(tokens.staff, `${BASE}/${slug}/returns/${returnSlug}/reverse`, {
            expected_version: afterSettlement.data.version, idempotency_key: crypto.randomUUID(), reason: "Salah",
        });
        expect(reversedReturn.status).toBe(201);
        const afterReturn = await reversedReturn.json() as IssueBody;
        const reversed = await send(tokens.staff, `${BASE}/${slug}/reverse`, { expected_version: afterReturn.data.version, idempotency_key: crypto.randomUUID(), reason: "Batal" });
        expect(reversed.status).toBe(201);
        expect(ResponseQCIssueSchema.safeParse(((await reversed.json()) as IssueBody).data).success).toBe(true);
        expect((await send(tokens.staff, `${BASE}/${slug}/reverse`, { expected_version: 1, idempotency_key: crypto.randomUUID() })).status).toBe(422);
    });
});

// BR5, AC11: the S4-2c exits are removed. "Lepas ke Good" and its reversal have no route, so even a system token gets 404 from the router.
describe("AC11: the removed S4-2c routes answer 404", () => {
    const body = { expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Salah", issue_item_slug: "qcgi-any", qty: 1 };

    test.each([
        ["/:slug/release"], ["/:slug/releases"], ["/:slug/release/qcrl-any/reverse"], ["/:slug/releases/qcrl-any/reverse"],
    ])("POST %s is 404 for a system token and changes no stock", async (route) => {
        const { data } = await (await send(tokens.super, BASE, loanBody())).json() as IssueBody;
        const movements = () => prisma.itemStockMovement.count({ where: { item_id: lot.item_id } });
        const before = await movements();

        const response = await send(tokens.super, `${BASE}${route.replace(":slug", data.slug)}`, body);

        expect(response.status).toBe(404);
        expect(await movements()).toBe(before);
    });

    test("the issue response has no release fields (T22: the contract dropped them)", async () => {
        const { data } = await (await send(tokens.super, BASE, loanBody())).json() as IssueBody;
        expect(data.items?.[0]).not.toHaveProperty("released_qty");
        expect(data.items?.[0]).not.toHaveProperty("releases");
    });
});
