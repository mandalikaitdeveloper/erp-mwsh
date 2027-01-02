import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { hashRequest } from "../../../lib/idempotency.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { ResponsePurchaseTrackingPoEtaResultSchema } from "../../../modules/application/purchase/tracking/tracking.schema.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { cleanupTracking, day, seedItemTrackingPo, seedShipment, type TrackingPoCommon } from "./tracking.fixture.js";

// bun test --serial src/test/purchase/tracking/tracking.po-eta.test.ts
// PUT /:poSlug/eta (PU4 T13): BR7, BR8, BR19, BR20, BR22; AC11, AC13, AC25, AC27, AB1 to AB4, AB7; 401, 403, 404, replay.
const BASE = "/api/app/purchase/tracking";
const P = PERMISSIONS.purchase;
const CATEGORY_READ = [P.importRead, P.localRead, P.fragranceRead];
const tokens = { writer: "", reader: "", writeNoRead: "", importOnly: "" };
const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });

beforeAll(async () => {
    tokens.writer = await token([P.trackingRead, P.trackingWrite, ...CATEGORY_READ]);
    tokens.reader = await token([P.trackingRead, ...CATEGORY_READ]);
    tokens.writeNoRead = await token([P.trackingWrite, ...CATEGORY_READ]);
    tokens.importOnly = await token([P.trackingRead, P.trackingWrite, P.importRead]);
});

// The ETA row restricts its PO: cleanupTracking removes it before the PO rows.
beforeEach(cleanupTracking);
afterEach(cleanupTracking);

const key = (): string => crypto.randomUUID();
const put = (t: string | null, poSlug: string, payload: Record<string, unknown>) =>
    app.request(`${BASE}/${poSlug}/eta`, {
        method: "PUT",
        headers: { ...(t ? { Authorization: `Bearer ${t}` } : {}), "content-type": "application/json" },
        body: JSON.stringify(payload),
    });
const getHistory = (t: string, poSlug: string, query = "") => app.request(`${BASE}/${poSlug}/eta-history${query}`, { headers: { Authorization: `Bearer ${t}` } });
const data = async (response: Response) => (await response.json() as { data: unknown }).data;
const failure = async (response: Response) => await response.json() as { code?: string; details?: Array<{ path: Array<string | number>; message: string }> };
// The seeded PO date is 2026-12-01: 40 days = 2027-01-10, 45 = 01-15, 48 = 01-18, 52 = 01-22, 60 = 01-30, 62 = 02-01.
const body = (over: Record<string, unknown> = {}) => ({ idempotency_key: key(), expected_version: 1, lead_time_days: 45, reason: "Kendala produksi", ...over });
const text = (value: Date | null | undefined) => value?.toISOString().slice(0, 10) ?? null;

/** An ordered PO whose first ETA is 2027-01-10 (the row and the PO ETA), as it stands right after approval (AC11). */
const seedWithEta = async (input: Parameters<typeof seedItemTrackingPo>[0] = { quantities: [10000] }): Promise<TrackingPoCommon> => {
    const po = await seedItemTrackingPo({ po_date: day("2026-12-01"), ...input });
    await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { expected_delivery_date: day("2027-01-10") } });
    await prisma.purchaseTrackingPoEta.create({ data: { po_id: po.po_id, initial_eta_date: day("2027-01-10"), eta_date: day("2027-01-10"), version: 1, updated_by: "seed@test.local" } });
    return po;
};
const row = (po: TrackingPoCommon) => prisma.purchaseTrackingPoEta.findUnique({ where: { po_id: po.po_id } });

describe("guards (T02)", () => {
    test("401 without a token, 403 for a reader and for a writer without the read key, 404 outside the category scope (AB4)", async () => {
        const po = await seedWithEta();

        expect((await put(null, po.po_slug, body())).status).toBe(401);
        expect((await put(tokens.reader, po.po_slug, body())).status).toBe(403);
        expect((await put(tokens.writeNoRead, po.po_slug, body())).status).toBe(403);
        expect((await put(tokens.importOnly, po.po_slug, body())).status).toBe(404);
        expect(text((await row(po))?.eta_date)).toBe("2027-01-10");
        expect(await prisma.purchaseTrackingChange.count({ where: { po_id: po.po_id } })).toBe(0);
    });

    test("a draft PO and a PO that waits for approval answer 404", async () => {
        for (const status of ["DRAFT", "PENDING_APPROVAL"] as const) {
            const po = await seedItemTrackingPo({ quantities: [100], status });

            expect([status, (await put(tokens.writer, po.po_slug, body({ expected_version: 0 }))).status]).toEqual([status, 404]);
        }
    });

    test("the strict body refuses a status, a first ETA, and a count key (AB3)", async () => {
        const po = await seedWithEta();

        for (const extra of [{ tracking_status: "COMPLETED" }, { initial_eta_date: "2027-01-01" }, { shipped_qty: 1 }]) {
            expect([Object.keys(extra)[0], (await put(tokens.writer, po.po_slug, body(extra))).status]).toEqual([Object.keys(extra)[0], 422]);
        }
        expect(text((await row(po))?.initial_eta_date)).toBe("2027-01-10");
    });
});

