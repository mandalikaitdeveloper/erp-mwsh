import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { startActAsSession } from "../../../lib/rbac/act-as-session.js";
import { ResponsePurchaseOrderBulkSubmitSchema } from "@erp/shared/purchase/po/po-draft.schema";
import { cleanupRbacFixtures } from "../../fixtures/rbac.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { BULK_ACTOR_EMAIL, bulkSubmitFixture, INHERITED_POLICY_REVISION } from "./po.bulk-submit.fixture.js";

// PU1 T29: POST /bulk-submit (BR12; AC29, AC30, AB7; N8 route order; S01, S02, S22).

const fixture = bulkSubmitFixture(`PBT${Date.now().toString(36).slice(-6)}-`);
const URL = "/api/app/purchase/po/bulk-submit";
const ACT = `pbt-act-${Date.now()}`;
const envelope = z.object({ status: z.literal("success"), data: ResponsePurchaseOrderBulkSubmitSchema });
const staff = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: BULK_ACTOR_EMAIL });
let orderToken = "";
let readOnlyToken = "";
const ids: Record<string, string> = {};
const keys: string[] = [];

type Draft = { slug: string; version: number };
const bodyOf = (drafts: readonly Draft[], key: string = randomUUID()) => {
    keys.push(key);
    return { items: drafts.map((draft) => ({ slug: draft.slug, expected_version: draft.version })), expected_policy_revision: INHERITED_POLICY_REVISION, idempotency_key: key };
};
const post = (body: unknown, token?: string) => app.request(URL, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify(body),
});
/** Sends one bulk request of missing slugs and returns the description of its single activity log row. */
async function loggedDescriptionOf(items: ReadonlyArray<{ slug: string; expected_version: number }>): Promise<string> {
    const key = randomUUID();
    keys.push(key);
    const res = await post({ items, expected_policy_revision: INHERITED_POLICY_REVISION, idempotency_key: key }, orderToken);
    expect(res.status).toBe(200);
    const logs = await prisma.loggingActivity.findMany({ where: { email: BULK_ACTOR_EMAIL } });
    expect(logs).toHaveLength(1);
    return logs[0]!.description;
}
const logCount = () => prisma.loggingActivity.count({ where: { email: BULK_ACTOR_EMAIL } });
const bulkRows = () => prisma.purchaseOrderBulkRequest.count({ where: { idempotency_key: { in: keys } } });

beforeAll(async () => {
    orderToken = await staff(["purchase:po:local:read", "purchase:po:local:order"]);
    readOnlyToken = await staff(["purchase:po:local:read"]);
    // An act-as session: Budi acts as Sari, who holds the keys of the local category.
    const division = await prisma.division.create({ data: { name: `${ACT} ops`, slug: `${ACT}-ops` }, select: { id: true } });
    const position = await prisma.position.create({ data: { name: `${ACT} staff`, slug: `${ACT}-staff`, rank: 1_000_004 }, select: { id: true } });
    const manager = await prisma.position.create({ data: { name: `${ACT} mgr`, slug: `${ACT}-mgr`, rank: 1_000_002 }, select: { id: true } });
    const account = async (key: string, positionId: string, permissions: string[]) => {
        const role = await prisma.role.create({ data: { slug: `${ACT}-${key}`, division_id: division.id, position_id: positionId, permissions }, select: { id: true } });
        ids[key] = (await prisma.account.create({
            data: { email: `${ACT}-${key}@test.local`, password: "original-hash", status: "ACTIVE", role_id: role.id, user: { create: { first_name: key } } },
            select: { id: true },
        })).id;
    };
    await account("budi", manager.id, []);
    await account("sari", position.id, ["purchase:po:local:read", "purchase:po:local:order"]);
    await prisma.actAsGrantDivision.create({ data: { account_id: ids.budi!, division_id: division.id, granted_by: "dev@test.local" } });
});
afterAll(async () => {
    await prisma.actAsGrantDivision.deleteMany({ where: { account: { email: { startsWith: ACT } } } });
    await cleanupRbacFixtures(ACT);
});
beforeEach(async () => { await fixture.setup(); await prisma.loggingActivity.deleteMany({ where: { email: BULK_ACTOR_EMAIL } }); });
afterEach(async () => {
    await prisma.purchaseOrderBulkRequest.deleteMany({ where: { idempotency_key: { in: keys } } });
    keys.length = 0;
    await fixture.cleanup();
    await prisma.loggingActivity.deleteMany({ where: { email: BULK_ACTOR_EMAIL } });
    await redisClient.del(`act-as:session:${ids.budi}`);
});

