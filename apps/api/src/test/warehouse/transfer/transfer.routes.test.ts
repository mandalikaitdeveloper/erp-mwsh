import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { forbidActAs } from "../../../middleware/act-as.js";
import { ResponseStockTransferListSchema, ResponseStockTransferPrintDataSchema, ResponseStockTransferSchema, ResponseStockTransferWarehouseOptionSchema } from "../../../modules/application/warehouse/transfer/transfer.schema.js";
import { ensureSystemWarehouse, resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { transfers } from "../../fixtures/transfer-api.js";
import { TRF_PREFIX, actorOf, cleanupTransferFixtures, itemBalance, seedItemStock, seedTransferFixture, type TransferFixture } from "../../fixtures/transfer.js";
import { cleanupLegacyTransferCatalog, newLegacyTransfer, seedLegacyCatalog } from "../../fixtures/legacy-rows.js";
import { PERM, cleanupOpnames, cleanupRbacFixtures, createPerson, postItemOpname, type Person } from "../stock-opname/fixtures.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";

const BASE = "/api/app/warehouse/transfer";
const P = PERMISSIONS.warehouse;
const ALL_KEYS = getAllPermissions().map((permission) => permission.key);
const TRANSFER_KEYS = [P.transferRead, P.transferWrite, P.transferPrepare, P.transferApproveSend, P.transferSend, P.transferReceive, P.transferApproveReceive, P.transferApproveLoss];

let system: string;
let fx: TransferFixture;
// Every token holds `warehouse:read` (scope: all Warehouses, BR32) so these suites keep testing the permission and business rules;
// the scope itself is tested in transfer.scope.routes.test.ts.
const tokenWith = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [...new Set([...perms, P.read])], is_system: false, email: "staff@test.local" });

beforeAll(async () => { system = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_KEYS, is_system: true, email: "superadmin@test.local" }); });
beforeEach(async () => { await cleanupTransferFixtures(); await resetTransferPolicy(); await ensureSystemWarehouse(); fx = await seedTransferFixture(); });
afterEach(async () => { await cleanupTransferFixtures(); await resetTransferPolicy(); });

// The drafts of the suites below are ITEM documents (BR49): they reserve GOOD stock of the item master at the source.
// The reduction suite seeds its own stock, so this seed is a helper, not a global hook.
const seedDraftStock = () => seedItemStock(fx.itemRm, "RM", fx.source.id, 100);