describe("AC11: revisions keep the first ETA and write one journal row each", () => {
    test("two revisions: the row, the journal, the ETA block, and the history", async () => {
        const po = await seedWithEta();

        const first = await put(tokens.writer, po.po_slug, body({ expected_version: 1, lead_time_days: 45, reason: "Kendala produksi" }));
        const second = await put(tokens.writer, po.po_slug, body({ expected_version: 2, lead_time_days: 48, reason: "Keterlambatan pengiriman" }));

        expect([first.status, second.status]).toEqual([200, 200]);
        const result = ResponsePurchaseTrackingPoEtaResultSchema.parse(await data(second));
        expect(result.eta).toMatchObject({ version: 3, can_revise: true });
        expect(text(result.eta.initial_eta_date)).toBe("2027-01-10");
        expect(text(result.eta.po_eta_date)).toBe("2027-01-18");
        expect(result.eta.initial_delay_days).toBe(8);
        expect(result.replayed).toBeUndefined();
        const stored = await row(po);
        expect([text(stored?.initial_eta_date), text(stored?.eta_date), stored?.version, stored?.updated_by]).toEqual(["2027-01-10", "2027-01-18", 3, "staff@test.local"]);
        const journal = await prisma.purchaseTrackingChange.findMany({ where: { po_id: po.po_id, target: "PO_ETA" }, orderBy: { created_at: "asc" } });
        expect(journal.map((change) => [change.operation, change.reason, change.before, change.after])).toEqual([
            ["UPDATE", "Kendala produksi", { eta_date: "2027-01-10" }, { eta_date: "2027-01-15" }],
            ["UPDATE", "Keterlambatan pengiriman", { eta_date: "2027-01-15" }, { eta_date: "2027-01-18" }],
        ]);
        const history = await data(await getHistory(tokens.writer, po.po_slug)) as { items: Array<{ kind: string; revision_no: number | null; eta_date: string; reason: string | null; actor_email: string | null }>; total: number };
        expect(history.items.map((entry) => [entry.kind, entry.revision_no, entry.eta_date.slice(0, 10), entry.reason])).toEqual([
            ["INITIAL", null, "2027-01-10", null],
            ["PO_REVISION", 1, "2027-01-15", "Kendala produksi"],
            ["PO_REVISION", 2, "2027-01-18", "Keterlambatan pengiriman"],
        ]);
        expect(history.items[1]!.actor_email).toBe("staff@test.local");
    });

    test("AC25, AB7, BR20: expected_delivery_date and the PO version stay as the amend left them", async () => {
        const po = await seedWithEta();
        const before = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { expected_delivery_date: true, version: true, updated_at: true } });

        expect((await put(tokens.writer, po.po_slug, body({ lead_time_days: 48 }))).status).toBe(200);

        const after = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { expected_delivery_date: true, version: true, updated_at: true } });
        expect([text(after.expected_delivery_date), after.version, after.updated_at.getTime()]).toEqual([text(before.expected_delivery_date), before.version, before.updated_at.getTime()]);
        expect(text(after.expected_delivery_date)).toBe("2027-01-10");
    });

    test("the journal list shows the revision as target PO_ETA, and the activity log has one event", async () => {
        const po = await seedWithEta();

        await put(tokens.writer, po.po_slug, body());

        const changes = await (await app.request(`${BASE}/${po.po_slug}/changes`, { headers: { Authorization: `Bearer ${tokens.writer}` } })).json() as { data: { items: Array<{ target: string }> } };
        expect(changes.data.items.map((item) => item.target)).toEqual(["PO_ETA"]);
        expect(await prisma.loggingActivity.count({ where: { description: { contains: po.po_slug } } })).toBe(1);
    });
});