describe("POST /purchase/po/bulk-submit", () => {
    test("answers 401 without a token", async () => {
        const draft = await fixture.draft("L", true);

        const res = await post(bodyOf([draft]));

        expect(res.status).toBe(401);
        expect(await fixture.stateOf(draft.slug)).toEqual({ status: "DRAFT", version: draft.version, decisions: 0 });
    });

    test("answers 403 for a token without any :order key and changes no draft", async () => {
        const draft = await fixture.draft("L", true);

        const res = await post(bodyOf([draft]), readOnlyToken);

        expect(res.status).toBe(403);
        expect(((await res.json()) as { code: string }).code).toBe("FORBIDDEN");
        expect(await fixture.stateOf(draft.slug)).toEqual({ status: "DRAFT", version: draft.version, decisions: 0 });
        expect(await bulkRows()).toBe(0);
    });

    test("BR12: resolves /bulk-submit (not /:slug or the create handler), returns one result per draft, and writes one activity log with each slug and outcome", async () => {
        const [ok, incomplete] = [await fixture.draft("L", true), await fixture.draft("L", false)] as [Draft, Draft];
        const poCount = await prisma.purchaseOrder.count();

        const res = await post(bodyOf([ok, incomplete]), orderToken);

        expect(res.status).toBe(200);
        const parsed = envelope.parse(await res.json());
        expect(parsed.data).toMatchObject({ replayed: false, submitted_count: 1, published_count: 0, failed_count: 1 });
        expect(parsed.data.results.map((row) => [row.slug, row.outcome, row.code])).toEqual([[ok.slug, "SUBMITTED", null], [incomplete.slug, "FAILED", "PO_INCOMPLETE"]]);
        expect(await prisma.purchaseOrder.count()).toBe(poCount);
        const logs = await prisma.loggingActivity.findMany({ where: { email: BULK_ACTOR_EMAIL } });
        expect(logs).toHaveLength(1);
        expect(logs[0]?.description).toContain("2 draf (diajukan 1, terbit 0, gagal 1)");
        // S02: each slug is paired with its outcome, so the log shows which PO failed.
        expect(logs[0]?.description).toContain(`${ok.slug}:SUBMITTED`);
        expect(logs[0]?.description).toContain(`${incomplete.slug}:FAILED:PO_INCOMPLETE`);
    });

    test("S02: 100 drafts write one activity log under 255 characters with slug-outcome pairs and the omitted rest as a number", async () => {
        // A real slug is `po-` plus 12 characters (`makeSlug`).
        const items = Array.from({ length: 100 }, (_, index) => ({ slug: `po-${String(index).padStart(12, "0")}`, expected_version: 1 }));

        const description = await loggedDescriptionOf(items);

        expect(description.length).toBeLessThanOrEqual(255);
        expect(description).not.toContain("...");
        expect(description).toContain("100 draf");
        expect(description).toContain("gagal 100");
        const shown = description.match(/po-\d{12}:FAILED:NOT_FOUND/g) ?? [];
        expect(shown.length).toBeGreaterThanOrEqual(3);
        expect(description).toContain(`+${100 - shown.length} lainnya`);
    });

    test("S02: slugs longer than a real slug shorten the listed names and still keep the whole description under 255 characters", async () => {
        const items = Array.from({ length: 100 }, (_, index) => ({ slug: `po-missing-draft-with-a-very-long-slug-${String(index).padStart(3, "0")}`, expected_version: 1 }));

        const description = await loggedDescriptionOf(items);

        expect(description.length).toBeLessThanOrEqual(255);
        expect(description).not.toContain("...");
        expect(description).toContain("100 draf");
        expect(description).toMatch(/\+\d+ lainnya$/);
    });

    test("S26: control characters of a requested slug never reach the activity log", async () => {
        const description = await loggedDescriptionOf([{ slug: "po-a\nINFO forged line\tpo-b\u001f", expected_version: 1 }]);

        expect(description).not.toMatch(/[\u0000-\u001f\u007f]/u);
        expect(description).toContain("1 draf");
    });

    test("E03: a slug with a NUL character answers 400 before the claim, not a 500, and changes no draft", async () => {
        const ok = await fixture.draft("L", true);

        const res = await post(bodyOf([{ slug: "po-nul\u0000slug", version: 1 }, ok]), orderToken);

        expect(res.status).toBe(400);
        expect(await fixture.stateOf(ok.slug)).toEqual({ status: "DRAFT", version: ok.version, decisions: 0 });
        expect(await bulkRows()).toBe(0);
    });

    test("S11: a replay returns the stored result with replayed true and writes no second activity log", async () => {
        const draft = await fixture.draft("L", true);
        const body = bodyOf([draft]);
        await post(body, orderToken);

        const res = await post(body, orderToken);

        expect(res.status).toBe(200);
        expect(envelope.parse(await res.json()).data.replayed).toBe(true);
        expect(await logCount()).toBe(1);
    });

    test("S11: the same key with another body answers 409 IDEMPOTENCY_CONFLICT", async () => {
        const [one, two] = [await fixture.draft("L", true), await fixture.draft("L", true)] as [Draft, Draft];
        const key = randomUUID();
        await post(bodyOf([one], key), orderToken);

        const res = await post(bodyOf([one, two], key), orderToken);

        expect(res.status).toBe(409);
        expect(((await res.json()) as { code: string }).code).toBe("IDEMPOTENCY_CONFLICT");
        expect((await fixture.stateOf(two.slug)).decisions).toBe(0);
    });

    test("AC29, AB7: 101 items answer 400 and change no draft", async () => {
        const draft = await fixture.draft("L", true);
        const extra = Array.from({ length: 100 }, (_, index) => ({ slug: `po-missing-${index}`, expected_version: 1 }));

        const res = await post({ ...bodyOf([draft]), items: [{ slug: draft.slug, expected_version: draft.version }, ...extra] }, orderToken);

        expect(res.status).toBe(400);
        expect(await fixture.stateOf(draft.slug)).toEqual({ status: "DRAFT", version: draft.version, decisions: 0 });
        expect(await bulkRows()).toBe(0);
    });

    test("AB7: 0 items, a repeated slug, and a bad key answer 400 and change no draft", async () => {
        const draft = await fixture.draft("L", true);
        const item = { slug: draft.slug, expected_version: draft.version };
        const base = bodyOf([draft]);

        for (const body of [{ ...base, items: [] }, { ...base, items: [item, item] }, { ...base, idempotency_key: "not-a-uuid" }]) {
            expect((await post(body, orderToken)).status).toBe(400);
        }

        expect(await fixture.stateOf(draft.slug)).toEqual({ status: "DRAFT", version: draft.version, decisions: 0 });
        expect(await bulkRows()).toBe(0);
    });

    test("AC30: under act-as the answer is 403 ACT_AS_BLOCKED and no draft changes", async () => {
        const [one, two] = [await fixture.draft("L", true), await fixture.draft("L", true)] as [Draft, Draft];
        const { session } = await startActAsSession(ids.budi!, ids.sari!);
        const token = await encryptAccess(
            { sub: ids.sari!, role: "x", perms: [], is_system: false, email: `${ACT}-sari@test.local`, act: { sub: ids.budi!, email: `${ACT}-budi@test.local`, sid: session.sid } },
            { expiresAt: new Date(Date.now() + 10 * 60 * 1000) },
        );

        const res = await post(bodyOf([one, two]), token);

        expect(res.status).toBe(403);
        expect(((await res.json()) as { code: string }).code).toBe("ACT_AS_BLOCKED");
        for (const draft of [one, two]) expect(await fixture.stateOf(draft.slug)).toEqual({ status: "DRAFT", version: draft.version, decisions: 0 });
        expect(await bulkRows()).toBe(0);
    });
});