const key = () => crypto.randomUUID();
const call = (method: string, path: string, token: string | null, body?: unknown) =>
    app.request(`${BASE}${path === "/" ? "" : path}`, {
        method,
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
// Writes on an existing transfer need expected_version (D12). callV fills the current version when a flow test leaves it out;
// the schema tests below use `call` to send the body as it is.
const SLUG_WRITE = /^\/([^/]+)\/(?:submit|cancel|prepare|request-send|approve|reject|send|receipts\/[^/]+\/(?:approve|reject)|resolutions\/[^/]+\/(?:confirm|approve|reject|cancel))$/;
const versionOf = async (slug: string) => (await prisma.stockTransfer.findUniqueOrThrow({ where: { slug }, select: { version: true } })).version;
const callV = async (method: string, path: string, token: string | null, body?: Record<string, unknown>) => {
    const slug = SLUG_WRITE.exec(path)?.[1];
    if (slug && body && !("expected_version" in body)) {
        const row = await prisma.stockTransfer.findUnique({ where: { slug }, select: { version: true } });
        if (row) return call(method, path, token, { ...body, expected_version: row.version });
    }
    return call(method, path, token, body);
};
type Body = { success: boolean; data: Record<string, unknown> & { slug: string; version: number; replayed?: boolean; items: Array<{ id: string }>; receipts: Array<{ id: string }>; resolutions: Array<{ id: string; status?: string }> }; code?: string };
const json = async (res: Response) => (await res.json()) as Body;
const draftBody = (over: Record<string, unknown> = {}) => ({
    entity_type: "RM", source_warehouse_slug: fx.source.slug, destination_warehouse_slug: fx.destination.slug,
    items: [{ item_id: fx.itemRm.id, qty: 40 }], idempotency_key: key(), ...over,
});

// One row per endpoint of api.md: [method, path, the one key that opens it, body]. Ids are well-formed, so the
// guard answers before any lookup.
const UUID = "00000000-0000-4000-8000-000000000000";
const ENDPOINTS: Array<[string, string, string | null, unknown]> = [
    ["GET", "/", P.transferRead, undefined],
    ["GET", "/warehouse-options", null, undefined],
    ["GET", "/item-options?source_warehouse_slug=a&entity_type=RM", P.transferWrite, undefined],
    ["GET", "/settings/approval-policy", PERMISSIONS.system.settingsManage, undefined],
    // An empty body stops at the 422 of the schema: the permission test never writes a policy or an activity row (B5-F1).
    ["PUT", "/settings/approval-policy", PERMISSIONS.system.settingsManage, {}],
    ["GET", "/trf-x", null, undefined],
    ["GET", "/trf-x/print?kind=PACKING_LIST", P.transferRead, undefined],
    ["POST", "/", P.transferWrite, {}],
    ["PUT", "/trf-x", P.transferWrite, {}],
    ["POST", "/trf-x/submit", P.transferWrite, {}],
    ["POST", "/trf-x/request-send", P.transferPrepare, {}],
    ["POST", "/trf-x/approve", P.transferApproveSend, {}],
    ["POST", "/trf-x/reject", P.transferApproveSend, {}],
    ["POST", "/trf-x/cancel", P.transferWrite, {}],
    ["POST", "/trf-x/reservation-reductions", P.transferWrite, {}],
    ["POST", "/trf-x/prepare", P.transferPrepare, {}],
    ["POST", "/trf-x/send", P.transferSend, {}],
    ["POST", "/trf-x/receipts", P.transferReceive, {}],
    [`POST`, `/trf-x/receipts/${UUID}/approve`, P.transferApproveReceive, {}],
    [`POST`, `/trf-x/receipts/${UUID}/reject`, P.transferApproveReceive, {}],
    ["POST", "/trf-x/resolutions", P.transferReceive, {}],
    ["POST", `/trf-x/resolutions/${UUID}/confirm`, P.transferSend, {}],
    ["POST", `/trf-x/resolutions/${UUID}/approve`, P.transferApproveLoss, {}],
    ["POST", `/trf-x/resolutions/${UUID}/reject`, P.transferApproveLoss, {}],
    ["POST", `/trf-x/resolutions/${UUID}/cancel`, P.transferReceive, {}],
];

describe("authentication and permission on every endpoint (A01, T02, S01)", () => {
    beforeEach(seedDraftStock);
    test.each(ENDPOINTS)("%s %s answers 401 without a token", async (method, path, _key, body) => {
        expect((await call(method, path, null, body)).status).toBe(401);
    });

    test.each(ENDPOINTS)("%s %s answers 403 for a token with no matching key", async (method, path, needed, body) => {
        const holding = TRANSFER_KEYS.filter((permission) => permission !== needed);
        const res = needed === null
            // Any transfer key opens it (api.md): a token with none of the eight keys is refused.
            ? await call(method, path, await tokenWith(["warehouse:read"]), body)
            : await call(method, path, await tokenWith([...holding, "warehouse:read"]), body);
        expect(res.status).toBe(403);
    });

    test.each(ENDPOINTS.filter(([, , needed]) => needed !== null))("%s %s lets the one right key pass the guard", async (method, path, needed, body) => {
        const res = await call(method, path, await tokenWith([String(needed)]), body);
        expect(res.status).not.toBe(401);
        expect(res.status).not.toBe(403);
    });

    test("AB4: an action key reads the detail and the Warehouse options, but not the list", async () => {
        const created = await json(await call("POST", "/", system, draftBody()));
        for (const permission of TRANSFER_KEYS.filter((candidate) => candidate !== P.transferRead)) {
            const token = await tokenWith([permission]);
            expect((await call("GET", `/${created.data.slug}`, token)).status).toBe(200);
            expect((await call("GET", "/warehouse-options", token)).status).toBe(200);
            expect((await call("GET", "/", token)).status).toBe(403);
        }
        expect((await call("GET", `/${created.data.slug}`, await tokenWith(["warehouse:read"]))).status).toBe(403);
    });
});

describe("draft routes (AC1–AC5, AC26, AB7)", () => {
    beforeEach(seedDraftStock);
    test("POST / creates → 201 with the shared response schema; a replay answers 200 with replayed true and no second log row", async () => {
        const token = await tokenWith([P.transferWrite]);
        const body = draftBody();
        const first = await call("POST", "/", token, body);
        expect(first.status).toBe(201);
        const created = await json(first);
        expect(ResponseStockTransferSchema.safeParse(created.data).success).toBe(true);
        expect(created.data).toMatchObject({ status: "DRAFT", created_by: "staff@test.local" });

        const replay = await call("POST", "/", token, body);
        expect(replay.status).toBe(200);
        expect((await json(replay)).data).toMatchObject({ replayed: true, slug: created.data.slug });
        const logs = await prisma.loggingActivity.findMany({ where: { email: "staff@test.local", activity: "CREATE", description: { contains: String(created.data.document_number) } } });
        expect(logs).toHaveLength(1);
        expect(logs[0]?.description).toContain("Transfer stok dibuat");
    });

    test("AC5: condition HOLD answers 422 VALIDATION_ERROR and stores nothing", async () => {
        const res = await call("POST", "/", system, draftBody({ items: [{ item_id: fx.itemRm.id, stock_condition: "HOLD", qty: 1 }] }));
        expect(res.status).toBe(422);
        expect((await json(res)).code).toBe("VALIDATION_ERROR");
        expect(await prisma.stockTransfer.count({ where: { source_warehouse_id: fx.source.id } })).toBe(0);
    });

    test("AB7: a body with a sent quantity, a status, a balance, or a counter is refused with 422", async () => {
        for (const extra of [{ sent_qty: 40 }, { status: "IN_TRANSIT" }, { balance: 99 }, { created_by: "x@y.z" }]) {
            const res = await call("POST", "/", system, draftBody(extra));
            expect(res.status).toBe(422);
        }
        const created = await json(await call("POST", "/", system, draftBody()));
        for (const extra of [{ sent_qty: 5 }, { prepared_qty: 5 }]) {
            expect((await call("POST", `/${created.data.slug}/prepare`, system, { items: [{ line_id: created.data.items[0]?.id, prepared_qty: 1 }], idempotency_key: key(), ...extra })).status).toBe(422);
        }
        expect(await prisma.stockTransfer.count({ where: { source_warehouse_id: fx.source.id } })).toBe(1);
    });

    test("a duplicate line, a missing idempotency key, and an empty items list answer 422", async () => {
        const line = { item_id: fx.itemRm.id, qty: 1 };
        expect((await call("POST", "/", system, draftBody({ items: [line, line] }))).status).toBe(422);
        expect((await call("POST", "/", system, draftBody({ idempotency_key: "bukan-uuid" }))).status).toBe(422);
        expect((await call("POST", "/", system, draftBody({ items: [] }))).status).toBe(422);
    });

    test("PUT /:slug, submit, and cancel work through the routes; an unknown slug is 404", async () => {
        const created = await json(await call("POST", "/", system, draftBody()));
        const edited = await json(await call("PUT", `/${created.data.slug}`, system, { ...draftBody(), expected_version: created.data.version, notes: "Baru" }));
        expect(edited.data).toMatchObject({ notes: "Baru", version: 2 });
        const submitted = await json(await callV("POST", `/${created.data.slug}/submit`, system, { expected_version: 2, idempotency_key: key() }));
        expect(submitted.data.status).toBe("PACKING_LIST");
        const cancelled = await callV("POST", `/${created.data.slug}/cancel`, system, { reason: "Batal", idempotency_key: key() });
        expect(cancelled.status).toBe(200);
        expect((await call("POST", "/trf-209901-00001/submit", system, { expected_version: 1, idempotency_key: key() })).status).toBe(404);
        expect((await callV("POST", `/${created.data.slug}/cancel`, system, { idempotency_key: key() })).status).toBe(422);
        expect((await callV("POST", `/${created.data.slug}/submit`, system, { idempotency_key: key() })).status).toBe(409);
    });

    test("every write route logs one activity row with the actor email", async () => {
        const before = await prisma.loggingActivity.count({ where: { email: "superadmin@test.local" } });
        const created = await json(await call("POST", "/", system, draftBody()));
        await call("PUT", `/${created.data.slug}`, system, { ...draftBody(), expected_version: 1, notes: "n" });
        await callV("POST", `/${created.data.slug}/submit`, system, { idempotency_key: key() });
        expect(await prisma.loggingActivity.count({ where: { email: "superadmin@test.local" } })).toBe(before + 3);
    });
});

describe("reads (AC35, D10)", () => {
    beforeEach(seedDraftStock);
    test("GET / answers the list schema with the group counts; take above 500 and an unknown status group answer 422", async () => {
        await call("POST", "/", system, draftBody());
        const res = await call("GET", `?source_warehouse=${fx.source.slug}`, await tokenWith([P.transferRead]));
        expect(res.status).toBe(200);
        const parsed = ResponseStockTransferListSchema.safeParse((await json(res)).data);
        expect(parsed.success).toBe(true);
        expect(parsed.success && parsed.data.group_counts.draft).toBe(1);
        expect((await call("GET", "?take=501", system)).status).toBe(422);
        expect((await call("GET", "?status_group=nope", system)).status).toBe(422);
        expect((await call("GET", "?take=500", system)).status).toBe(200);
    });

    test("a list window above 10000 answers 422 on page; the bound itself answers 200 (AC8, AB1)", async () => {
        const over = await call("GET", "?page=501&take=20", await tokenWith([P.transferRead]));
        expect(over.status).toBe(422);
        const body = (await over.json()) as { success: boolean; code: string; details: Array<{ path: Array<string | number>; message: string }> };
        expect(body.success).toBe(false);
        expect(body.code).toBe("VALIDATION_ERROR");
        expect(body.details[0]?.path).toEqual(["page"]);
        expect(body.details[0]?.message).toBe("Halaman melebihi batas data");
        expect((await call("GET", "?page=500&take=20", await tokenWith([P.transferRead]))).status).toBe(200);
        expect((await call("GET", "?page=99999999&take=500", system)).status).toBe(422);
        expect((await call("GET", "?page=501&take=20", null)).status).toBe(401);
    });

    test("static paths are not swallowed by /:slug", async () => {
        const options = await call("GET", "/warehouse-options", system);
        expect(options.status).toBe(200);
        expect(Array.isArray((await json(options)).data)).toBe(true);
        expect((await call("GET", "/tidak-ada", system)).status).toBe(404);
        const items = await call("GET", `/item-options?source_warehouse_slug=${fx.source.slug}&entity_type=RM`, system);
        const itemBody = (await items.json()) as { data: Array<{ sku: string; good_qty: number }> };
        expect(itemBody.data).toEqual([expect.objectContaining({ sku: fx.itemRm.sku, good_qty: 100 })]);
        expect((await call("GET", "/item-options?entity_type=RM", system)).status).toBe(422);
    });

    test("AC100: the list and the detail show a LEGACY document and its lines unchanged (BR49, A30)", async () => {
        // Q23: the history reader of a LEGACY document joins the frozen RM row, so the test needs one (BR14 helper).
        const catalog = await seedLegacyCatalog(Date.now().toString(36));
        try {
            const legacy = await newLegacyTransfer({ entity_type: "RM", source: fx.source, destination: fx.destination, lines: [{ item_id: catalog.rm.id, qty: 7 }], actor: actorOf("bbbbbbbb-0000-0000-0000-0000000100c1", "ac100-maker@test.local") });
            const token = await tokenWith([P.transferRead]);

            const detail = await call("GET", `/${legacy.slug}`, token);
            expect(detail.status).toBe(200);
            const shown = await json(detail);
            expect(ResponseStockTransferSchema.safeParse(shown.data).success).toBe(true);
            expect(shown.data).toMatchObject({ stock_domain: "LEGACY", entity_type: "RM", status: "DRAFT", version: 1 });
            expect(shown.data.items).toEqual([expect.objectContaining({ requested_qty: 7, reserved_qty: 0, stock_condition: "GOOD" })]);

            const listed = await json(await call("GET", `?source_warehouse=${fx.source.slug}`, token));
            expect((listed.data as unknown as { items: Array<{ slug: string }> }).items.map((row) => row.slug)).toContain(legacy.slug);
        } finally {
            await cleanupLegacyTransferCatalog();
        }
    });

    test("the transfer route does not hide the Warehouse /:slug route", async () => {
        const res = await app.request(`/api/app/warehouse/${fx.source.slug}`, { headers: { Authorization: `Bearer ${system}` } });
        expect(res.status).toBe(200);
    });
});

describe("a full flow through the routes (AC8, AC13, AC17, AC22, AC31)", () => {
    beforeEach(seedDraftStock);
    test("draft → send → receipt → loss with one key per call and the actor rules at the routes", async () => {
        const maker = await tokenWith([P.transferRead, P.transferWrite, P.transferPrepare, P.transferSend, P.transferReceive]);
        const created = await json(await call("POST", "/", maker, draftBody()));
        const slug = created.data.slug;
        const line = created.data.items[0]?.id;
        await callV("POST", `/${slug}/submit`, maker, { idempotency_key: key() });

        const requested = await json(await callV("POST", `/${slug}/request-send`, maker, { items: [{ line_id: line, prepared_qty: 35 }], idempotency_key: key() }));
        expect(requested.data.status).toBe("PENDING_SEND_APPROVAL");
        const self = await callV("POST", `/${slug}/approve`, await tokenWith([P.transferApproveSend]), { idempotency_key: key() });
        expect(self.status).toBe(409);
        expect((await json(self)).code).toBe("STOCK_TRANSFER_ACTOR_INVALID");
        const approved = await json(await callV("POST", `/${slug}/approve`, system, { idempotency_key: key() }));
        expect(approved.data.status).toBe("READY_TO_SEND");

        const sendBody = { expected_version: approved.data.version, idempotency_key: key() };
        const sent = await json(await call("POST", `/${slug}/send`, maker, sendBody));
        expect(sent.data.status).toBe("IN_TRANSIT");
        const again = await call("POST", `/${slug}/send`, maker, sendBody);
        expect(again.status).toBe(200);
        expect((await json(again)).data.replayed).toBe(true);
        expect((await itemBalance(fx.itemRm.id, fx.source.id)).qty).toBe(65);

        const receipt = await callV("POST", `/${slug}/receipts`, maker, { items: [{ line_id: line, qty: 35 }], expected_version: sent.data.version, idempotency_key: key() });
        expect(receipt.status).toBe(201);
        const receiptBody = await json(receipt);
        const accepted = await json(await callV("POST", `/${slug}/receipts/${receiptBody.data.receipts[0]?.id}/approve`, system, { idempotency_key: key() }));
        expect(accepted.data.status).toBe("COMPLETED");
        const print = await call("GET", `/${slug}/print?kind=RECEIPT_PROOF&receipt=${receiptBody.data.receipts[0]?.id}`, maker);
        expect(print.status).toBe(200);
        expect(ResponseStockTransferPrintDataSchema.safeParse((await json(print)).data).success).toBe(true);
        expect((await call("GET", `/${slug}/print?kind=DIFFERENCE_REPORT`, maker)).status).toBe(409);
        expect((await call("GET", `/${slug}/print?kind=NOPE`, maker)).status).toBe(422);
    });

    test("AC26: without write the create is 403 and the document is not stored", async () => {
        const res = await call("POST", "/", await tokenWith([P.transferRead]), draftBody());
        expect(res.status).toBe(403);
        expect(await prisma.stockTransfer.count({ where: { source_warehouse_id: fx.source.id } })).toBe(0);
    });

    test("a return and a loss go through the resolution routes with their own keys", async () => {
        const all = await tokenWith([...TRANSFER_KEYS]);
        const created = await json(await call("POST", "/", all, draftBody()));
        const slug = created.data.slug;
        const line = created.data.items[0]?.id;
        await callV("POST", `/${slug}/submit`, all, { idempotency_key: key() });
        await callV("POST", `/${slug}/request-send`, all, { items: [{ line_id: line, prepared_qty: 10 }], idempotency_key: key() });
        await callV("POST", `/${slug}/approve`, system, { idempotency_key: key() });
        const sent = await json(await callV("POST", `/${slug}/send`, all, { idempotency_key: key() }));
        const loss = await callV("POST", `/${slug}/resolutions`, all, { line_id: line, kind: "LOSS", qty: 2, reason: "Rusak", expected_version: sent.data.version, idempotency_key: key() });
        expect(loss.status).toBe(201);
        const lossBody = await json(loss);
        const decided = await callV("POST", `/${slug}/resolutions/${lossBody.data.resolutions[0]?.id}/approve`, system, { idempotency_key: key() });
        expect(decided.status).toBe(200);
        expect((await callV("POST", `/${slug}/resolutions/${UUID}/confirm`, all, { idempotency_key: key() })).status).toBe(404);
    });
});

// F1 of the security review: an act-as session never records or decides a step (act-as BR7). The 403 ACT_AS_BLOCKED answer
// per route comes from forbid-act-as.routes.test.ts (exact list); this test pins the guard of each write route here.
describe("every write route refuses an act-as session (F1)", () => {
    const WRITES = ENDPOINTS.filter(([method, path]) => method !== "GET" && !path.startsWith("/settings"));
    const registered = () => new Set(app.routes.filter((route) => route.handler === forbidActAs).map((route) => `${route.method} ${route.path}`));
    const template = (path: string) => `${BASE}${path === "/" ? "" : path}`.replace("/trf-x", "/:slug").replace(`/receipts/${UUID}`, "/receipts/:receipt").replace(`/resolutions/${UUID}`, "/resolutions/:id");

    test("the route list covers the 18 write routes of api.md", () => {
        expect(WRITES).toHaveLength(18);
    });

    test.each(WRITES)("%s %s carries forbidActAs after the permission check", (method, path) => {
        expect(registered().has(`${method} ${template(path)}`)).toBe(true);
    });
});

// B1-F1, B2-F1, B2-F2: each route validates its own shape. A write on an existing transfer needs expected_version (D12);
// a plain action refuses a reason; a reason action needs one; the create needs its fields (api.md).
describe("per-route request schemas (B2-F1, B2-F2, H02)", () => {
    beforeEach(seedDraftStock);
    const KEY = UUID;
    const PLAIN = ["submit", "approve", "send", `receipts/${UUID}/approve`, `resolutions/${UUID}/confirm`, `resolutions/${UUID}/approve`, `resolutions/${UUID}/cancel`] as const;
    const WITH_REASON = ["cancel", "reject", `receipts/${UUID}/reject`, `resolutions/${UUID}/reject`] as const;
    const OPENERS: Record<string, string> = {
        submit: P.transferWrite, cancel: P.transferWrite, approve: P.transferApproveSend, reject: P.transferApproveSend, send: P.transferSend,
        [`receipts/${UUID}/approve`]: P.transferApproveReceive, [`receipts/${UUID}/reject`]: P.transferApproveReceive,
        [`resolutions/${UUID}/confirm`]: P.transferSend, [`resolutions/${UUID}/approve`]: P.transferApproveLoss,
        [`resolutions/${UUID}/reject`]: P.transferApproveLoss, [`resolutions/${UUID}/cancel`]: P.transferReceive,
    };
    const errorText = async (res: Response) => JSON.stringify(await res.json());

    test.each([...PLAIN, ...WITH_REASON, "prepare", "request-send"])("POST /:slug/%s without expected_version answers 422 naming the field", async (action) => {
        const token = await tokenWith([action === "prepare" || action === "request-send" ? P.transferPrepare : String(OPENERS[action])]);
        const body = action === "prepare" ? { items: [{ line_id: UUID, prepared_qty: 1 }], idempotency_key: KEY }
            : (WITH_REASON as readonly string[]).includes(action) ? { reason: "Alasan", idempotency_key: KEY }
            : { idempotency_key: KEY };
        const res = await call("POST", `/trf-x/${action}`, token, body);
        expect(res.status).toBe(422);
        expect(await errorText(res)).toContain("expected_version");
    });

    test.each(PLAIN)("POST /:slug/%s refuses a reason in the body", async (action) => {
        const res = await call("POST", `/trf-x/${action}`, await tokenWith([String(OPENERS[action])]), { expected_version: 1, reason: "Tidak boleh", idempotency_key: KEY });
        expect(res.status).toBe(422);
    });

    test.each(WITH_REASON)("POST /:slug/%s without a reason answers 422 with the field", async (action) => {
        const res = await call("POST", `/trf-x/${action}`, await tokenWith([String(OPENERS[action])]), { expected_version: 1, idempotency_key: KEY });
        expect(res.status).toBe(422);
        expect(await errorText(res)).toContain("reason");
    });

    test("prepare needs items, and request-send takes items or none", async () => {
        const token = await tokenWith([P.transferPrepare]);
        const noItems = await call("POST", "/trf-x/prepare", token, { expected_version: 1, idempotency_key: KEY });
        expect(noItems.status).toBe(422);
        expect(await errorText(noItems)).toContain("items");
        const send = await call("POST", "/trf-x/request-send", token, { expected_version: 1, idempotency_key: KEY });
        expect(send.status).toBe(404); // the schema passes; the unknown slug is the answer
    });

    test("POST / names every missing field and refuses expected_version", async () => {
        const token = await tokenWith([P.transferWrite]);
        const empty = await call("POST", "/", token, { idempotency_key: KEY });
        expect(empty.status).toBe(422);
        const text = await errorText(empty);
        for (const field of ["entity_type", "items"]) expect(text).toContain(field);
        // S7f: each end is a Warehouse or an outlet slug, so the "exactly one per side" refine names the ends once the other fields pass.
        const { source_warehouse_slug: _s, destination_warehouse_slug: _d, ...withoutEnds } = draftBody();
        const noEnds = await call("POST", "/", token, withoutEnds);
        expect(noEnds.status).toBe(422);
        const endsText = await errorText(noEnds);
        for (const field of ["source_warehouse_slug", "destination_warehouse_slug"]) expect(endsText).toContain(field);
        expect((await call("POST", "/", token, draftBody({ expected_version: 1 }))).status).toBe(422);
    });

    test("PUT /:slug needs expected_version and names it", async () => {
        const res = await call("PUT", "/trf-x", await tokenWith([P.transferWrite]), { notes: "x", idempotency_key: KEY });
        expect(res.status).toBe(422);
        expect(await errorText(res)).toContain("expected_version");
    });

    test("a stale expected_version through the route answers 409 STALE_VERSION and the right one succeeds", async () => {
        const created = await json(await call("POST", "/", system, draftBody()));
        const stale = await call("POST", `/${created.data.slug}/submit`, system, { expected_version: created.data.version + 5, idempotency_key: key() });
        expect(stale.status).toBe(409);
        expect((await json(stale)).code).toBe("STALE_VERSION");
        expect((await call("POST", `/${created.data.slug}/submit`, system, { expected_version: created.data.version, idempotency_key: key() })).status).toBe(200);
    });
});

// B5-F2: prepare, reject, receipt reject, return confirm, loss reject, and outcome cancel reach their handler through the
// route: 200 with the DTO, one activity row per write, and none on a replay (S02, T02).
describe("the remaining write routes reach their handler and log once (B5-F2)", () => {
    beforeEach(seedDraftStock);
    const STAFF = "staff@test.local";
    const BOSS = "superadmin@test.local";
    const logCount = (email: string) => prisma.loggingActivity.count({ where: { email } });

    test("prepare, reject, receipt reject, return confirm, loss reject, and outcome cancel", async () => {
        const staff = await tokenWith([...TRANSFER_KEYS]);
        const created = await json(await call("POST", "/", staff, draftBody()));
        const slug = created.data.slug;
        const line = created.data.items[0]?.id;
        await callV("POST", `/${slug}/submit`, staff, { idempotency_key: key() });

        // POST /:slug/prepare
        let staffLogs = await logCount(STAFF);
        const prepareBody = { items: [{ line_id: line, prepared_qty: 35 }], expected_version: await versionOf(slug), idempotency_key: key() };
        const prepared = await call("POST", `/${slug}/prepare`, staff, prepareBody);
        expect(prepared.status).toBe(200);
        expect((await json(prepared)).data).toMatchObject({ status: "PREPARED" });
        expect(await logCount(STAFF)).toBe(staffLogs + 1);
        const prepareReplay = await call("POST", `/${slug}/prepare`, staff, prepareBody);
        expect(prepareReplay.status).toBe(200);
        expect((await json(prepareReplay)).data.replayed).toBe(true);
        expect(await logCount(STAFF)).toBe(staffLogs + 1);

        // POST /:slug/reject (the approver is not the preparer)
        await callV("POST", `/${slug}/request-send`, staff, { idempotency_key: key() });
        let bossLogs = await logCount(BOSS);
        const rejectBody = { reason: "Qty terlalu besar", expected_version: await versionOf(slug), idempotency_key: key() };
        const rejected = await call("POST", `/${slug}/reject`, system, rejectBody);
        expect(rejected.status).toBe(200);
        expect((await json(rejected)).data).toMatchObject({ status: "PREPARED" });
        expect(await logCount(BOSS)).toBe(bossLogs + 1);
        expect((await call("POST", `/${slug}/reject`, system, rejectBody)).status).toBe(200);
        expect(await logCount(BOSS)).toBe(bossLogs + 1);

        await callV("POST", `/${slug}/request-send`, staff, { idempotency_key: key() });
        await callV("POST", `/${slug}/approve`, system, { idempotency_key: key() });
        const sent = await json(await callV("POST", `/${slug}/send`, staff, { idempotency_key: key() }));
        expect(sent.data.status).toBe("IN_TRANSIT");

        // POST /:slug/receipts/:receipt/reject
        const receipt = await json(await call("POST", `/${slug}/receipts`, staff, { items: [{ line_id: line, qty: 20 }], expected_version: sent.data.version, idempotency_key: key() }));
        const receiptId = receipt.data.receipts[0]?.id;
        bossLogs = await logCount(BOSS);
        const receiptReject = await callV("POST", `/${slug}/receipts/${receiptId}/reject`, system, { reason: "Salah hitung", idempotency_key: key() });
        expect(receiptReject.status).toBe(200);
        const receiptDto = (await json(receiptReject)).data;
        expect(receiptDto.receipts[0]).toMatchObject({ status: "REJECTED", reject_reason: "Salah hitung" });
        expect(await logCount(BOSS)).toBe(bossLogs + 1);

        // POST /:slug/resolutions/:id/confirm (a RETURN; the recorder holds the send key as well, B1-F2)
        const returned = await json(await call("POST", `/${slug}/resolutions`, staff, { line_id: line, kind: "RETURN", qty: 2, reason: "Salah kirim", expected_version: receiptDto.version, idempotency_key: key() }));
        const returnId = returned.data.resolutions[0]?.id;
        staffLogs = await logCount(STAFF);
        const confirmBody = { expected_version: returned.data.version, idempotency_key: key() };
        const confirmed = await call("POST", `/${slug}/resolutions/${returnId}/confirm`, staff, confirmBody);
        expect(confirmed.status).toBe(200);
        expect((await json(confirmed)).data.resolutions[0]).toMatchObject({ kind: "RETURN", status: "DONE" });
        expect(await logCount(STAFF)).toBe(staffLogs + 1);
        expect((await call("POST", `/${slug}/resolutions/${returnId}/confirm`, staff, confirmBody)).status).toBe(200);
        expect(await logCount(STAFF)).toBe(staffLogs + 1);

        // POST /:slug/resolutions/:id/reject (a LOSS decided by someone else)
        const loss = await json(await call("POST", `/${slug}/resolutions`, staff, { line_id: line, kind: "LOSS", qty: 3, reason: "Rusak", expected_version: await versionOf(slug), idempotency_key: key() }));
        const lossId = loss.data.resolutions.find((row: { id: string }) => row.id !== returnId)?.id;
        bossLogs = await logCount(BOSS);
        const lossReject = await callV("POST", `/${slug}/resolutions/${lossId}/reject`, system, { reason: "Bukti kurang", idempotency_key: key() });
        expect(lossReject.status).toBe(200);
        expect((await json(lossReject)).data.resolutions.find((row: { id: string }) => row.id === lossId)).toMatchObject({ status: "REJECTED" });
        expect(await logCount(BOSS)).toBe(bossLogs + 1);

        // POST /:slug/resolutions/:id/cancel
        const another = await json(await call("POST", `/${slug}/resolutions`, staff, { line_id: line, kind: "LOSS", qty: 1, reason: "Hilang", expected_version: await versionOf(slug), idempotency_key: key() }));
        const cancelId = another.data.resolutions.find((row: { status?: string; id: string }) => row.status === "PENDING")?.id;
        staffLogs = await logCount(STAFF);
        const cancelled = await callV("POST", `/${slug}/resolutions/${cancelId}/cancel`, staff, { idempotency_key: key() });
        expect(cancelled.status).toBe(200);
        expect((await json(cancelled)).data.resolutions.find((row: { id: string }) => row.id === cancelId)).toMatchObject({ status: "CANCELLED" });
        expect(await logCount(STAFF)).toBe(staffLogs + 1);
    });
});

// Supply route check and the options by purpose (transfer BR34, BR35; AC52, AC54, AC55).
describe("supply route and warehouse options by purpose", () => {
    beforeEach(seedDraftStock);
    const optionRows = async (res: Response) => ((await res.json()) as { data: Array<{ slug: string; name: string; type: string[]; route?: string }> }).data;

    test("AC52: a create from a source to a Warehouse it does not supply answers 400 STOCK_TRANSFER_ROUTE_INVALID", async () => {
        const stranger = await prisma.warehouse.create({ data: { slug: `trf-t-stranger-${fx.source.slug.slice(-8)}`, name: "TRF-T Stranger", type: ["RAW_MATERIAL"] } });

        const refused = await call("POST", "/", system, draftBody({ destination_warehouse_slug: stranger.slug }));
        expect(refused.status).toBe(400);
        expect((await json(refused)).code).toBe("STOCK_TRANSFER_ROUTE_INVALID");
        expect((await call("POST", "/", system, draftBody())).status).toBe(201);
    });

    test("AC54: the destination options of the source hold the supplied Warehouse, parsed with the shared schema", async () => {
        const res = await call("GET", `/warehouse-options?purpose=destination&source_warehouse=${fx.source.slug}`, system);

        expect(res.status).toBe(200);
        const rows = await optionRows(res);
        expect(rows.map((row) => row.slug)).toEqual([fx.destination.slug]);
        expect(rows.every((row) => ResponseStockTransferWarehouseOptionSchema.safeParse(row).success)).toBe(true);
        expect(rows.map((row) => row.route)).toEqual(["SUPPLY"]);
        // S7e (BR71): the destination is supplied from the source, so a REJECT or RETURN document may go back to the source as REVERSE.
        const back = await call("GET", `/warehouse-options?purpose=destination&source_warehouse=${fx.destination.slug}`, system);
        expect((await optionRows(back)).map((row) => [row.slug, row.route])).toEqual([[fx.source.slug, "REVERSE"]]);
    });

    test("AC55: purpose=source lists the scope only, and the destination options of a source outside the scope are empty", async () => {
        const scoped = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [P.transferWrite, `warehouse:read:${fx.destination.slug}`], is_system: false, email: "staff@test.local" });

        expect((await optionRows(await call("GET", "/warehouse-options?purpose=source", scoped))).map((row) => row.slug)).toEqual([fx.destination.slug]);
        expect(await optionRows(await call("GET", `/warehouse-options?purpose=destination&source_warehouse=${fx.source.slug}`, scoped))).toEqual([]);
    });

    test("purpose=destination without source_warehouse, a source with another purpose, and an unknown purpose answer 422", async () => {
        for (const query of ["?purpose=destination", `?purpose=source&source_warehouse=${fx.source.slug}`, `?source_warehouse=${fx.source.slug}`, "?purpose=other"]) {
            expect((await call("GET", `/warehouse-options${query}`, system)).status).toBe(422);
        }
    });
});