describe("BR19: the first set", () => {
    test("with no row yet, expected_version 0 creates it: first ETA = latest ETA, version 1, operation SET, no reason needed", async () => {
        const po = await seedItemTrackingPo({ quantities: [100], po_date: day("2026-12-01") });

        const response = await put(tokens.writer, po.po_slug, { idempotency_key: key(), expected_version: 0, lead_time_days: 62 });

        expect(response.status).toBe(200);
        const stored = await row(po);
        expect([text(stored?.initial_eta_date), text(stored?.eta_date), stored?.version]).toEqual(["2027-02-01", "2027-02-01", 1]);
        const journal = await prisma.purchaseTrackingChange.findFirstOrThrow({ where: { po_id: po.po_id, target: "PO_ETA" } });
        expect([journal.operation, journal.before, journal.after]).toEqual(["SET", null, { eta_date: "2027-02-01" }]);
    });
});

describe("validation (BR8)", () => {
    test("AC13: a revision without a reason is 422 at `reason` and the ETA stays", async () => {
        const po = await seedWithEta();

        const response = await put(tokens.writer, po.po_slug, { idempotency_key: key(), expected_version: 1, lead_time_days: 45 });

        expect(response.status).toBe(422);
        expect((await failure(response)).details).toEqual([expect.objectContaining({ path: ["reason"] })]);
        expect(text((await row(po))?.eta_date)).toBe("2027-01-10");
        expect(await prisma.purchaseTrackingChange.count({ where: { po_id: po.po_id } })).toBe(0);
    });

    test("AC16: the days of the current PO ETA are 422 at `lead_time_days` and nothing changes", async () => {
        const po = await seedWithEta();

        const same = await put(tokens.writer, po.po_slug, body({ lead_time_days: 40 }));

        expect(same.status).toBe(422);
        expect((await failure(same)).details).toEqual([expect.objectContaining({ path: ["lead_time_days"], message: "ETA sama dengan ETA PO saat ini" })]);
        expect([text((await row(po))?.eta_date), (await row(po))?.version]).toEqual(["2027-01-10", 1]);
        expect(await prisma.purchaseTrackingChange.count({ where: { po_id: po.po_id } })).toBe(0);
    });

    test("AC15: -1, 366, 12.5, a text, and a missing value are 422 at `lead_time_days` and nothing changes", async () => {
        const po = await seedWithEta();

        for (const value of [-1, 366, 12.5, "45", undefined]) {
            const response = await put(tokens.writer, po.po_slug, body({ lead_time_days: value }));

            expect([value, response.status]).toEqual([value, 422]);
            expect((await failure(response)).details).toEqual([expect.objectContaining({ path: ["lead_time_days"] })]);
        }
        expect(text((await row(po))?.eta_date)).toBe("2027-01-10");
        expect(await prisma.purchaseTrackingChange.count({ where: { po_id: po.po_id } })).toBe(0);
    });

    test("AC15: the bounds 0 and 365 are accepted", async () => {
        const po = await seedWithEta();

        const low = await put(tokens.writer, po.po_slug, body({ lead_time_days: 0 }));
        const high = await put(tokens.writer, po.po_slug, body({ expected_version: 2, lead_time_days: 365 }));

        expect([low.status, high.status]).toEqual([200, 200]);
        expect(text((await row(po))?.eta_date)).toBe("2027-12-01");
    });

    test("AC18: a body with `eta_date` is 422 and nothing changes", async () => {
        const po = await seedWithEta();

        const old = await put(tokens.writer, po.po_slug, { idempotency_key: key(), expected_version: 1, eta_date: "2027-01-15", reason: "Kendala produksi" });
        const both = await put(tokens.writer, po.po_slug, body({ eta_date: "2027-01-15" }));

        expect([old.status, both.status]).toEqual([422, 422]);
        expect([(await failure(old)).code, (await failure(both)).code]).toEqual(["VALIDATION_ERROR", "VALIDATION_ERROR"]);
        expect(text((await row(po))?.eta_date)).toBe("2027-01-10");
        expect(await prisma.purchaseTrackingChange.count({ where: { po_id: po.po_id } })).toBe(0);
    });

    test("a wrong expected_version is 409 STALE_VERSION and writes nothing", async () => {
        const po = await seedWithEta();

        const response = await put(tokens.writer, po.po_slug, body({ expected_version: 5 }));

        expect(response.status).toBe(409);
        expect((await failure(response)).code).toBe("STALE_VERSION");
        expect(text((await row(po))?.eta_date)).toBe("2027-01-10");
    });
});

