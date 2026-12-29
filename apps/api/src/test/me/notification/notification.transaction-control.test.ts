import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { ResponseNotificationListSchema, ResponseNotificationSchema } from "@erp/shared/me/notification/notification.schema";
import { dataOf, getJson, postJson } from "../../forecast/sign-off/sign-off.route-helpers.js";
import { deleteSignOffRows, unitShape } from "../../fixtures/recommendation-units.js";
import { insertSignOffRow } from "../../forecast/sign-off/recommendation-flow.fixtures.js";
import { cleanupRecipientAccounts, seedRecipientAccount } from "../../purchase/po/payment/payment.fixture.js";

// bun run --cwd apps/api test ./src/test/me/notification/notification.transaction-control.test.ts
// PU3 T39 (BR11, BR18; api.md → Notifications): the two Recommendation types read with their own rule, and every other type keeps BR32.
const PREFIX = "ntf-tc";
const BASE = "/api/app/me/notifications";
const SUBMIT = "forecast:rm:submit";
const LOCAL_READ = "purchase:po:local:read";
const IMPORT_READ = "purchase:po:import:read";
const YEAR = 2064;
const UNIT = { scope: "RM_GROUP", group: "FFO", month: 5, year: YEAR } as const;

type Account = { id: string; email: string };
let holder: Account;
const slugs = {} as Record<"returned" | "adjusted", string>;
const eventIds: string[] = [];

const tokenFor = (account: Account, perms: string[]) =>
    encryptAccess({ sub: account.id, role: "staff", perms, is_system: false, email: account.email });
const list = async (token: string) => ResponseNotificationListSchema.parse(await dataOf(await getJson(`${BASE}?page=1&take=50`, token)));
const slugsOf = (page: { items: Array<{ slug: string }> }) => page.items.map((item) => item.slug).sort();

const insertEvent = async (type: "DRAFT_PO_WO_RETURNED" | "DRAFT_PO_ADJUSTED", month: number, note: string) => {
    const approver = await insertSignOffRow(
        { scope: "RM_GROUP", group: "FFO", month, year: YEAR },
        { role: "APPROVER", fingerprint: "e".repeat(64), ended_at: new Date(), ended_by: `${PREFIX}@test.local`, end_reason: "REVOKED" },
    );
    const event = await prisma.recommendationUnitEvent.create({
        data: {
            ...unitShape({ ...UNIT, month }), event_type: type, actor_email: `${PREFIX}@test.local`, sign_off_id: approver.id,
            po_slug: `${PREFIX}-gone-draft`, po_number: null, supplier_name: "Supplier TC", note,
        },
        select: { id: true },
    });
    eventIds.push(event.id);
    return event.id;
};

const addRow = async (type: "RECOMMENDATION_WO_RETURNED" | "DRAFT_PO_ADJUSTED", eventId: string, category: string) =>
    (await prisma.notification.create({
        data: { slug: `${PREFIX}-${randomUUID()}`, account_id: holder.id, type, po_id: null, unit_event_id: eventId, category },
        select: { slug: true },
    })).slug;

beforeAll(async () => {
    await cleanupRecipientAccounts(PREFIX);
    holder = await seedRecipientAccount(PREFIX, "holder", [SUBMIT, LOCAL_READ], { user: "active" });
    slugs.returned = await addRow("RECOMMENDATION_WO_RETURNED", await insertEvent("DRAFT_PO_WO_RETURNED", 5, "Qty berubah"), "LOCAL");
    slugs.adjusted = await addRow("DRAFT_PO_ADJUSTED", await insertEvent("DRAFT_PO_ADJUSTED", 6, "Disesuaikan: 2 baris"), "LOCAL");
});

afterAll(async () => {
    await prisma.notification.deleteMany({ where: { slug: { startsWith: `${PREFIX}-` } } });
    await deleteSignOffRows({ year: YEAR });
    await cleanupRecipientAccounts(PREFIX);
});

describe("GET /api/app/me/notifications: the Recommendation types", () => {
    test("RECOMMENDATION_WO_RETURNED reads with forecast:rm:submit alone, without any PO category key", async () => {
        const page = await list(await tokenFor(holder, [SUBMIT]));

        expect(slugsOf(page)).toEqual([slugs.returned]);
        expect(page.items[0]).toMatchObject({
            type: "RECOMMENDATION_WO_RETURNED",
            po: { slug: `${PREFIX}-gone-draft`, po_number: null },
            recommendation_unit: { scope: "RM_GROUP", planning_group: "FFO", prodev_projection_slug: null, month: 5, year: YEAR, label: `FFO Mei ${YEAR}` },
        });
        expect(page.total).toBe(1);
    });

    test("RECOMMENDATION_WO_RETURNED is hidden without forecast:rm:submit, also with a category read key", async () => {
        const page = await list(await tokenFor(holder, [LOCAL_READ]));

        expect(slugsOf(page)).toEqual([slugs.adjusted]);
    });

    test("DRAFT_PO_ADJUSTED reads with the category read rule and is hidden for another category", async () => {
        const withCategory = await list(await tokenFor(holder, [SUBMIT, LOCAL_READ]));
        const otherCategory = await list(await tokenFor(holder, [SUBMIT, IMPORT_READ]));
        const noKey = await list(await tokenFor(holder, []));

        expect(slugsOf(withCategory)).toEqual([slugs.returned, slugs.adjusted].sort());
        expect(withCategory.items.find((item) => item.slug === slugs.adjusted)).toMatchObject({ type: "DRAFT_PO_ADJUSTED", recommendation_unit: { label: `FFO Juni ${YEAR}` } });
        expect(slugsOf(otherCategory)).toEqual([slugs.returned]);
        expect(noKey).toMatchObject({ items: [], total: 0 });
    });

    test("the unread count follows the same read rule", async () => {
        const count = async (perms: string[]) =>
            (await dataOf<{ unread_count: number }>(await getJson(`${BASE}/unread-count`, await tokenFor(holder, perms)))).unread_count;

        expect(await count([SUBMIT])).toBe(1);
        expect(await count([LOCAL_READ])).toBe(1);
        expect(await count([SUBMIT, LOCAL_READ])).toBe(2);
        expect(await count([])).toBe(0);
    });

    test("mark read: 200 with forecast:rm:submit, 404 without it", async () => {
        const denied = await postJson(`${BASE}/${slugs.returned}/read`, {}, await tokenFor(holder, [LOCAL_READ]));
        const ok = await postJson(`${BASE}/${slugs.returned}/read`, {}, await tokenFor(holder, [SUBMIT]));

        expect(denied.status).toBe(404);
        expect(ok.status).toBe(200);
        const body = ResponseNotificationSchema.parse(await dataOf(ok));
        expect(body.read_at).not.toBeNull();
        expect(body.recommendation_unit).not.toBeNull();
    });
});