// S7c1 reservation reduction (BR54, AC108, AC109; api.md → POST /:slug/reservation-reductions). It uses the cancel key
// `warehouse:transfer:write` and the source Warehouse scope. A prepare-only key is 403.
describe("POST /:slug/reservation-reductions (BR54, AC108, AC109, S01, S02, S05, S11)", () => {
    const maker = actorOf("bbbbbbbb-0000-0000-0000-0000000011b1", "t11-route-maker@test.local");
    const PATH = (slug: string) => `/${slug}/reservation-reductions`;
    const reductionBody = (t: { items: Array<{ id: string }>; version: number }, target: number, over: Record<string, unknown> = {}) =>
        ({ lines: [{ line_id: t.items[0]?.id, reserved_qty: target }], reason: "Barang rusak", expected_version: t.version, idempotency_key: key(), ...over });
    /** A PREPARED ITEM document: Dipesan 8, prepared 5, source stock 10. */
    async function prepared() {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const created = await transfers.create({
            entity_type: "RM", source_warehouse_slug: fx.source.slug, destination_warehouse_slug: fx.destination.slug,
            items: [{ item_id: fx.itemRm.id, qty: 8 }], idempotency_key: key(),
        }, maker);
        const packing = await transfers.submit(created.slug, { idempotency_key: key() }, maker);
        const done = await transfers.prepare(packing.slug, { items: [{ line_id: packing.items![0]!.id, prepared_qty: 5 }], idempotency_key: key() }, maker);
        return { slug: done.slug, version: done.version, items: done.items!.map((line) => ({ id: line.id })) };
    }
    const logsOf = (document: string) => prisma.loggingActivity.findMany({ where: { email: "staff@test.local", activity: "UPDATE", description: { contains: document } } });

    test("401 without a token", async () => {
        const t = await prepared();
        expect((await call("POST", PATH(t.slug), null, reductionBody(t, 6))).status).toBe(401);
    });

    test("403 for a token with only the prepare key, and the reservation stays", async () => {
        const t = await prepared();
        const res = await call("POST", PATH(t.slug), await tokenWith([P.transferPrepare]), reductionBody(t, 6));
        expect(res.status).toBe(403);
        expect(await itemBalance(fx.itemRm.id, fx.source.id)).toEqual({ qty: 10, reserved: 8 });
    });

    test("403 STOCK_TRANSFER_SCOPE_FORBIDDEN when the source Warehouse is outside the scope, and the reservation stays (S05)", async () => {
        const t = await prepared();
        // `tokenWith` adds the all-Warehouse read key, so this token is built by hand: it reads the destination only.
        const outside = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [P.transferWrite, `warehouse:read:${fx.destination.slug}`], is_system: false, email: "staff@test.local" });
        const res = await call("POST", PATH(t.slug), outside, reductionBody(t, 6));
        expect(res.status).toBe(403);
        expect((await json(res)).code).toBe("STOCK_TRANSFER_SCOPE_FORBIDDEN");
        expect(await itemBalance(fx.itemRm.id, fx.source.id)).toEqual({ qty: 10, reserved: 8 });
    });

    test("AC108: 200 with the shared response schema; Dipesan 6, requested 8, prepared 5; one activity row with the actor, reason, and values", async () => {
        const t = await prepared();
        const res = await call("POST", PATH(t.slug), await tokenWith([P.transferWrite]), reductionBody(t, 6, { reason: "Barang rusak" }));

        expect(res.status).toBe(200);
        const body = await json(res);
        expect(ResponseStockTransferSchema.safeParse(body.data).success).toBe(true);
        expect(body.data).toMatchObject({ status: "PREPARED", version: t.version + 1 });
        expect(body.data.items[0]).toMatchObject({ requested_qty: 8, reserved_qty: 6, prepared_qty: 5 });
        expect(await itemBalance(fx.itemRm.id, fx.source.id)).toEqual({ qty: 10, reserved: 6 });
        const logs = await logsOf(String(body.data.document_number));
        expect(logs).toHaveLength(1);
        expect(logs[0]?.description).toContain("Reservasi transfer stok dikurangi");
        expect(logs[0]?.description).toContain("Barang rusak");
        expect(logs[0]?.description).toMatch(/8\s*(→|->)\s*6/);
    });

    test("T14 F1 (S26, L139): control characters of the reason never reach the activity text; the event keeps the reason as sent", async () => {
        const t = await prepared();
        const res = await call("POST", PATH(t.slug), await tokenWith([P.transferWrite]), reductionBody(t, 6, { reason: "Rusak\nFORGED LINE\tx" }));

        expect(res.status).toBe(200);
        const body = await json(res);
        const logs = await logsOf(String(body.data.document_number));
        expect(logs).toHaveLength(1);
        expect(logs[0]?.description).not.toMatch(/[\u0000-\u001f\u007f]/u);
        expect(logs[0]?.description).toContain("Alasan: RusakFORGED LINEx");
    });

    test("T14 F3 (S06): a body above 64 KiB answers 413 before the schema runs, on the reduction route and on create; a normal body passes", async () => {
        const t = await prepared();
        const token = await tokenWith([P.transferWrite]);
        const huge = "x".repeat(70 * 1024);

        const reduction = await call("POST", PATH(t.slug), token, reductionBody(t, 6, { reason: huge }));
        expect(reduction.status).toBe(413);
        expect(await itemBalance(fx.itemRm.id, fx.source.id)).toEqual({ qty: 10, reserved: 8 });

        const create = await call("POST", "/", token, { entity_type: "RM", source_warehouse_slug: fx.source.slug, destination_warehouse_slug: fx.destination.slug, items: [], notes: huge, idempotency_key: key() });
        expect(create.status).toBe(413);

        expect((await call("POST", PATH(t.slug), token, reductionBody(t, 6))).status).toBe(200);
    });

    test("a replay answers 200 with replayed true, lowers nothing twice, and writes no second activity row; another payload answers 409", async () => {
        const t = await prepared();
        const token = await tokenWith([P.transferWrite]);
        const body = reductionBody(t, 6);
        const first = await json(await call("POST", PATH(t.slug), token, body));

        const again = await call("POST", PATH(t.slug), token, body);
        expect(again.status).toBe(200);
        expect((await json(again)).data).toMatchObject({ replayed: true, version: t.version + 1 });
        expect(await itemBalance(fx.itemRm.id, fx.source.id)).toEqual({ qty: 10, reserved: 6 });
        expect(await logsOf(String(first.data.document_number))).toHaveLength(1);

        const other = await call("POST", PATH(t.slug), token, { ...body, lines: [{ line_id: t.items[0]?.id, reserved_qty: 5 }] });
        expect(other.status).toBe(409);
        expect((await json(other)).code).toBe("IDEMPOTENCY_CONFLICT");
    });

    test("422 STOCK_TRANSFER_RESERVATION_BELOW_PREPARED for a target below the prepared quantity, with no log row", async () => {
        const t = await prepared();
        const res = await call("POST", PATH(t.slug), await tokenWith([P.transferWrite]), reductionBody(t, 4));
        expect(res.status).toBe(422);
        expect((await json(res)).code).toBe("STOCK_TRANSFER_RESERVATION_BELOW_PREPARED");
        expect(await itemBalance(fx.itemRm.id, fx.source.id)).toEqual({ qty: 10, reserved: 8 });
        // The document number is the upper-case slug; log rows of other tests stay, so the count is per document.
        expect(await logsOf(t.slug.toUpperCase())).toHaveLength(0);
    });

    test("422 for a missing or blank reason, a duplicate line, an empty list, a missing key, and an unknown field", async () => {
        const t = await prepared();
        const token = await tokenWith([P.transferWrite]);
        const line = t.items[0]?.id;
        const bodies = [
            reductionBody(t, 6, { reason: undefined }), reductionBody(t, 6, { reason: "   " }),
            reductionBody(t, 6, { lines: [{ line_id: line, reserved_qty: 6 }, { line_id: line, reserved_qty: 5 }] }),
            reductionBody(t, 6, { lines: [] }), reductionBody(t, 6, { idempotency_key: "bukan-uuid" }),
            reductionBody(t, 6, { expected_version: undefined }), reductionBody(t, 6, { status: "CANCELLED" }),
        ];
        for (const body of bodies) expect((await call("POST", PATH(t.slug), token, body)).status).toBe(422);
        expect(await itemBalance(fx.itemRm.id, fx.source.id)).toEqual({ qty: 10, reserved: 8 });
    });

    test("409 STALE_VERSION for an old version, and 404 for an unknown document", async () => {
        const t = await prepared();
        const token = await tokenWith([P.transferWrite]);
        const stale = await call("POST", PATH(t.slug), token, reductionBody(t, 6, { expected_version: t.version + 4 }));
        expect(stale.status).toBe(409);
        expect((await json(stale)).code).toBe("STALE_VERSION");
        expect((await call("POST", PATH("trf-tidak-ada"), token, reductionBody(t, 6))).status).toBe(404);
    });

    test("409 STOCK_TRANSFER_DOMAIN_INVALID for a LEGACY document", async () => {
        // The reduce guard of a LEGACY header (A30) is still in the service, so the test needs one frozen RM row (BR14 helper).
        const catalog = await seedLegacyCatalog(Date.now().toString(36));
        try {
            const legacy = await newLegacyTransfer({ entity_type: "RM", source: fx.source, destination: fx.destination, lines: [{ item_id: catalog.rm.id, qty: 5 }], actor: maker });
            const line = await prisma.stockTransferItem.findFirstOrThrow({ where: { transfer_id: legacy.id } });
            const version = (await prisma.stockTransfer.findUniqueOrThrow({ where: { slug: legacy.slug } })).version;
            const res = await call("POST", PATH(legacy.slug), await tokenWith([P.transferWrite]), { lines: [{ line_id: line.id, reserved_qty: 0 }], reason: "Uji", expected_version: version, idempotency_key: key() });
            expect(res.status).toBe(409);
            expect((await json(res)).code).toBe("STOCK_TRANSFER_DOMAIN_INVALID");
        } finally {
            await cleanupLegacyTransferCatalog();
        }
    });

    test("a line id of another document answers 400 and lowers nothing there (IDOR on line_id)", async () => {
        const t = await prepared();
        await seedItemStock(fx.itemRm2, "RM", fx.source.id, 10);
        const other = await transfers.create({
            entity_type: "RM", source_warehouse_slug: fx.source.slug, destination_warehouse_slug: fx.destination.slug,
            items: [{ item_id: fx.itemRm2.id, qty: 6 }], idempotency_key: key(),
        }, maker);
        const res = await call("POST", PATH(t.slug), await tokenWith([P.transferWrite]), reductionBody(t, 1, { lines: [{ line_id: other.items![0]!.id, reserved_qty: 1 }] }));
        expect(res.status).toBe(400);
        expect(await itemBalance(fx.itemRm2.id, fx.source.id)).toEqual({ qty: 10, reserved: 6 });
    });
});