describe("AC27 / BR22: when the PO ETA is revisable", () => {
    test("a cancelled PO answers 409 ETA_NOT_REVISABLE and stores nothing", async () => {
        const po = await seedWithEta({ quantities: [10000], status: "CANCELLED" });

        const response = await put(tokens.writer, po.po_slug, body());

        expect(response.status).toBe(409);
        expect((await failure(response)).code).toBe("ETA_NOT_REVISABLE");
        expect(text((await row(po))?.eta_date)).toBe("2027-01-10");
        expect(await prisma.purchaseTrackingChange.count({ where: { po_id: po.po_id } })).toBe(0);
    });

    test("a RECEIVED PO answers 409 ETA_NOT_REVISABLE", async () => {
        const po = await seedWithEta({ quantities: [100], status: "RECEIVED" });

        const response = await put(tokens.writer, po.po_slug, body());

        expect([response.status, (await failure(response)).code]).toEqual([409, "ETA_NOT_REVISABLE"]);
    });

    test("one shipment of the full 10,000 (Belum dikirim 0) answers 409; a shipment of 9,000 lets the revision in", async () => {
        const full = await seedWithEta({ quantities: [10000] });
        await seedShipment(full, { shipped_on: day("2027-01-05"), eta_date: day("2027-01-15"), items: [{ index: 0, qty: 10000 }] });
        const partial = await seedWithEta({ quantities: [10000] });
        await seedShipment(partial, { shipped_on: day("2027-01-05"), eta_date: day("2027-01-15"), items: [{ index: 0, qty: 9000 }] });

        const refused = await put(tokens.writer, full.po_slug, body());
        const saved = await put(tokens.writer, partial.po_slug, body({ lead_time_days: 52, reason: "Sisa menunggu produksi" }));

        expect([refused.status, (await failure(refused)).code]).toEqual([409, "ETA_NOT_REVISABLE"]);
        expect(text((await row(full))?.eta_date)).toBe("2027-01-10");
        expect(saved.status).toBe(200);
        expect(text((await row(partial))?.eta_date)).toBe("2027-01-22");
        const history = await data(await getHistory(tokens.writer, partial.po_slug)) as { items: Array<{ kind: string; reason: string | null }> };
        expect(history.items.map((entry) => [entry.kind, entry.reason])).toContainEqual(["PO_REVISION", "Sisa menunggu produksi"]);
    });
});

describe("shipment-eta-list: ETA PO as days from the PO date (BR7 to BR9)", () => {
    const detailEta = async (po: TrackingPoCommon) => (await data(await app.request(`${BASE}/${po.po_slug}`, { headers: { Authorization: `Bearer ${tokens.writer}` } })) as { eta: Record<string, unknown> }).eta;

    test("AC13: PO date 2026-04-21 and 95 days give 2026-07-25, with the old and new date in the history", async () => {
        const po = await seedItemTrackingPo({ quantities: [100], po_date: day("2026-04-21") });
        await prisma.purchaseTrackingPoEta.create({ data: { po_id: po.po_id, initial_eta_date: day("2026-07-20"), eta_date: day("2026-07-20"), version: 1, updated_by: "seed@test.local" } });

        const response = await put(tokens.writer, po.po_slug, body({ lead_time_days: 95 }));

        expect(response.status).toBe(200);
        const result = ResponsePurchaseTrackingPoEtaResultSchema.parse(await data(response));
        expect([text(result.eta.po_eta_date), result.eta.po_eta_lead_days]).toEqual(["2026-07-25", 95]);
        const journal = await prisma.purchaseTrackingChange.findFirstOrThrow({ where: { po_id: po.po_id, target: "PO_ETA" } });
        expect([journal.before, journal.after]).toEqual([{ eta_date: "2026-07-20" }, { eta_date: "2026-07-25" }]);
    });

    test("AC14: without an ETA row, 60 days set PO date + 60 and need no reason", async () => {
        const po = await seedItemTrackingPo({ quantities: [100], po_date: day("2026-04-21") });

        const response = await put(tokens.writer, po.po_slug, { idempotency_key: key(), expected_version: 0, lead_time_days: 60 });

        expect(response.status).toBe(200);
        expect(text((await row(po))?.eta_date)).toBe("2026-06-20");
    });

    test("AC17: the detail gives 95 days for ETA PO 2026-07-25", async () => {
        const po = await seedItemTrackingPo({ quantities: [100], po_date: day("2026-04-21") });
        await prisma.purchaseTrackingPoEta.create({ data: { po_id: po.po_id, initial_eta_date: day("2026-07-25"), eta_date: day("2026-07-25"), version: 1, updated_by: "seed@test.local" } });

        expect((await detailEta(po)).po_eta_lead_days).toBe(95);
    });

    test("BR9: without a PO ETA, and with an expected date before the PO date, the days are null", async () => {
        const none = await seedItemTrackingPo({ quantities: [100], po_date: day("2026-04-21") });
        await prisma.purchaseOrder.update({ where: { id: none.po_id }, data: { expected_delivery_date: null } });
        const early = await seedItemTrackingPo({ quantities: [100], po_date: day("2026-04-21") });
        await prisma.purchaseOrder.update({ where: { id: early.po_id }, data: { expected_delivery_date: day("2026-04-01") } });

        expect((await detailEta(none)).po_eta_lead_days).toBeNull();
        expect((await detailEta(early)).po_eta_lead_days).toBeNull();
    });
});