describe("AB24, AC118: a held transfer through the routes (BR61)", () => {
    const PREFIX = "tfr";
    const NOT_FOUND = 404;
    let pj: Person;
    let approver: Person;
    beforeEach(async () => {
        await cleanupRbacFixtures(PREFIX);
        pj = await createPerson(PREFIX, "pj", ["warehouse:read", PERM.read, PERM.write]);
        approver = await createPerson(PREFIX, "approver", ["warehouse:read", PERM.read, PERM.approve]);
    });
    afterEach(async () => { await cleanupOpnames(TRF_PREFIX); await cleanupTransferFixtures(); await cleanupRbacFixtures(PREFIX); });

    /** T1 (5, PACKING_LIST) and T2 (3, DRAFT) under on hand 10; an approved opname counts 6, so Dipesan 8 holds both. */
    async function heldPair() {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const maker = actorOf("dddddddd-0000-0000-0000-0000000000c1", "held-maker@test.local");
        const body = (qty: number) => ({ entity_type: "RM" as const, source_warehouse_slug: fx.source.slug, destination_warehouse_slug: fx.destination.slug, items: [{ item_id: fx.itemRm.id, qty }], idempotency_key: key() });
        const t1 = await transfers.submit((await transfers.create(body(5), maker)).slug, { idempotency_key: key() }, maker);
        const t2 = await transfers.create(body(3), maker);
        await postItemOpname({ warehouseId: fx.source.id, counts: { [fx.itemRm.id]: 6 }, pj, approver });
        return { t1, t2 };
    }

    test("AB24: submit and prepare of a held transfer answer 409 STOCK_TRANSFER_HELD with the short key, and change nothing", async () => {
        const { t1, t2 } = await heldPair();
        const submit = await callV("POST", `/${t2.slug}/submit`, await tokenWith([P.transferWrite]), { idempotency_key: key() });
        const prepare = await callV("POST", `/${t1.slug}/prepare`, await tokenWith([P.transferPrepare]), { items: [{ line_id: t1.items![0]!.id, prepared_qty: 5 }], idempotency_key: key() });

        for (const res of [submit, prepare]) {
            expect(res.status).toBe(409);
            const body = (await res.json()) as { success: boolean; code: string; details: unknown };
            expect(body).toMatchObject({ success: false, code: "STOCK_TRANSFER_HELD", details: [{ sku: fx.itemRm.sku, shortage_qty: 2 }] });
        }
        expect(await itemBalance(fx.itemRm.id, fx.source.id)).toEqual({ qty: 6, reserved: 8 });
        expect((await prisma.stockTransfer.findUniqueOrThrow({ where: { slug: t2.slug } })).status).toBe("DRAFT");
        expect((await prisma.stockTransfer.findUniqueOrThrow({ where: { slug: t1.slug } })).status).toBe("PACKING_LIST");
    });

    test("AC118: the list row and the detail carry held and Kurang for a reader of T1; a reader of another Warehouse gets neither the row nor the detail", async () => {
        const { t1 } = await heldPair();
        const away = await prisma.warehouse.create({ data: { slug: `${TRF_PREFIX}away`, name: "TRF-T away", type: ["RAW_MATERIAL"] }, select: { slug: true } });
        const reader = (scope: string) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [P.transferRead, `warehouse:read:${scope}`], is_system: false, email: "staff@test.local" });

        const own = await call("GET", `/${t1.slug}`, await reader(fx.source.slug));
        const ownList = await call("GET", "?take=100", await reader(fx.source.slug));
        const strangerDetail = await call("GET", `/${t1.slug}`, await reader(away.slug));
        const strangerList = await call("GET", "?take=100", await reader(away.slug));

        expect(own.status).toBe(200);
        const detail = ResponseStockTransferSchema.parse((await json(own)).data);
        expect(detail).toMatchObject({ held: true });
        expect(detail.items?.[0]?.shortage_qty).toBe(2);
        const rows = ((await json(ownList)).data as unknown as { items: Array<{ slug: string; held?: boolean }> }).items;
        expect(rows.find((row) => row.slug === t1.slug)?.held).toBe(true);
        expect(strangerDetail.status).toBe(NOT_FOUND);
        expect(((await json(strangerList)).data as unknown as { items: Array<{ slug: string }> }).items.map((row) => row.slug)).not.toContain(t1.slug);
    });
});