describe("AB2: replay and double submit", () => {
    test("the same key and body replays the first result (200, replayed) without a second effect or activity event", async () => {
        const po = await seedWithEta();
        const payload = body();

        const first = await put(tokens.writer, po.po_slug, payload);
        const replay = await put(tokens.writer, po.po_slug, payload);

        expect([first.status, replay.status]).toEqual([200, 200]);
        const replayed = ResponsePurchaseTrackingPoEtaResultSchema.parse(await data(replay));
        expect(replayed.replayed).toBe(true);
        expect(replayed.eta.version).toBe(2);
        expect((await row(po))?.version).toBe(2);
        expect(await prisma.purchaseTrackingChange.count({ where: { po_id: po.po_id, target: "PO_ETA" } })).toBe(1);
        expect(await prisma.loggingActivity.count({ where: { description: { contains: po.po_slug } } })).toBe(1);
    });

    test("the same key with another body is 409 IDEMPOTENCY_CONFLICT", async () => {
        const po = await seedWithEta();
        const payload = body();
        await put(tokens.writer, po.po_slug, payload);

        const conflict = await put(tokens.writer, po.po_slug, { ...payload, lead_time_days: 60 });

        expect([conflict.status, (await failure(conflict)).code]).toEqual([409, "IDEMPOTENCY_CONFLICT"]);
        expect(text((await row(po))?.eta_date)).toBe("2027-01-15");
    });

    test("a key stored before the release (hash over `eta_date`) with the new body is 409 and changes no ETA", async () => {
        const po = await seedWithEta();
        const payload = body();
        // The old command hash covered `eta_date`; its stored result has the old shape and is never parsed.
        await prisma.purchaseTrackingChange.create({
            data: {
                po_id: po.po_id, target: "PO_ETA", target_id: po.po_id, operation: "UPDATE", idempotency_key: payload.idempotency_key,
                request_hash: hashRequest({ action: "PO_ETA_SET", po_slug: po.po_slug, expected_version: 1, eta_date: "2027-01-15", reason: "Kendala produksi" }),
                actor_id: TEST_STAFF_ID, created_by: "staff@test.local", after: { eta_date: "2027-01-15" }, response: { eta: {} },
            },
        });

        const response = await put(tokens.writer, po.po_slug, payload);

        expect([response.status, (await failure(response)).code]).toEqual([409, "IDEMPOTENCY_CONFLICT"]);
        expect([text((await row(po))?.eta_date), (await row(po))?.version]).toEqual(["2027-01-10", 1]);
    });

    test("a replay still answers after a later state change made the PO not revisable", async () => {
        const po = await seedWithEta();
        const payload = body();
        await put(tokens.writer, po.po_slug, payload);
        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { status: "CANCELLED" } });

        const replay = await put(tokens.writer, po.po_slug, payload);

        expect(replay.status).toBe(200);
    });

    test("two parallel submits of one key have one effect", async () => {
        const po = await seedWithEta();
        const payload = body();

        const [a, b] = await Promise.all([put(tokens.writer, po.po_slug, payload), put(tokens.writer, po.po_slug, payload)]);

        expect([a.status, b.status]).toEqual([200, 200]);
        expect((await row(po))?.version).toBe(2);
        expect(await prisma.purchaseTrackingChange.count({ where: { po_id: po.po_id, target: "PO_ETA" } })).toBe(1);
    });
});
