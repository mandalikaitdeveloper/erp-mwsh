import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import type { Client } from "pg";
import { ResponseQCIncomingSamplingPlansSchema, ResponseQCIncomingSchema, type ResponseQCIncomingSamplingPlansDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { QC_DECISION_PAYLOAD_FIELD } from "@erp/shared/qc/incoming/incoming-decision.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { seedCountedItemLot } from "../qc-item.fixture.js";
import { commitTemplateDraft, commitTemplateVersion, connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { checkItem, decisionBody, decisionForm, defectItem, sendDecision } from "./incoming.decision-body.fixture.js";
import { LOCAL_PURCHASE_KEYS } from "./incoming.fixture.js";
import { cleanupItemIncoming } from "./incoming.item-cleanup.fixture.js";
import { cleanupItemFlow } from "./incoming.item-flow.fixture.js";
import { auth, BASE, routeTokens, send, token } from "./incoming.routes.fixture.js";
import {
    commitArchive,
    commitDefaultMove,
    countedLot,
    decisionRequestOf,
    decisionStateOf,
    pcsItem,
    planKeysOf,
    publishNamedVersion,
    publishPlanVersion,
    seedPlanIncoming,
    type SeededPlanIncoming,
} from "./incoming.sampling-plan.fixture.js";

// The quality routes of an Incoming: POST /:slug/decisions, GET /:slug/sampling-plans, and the sampling plan of GET /:slug.
let tokens: Awaited<ReturnType<typeof routeTokens>>;
beforeAll(async () => {
    tokens = await routeTokens();
});
// T6f: a counted lot comes from `seedCountedItemLot` (shipment save, receive, and count through the real services, on items).
const cleanup = async () => {
    // The tracking and shipping rows of `seedCountedItemLot` go first: they reference the PO lines that `cleanupItemFlow` removes.
    await cleanupItemIncoming();
    await cleanupItemFlow();
};
beforeEach(cleanup);
afterEach(cleanup);

describe("POST /qc/incoming/:slug/decisions", () => {
    test("401 without a token; needs qc:incoming:decide; 422 for lines that do not cover Total Reject, or two lots; 201 then 200 on retry", async () => {
        const { incoming: counted } = await seedCountedItemLot({ qty: 100 });
        const path = `${BASE}/${counted.slug}/decisions`;
        const body = decisionBody(counted, [checkItem(counted.items![0]!.lots[0]!, { defects: [defectItem(20, "Rusak")] })]);
        const [item] = body.decision_items;
        const noDecide = await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCount, ...LOCAL_PURCHASE_KEYS]);
        expect((await app.request(path, { method: "POST", body: decisionForm(body) })).status).toBe(401);
        expect((await sendDecision(noDecide, path, body)).status).toBe(403);
        expect((await sendDecision(tokens.local, path, { ...body, decision_items: [{ ...item, total_reject_qty: 21 }] })).status).toBe(422);
        expect((await sendDecision(tokens.local, path, { ...body, photos: [], decision_items: [{ ...item, defects: [] }] })).status).toBe(422);
        expect((await sendDecision(tokens.local, path, { ...body, decision_items: [item, item] })).status).toBe(422);
        const first = await sendDecision(tokens.local, path, body);
        expect(first.status).toBe(201);
        expect(ResponseQCIncomingSchema.safeParse(((await first.json()) as { data: unknown }).data).success).toBe(true);
        expect((await sendDecision(tokens.local, path, body)).status).toBe(200);
        expect(await prisma.loggingActivity.count({ where: { description: { contains: "Checked quality of QC Incoming" } } })).toBe(1);
    });

    test("a JSON body of an old tab answers 400 VALIDATION_ERROR and stores nothing", async () => {
        const { incoming: counted } = await seedCountedItemLot({ qty: 100 });
        const lot = counted.items![0]!.lots[0]!;

        const res = await send(tokens.local, "POST", `${BASE}/${counted.slug}/decisions`, {
            expected_version: counted.version, idempotency_key: crypto.randomUUID(),
            decision_items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, good_qty: 100, reject_qty: 0 }],
        });

        expect(res.status).toBe(400);
        expect(((await res.json()) as { code?: string }).code).toBe("VALIDATION_ERROR");
        expect(await prisma.qCDecision.count({ where: { lot: { slug: lot.slug } } })).toBe(0);
    });

    test("a body above 101 MiB answers 413 before it is parsed; a payload above 256 KiB answers 422 (S06, S22)", async () => {
        const path = `${BASE}/qci-unknown/decisions`;
        // The same valid decision with spaces around it: only its size decides.
        const valid = JSON.stringify({
            expected_version: 1, idempotency_key: crypto.randomUUID(),
            decision_items: [{ lot_slug: "qcl-unknown", expected_lot_version: 1, result: "RELEASED", total_reject_qty: 0 }],
        });
        const sendPadded = (bytes: number) => {
            const body = new FormData();
            body.append(QC_DECISION_PAYLOAD_FIELD, valid.padEnd(bytes));
            return app.request(path, { method: "POST", headers: auth(tokens.local), body });
        };
        const large = await app.request(path, {
            method: "POST", headers: { ...auth(tokens.local), "content-type": "multipart/form-data; boundary=x", "content-length": String(101 * 1024 * 1024 + 1) }, body: "--x--",
        });
        const longPayload = await sendPadded(256 * 1024 + 1);

        expect(large.status).toBe(413);
        expect(((await large.json()) as { code?: string }).code).toBe("DOCUMENT_FILE_TOO_LARGE");
        expect(longPayload.status).toBe(422);
        expect(((await longPayload.json()) as { details: Array<{ path: unknown }> }).details.map((issue) => issue.path)).toEqual([[QC_DECISION_PAYLOAD_FIELD]]);
        // At the limit the request passes both checks and reaches the lookup.
        expect((await sendPadded(256 * 1024)).status).toBe(404);
    });
});

describe("T14.12 GET /qc/incoming/:slug with a sampling plan (S01, S05, AB4)", () => {
    let observer: Client;
    beforeAll(async () => {
        observer = await connectTestClient();
    });
    afterAll(async () => {
        await observer.end();
    });

    type PlanBody = { data: { items?: Array<{ lots: Array<{ sampling_plan?: unknown }> }> } };

    /** The path of an Incoming whose one lot has a computed plan of the active version: a PCS snapshot, counted 150. */
    const incomingWithPlan = async (): Promise<string> => {
        await commitTemplateVersion(observer, 1, { default_level: "III", full_inspection_limit: 3, effective_from: "2026-07-13" });
        const seeded = await seedPlanIncoming([pcsItem({ received: "152", counted: "150" })]);
        return `${BASE}/${seeded.slug}`;
    };

    /** Positive control: a token that is not a system account, with qc:incoming:read and the LOCAL category grant. */
    const expectPlanRead = async (path: string): Promise<void> => {
        const res = await app.request(path, { headers: auth(await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.categoryLocalRead])) });
        expect(res.status).toBe(200);
        const body = (await res.json()) as PlanBody;
        expect(ResponseQCIncomingSchema.safeParse(body.data).success).toBe(true);
        expect(body.data.items?.[0]?.lots[0]?.sampling_plan).toMatchObject({
            state: "APPLICABLE", lot_qty: 150, sample_size: 32, ac: 3, re: 4, plan_key: expect.stringMatching(/^[0-9a-f]{64}$/),
        });
    };

    test("T14.12 key refusal: 401 without a token and 403 without qc:incoming:read; a staff token with the key and the grant reads the plan", async () => {
        const path = await incomingWithPlan();

        const anonymous = await app.request(path);
        const withoutKey = await app.request(path, { headers: auth(await token([PERMISSIONS.qc.categoryLocalRead])) });

        expect(anonymous.status).toBe(401);
        expect(withoutKey.status).toBe(403);
        expect(await withoutKey.text()).not.toContain("plan_key");
        await expectPlanRead(path);
    });

    test("T14.12 scope refusal (AB4): the key without the PO category grant gives 403 for a detail with a plan; a staff token with the grant reads it", async () => {
        const path = await incomingWithPlan();

        const withoutGrant = await app.request(path, { headers: auth(await token([PERMISSIONS.qc.incomingRead])) });

        expect(withoutGrant.status).toBe(403);
        expect(await withoutGrant.text()).not.toContain("plan_key");
        await expectPlanRead(path);
    });
});

describe("T15.15 and T15.16 POST /qc/incoming/:slug/decisions with a sampling plan key (AC20, AB4, AB5, AB13, S01, S05)", () => {
    let observer: Client;
    beforeAll(async () => {
        observer = await connectTestClient();
    });
    afterAll(async () => {
        await observer.end();
    });

    /** A decidable lot of 150 with a PCS snapshot under version 1, its decision path, and the valid body with the live key. */
    const decidablePlan = async () => {
        await publishPlanVersion(observer, 1);
        const seeded = await seedPlanIncoming([pcsItem(countedLot("150"))], { hold_balance: true });
        const [key] = await planKeysOf(seeded);
        const body = await decisionRequestOf(seeded, [{ lot: 0, sampling_plan_key: key! }]);
        return { seeded, path: `${BASE}/${seeded.slug}/decisions`, body };
    };

    /** Positive control: a token that is not a system account, with qc:incoming:decide and the LOCAL grant, sends the body: 201 and one plan row. */
    const expectDecisionStored = async (seeded: SeededPlanIncoming, path: string, body: Parameters<typeof decisionForm>[0]): Promise<void> => {
        const res = await sendDecision(await token([PERMISSIONS.qc.incomingDecide, PERMISSIONS.qc.categoryLocalRead]), path, body);
        expect(res.status).toBe(201);
        expect(await prisma.qCDecision.count({ where: { incoming_id: seeded.id } })).toBe(1);
        expect(await prisma.qCDecisionSamplingPlan.count({ where: { decision: { incoming_id: seeded.id } } })).toBe(1);
    };

    type DecisionItem = Record<string, unknown>;
    const BAD_ITEMS: Array<[label: string, change: (item: DecisionItem) => DecisionItem]> = [
        ["an item with sample_size", (item) => ({ ...item, sample_size: 32 })],
        ["an item with ac", (item) => ({ ...item, ac: 3 })],
        ["an item with re", (item) => ({ ...item, re: 4 })],
        ["an item with Jumlah cacat", (item) => ({ ...item, defect_qty: 0 })],
        ["an item with the recommendation", (item) => ({ ...item, recommendation: "ACCEPT" })],
        ["a key of 63 characters", (item) => ({ ...item, sampling_plan_key: String(item.sampling_plan_key).slice(0, 63) })],
        ["a key with a capital letter", (item) => ({ ...item, sampling_plan_key: `A${String(item.sampling_plan_key).slice(1)}` })],
    ];

    test.each(BAD_ITEMS)("T15.15 %s answers 422 and stores no decision, stock posting, or plan row; the valid body then stores them", async (_label, change) => {
        const { seeded, path, body } = await decidablePlan();
        const before = await decisionStateOf(seeded);

        const res = await sendDecision(tokens.local, path, { ...body, decision_items: body.decision_items.map((item) => change({ ...item })) });

        expect(res.status).toBe(422);
        expect(((await res.json()) as { code?: string }).code).toBe("VALIDATION_ERROR");
        expect(await decisionStateOf(seeded)).toEqual(before);
        await expectDecisionStored(seeded, path, body);
    });

    test("T15.16 key refusal: 401 without a token and 403 without qc:incoming:decide store nothing; the positive control stores the decision and its plan", async () => {
        const { seeded, path, body } = await decidablePlan();
        const before = await decisionStateOf(seeded);

        const anonymous = await app.request(path, { method: "POST", body: decisionForm(body) });
        const withoutKey = await sendDecision(await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.categoryLocalRead]), path, body);

        expect(anonymous.status).toBe(401);
        expect(withoutKey.status).toBe(403);
        expect(await decisionStateOf(seeded)).toEqual(before);
        await expectDecisionStored(seeded, path, body);
    });

    const SCOPE_BODIES: Array<[label: string, withPlanKey: boolean]> = [["without", false], ["with", true]];

    test.each(SCOPE_BODIES)("T15.16 scope refusal (AB4): the key without the PO category grant gives 403 for an item %s a valid sampling_plan_key and stores nothing; the positive control stores the decision and its plan", async (_label, withPlanKey) => {
        const { seeded, path, body } = await decidablePlan();
        const sent = withPlanKey
            ? body
            : { ...body, decision_items: body.decision_items.map(({ sampling_plan_key: _key, ...item }) => item) };
        const before = await decisionStateOf(seeded);

        const withoutGrant = await sendDecision(await token([PERMISSIONS.qc.incomingDecide]), path, sent);

        expect(withoutGrant.status).toBe(403);
        expect(await decisionStateOf(seeded)).toEqual(before);
        await expectDecisionStored(seeded, path, sent);
    });
});

// ─── T47 (QA Q13): the version of the plan through GET /qc/incoming/:slug ──────
// Plan 2026-12-09 T11: these cases proved the old BR6 (the Jakarta day selects the version, BB10, BB11). The default
// now selects it and no date does (sampling-standard-simplify BR11), as the service cases "T11 BR11" of
// incoming.sampling-plan.test.ts, sent through `app` with the same versions, lot, and instants.

describe("T47.6 to T47.8 GET /qc/incoming/:slug gives the plan of the default version on every Jakarta day (BR11)", () => {
    let observer: Client;
    beforeAll(async () => {
        observer = await connectTestClient();
    });
    afterAll(async () => {
        await observer.end();
    });
    afterEach(() => {
        setSystemTime();
    });

    type PlanBody = { data: { items?: Array<{ lots: Array<{ sampling_plan?: { state: string; standard?: { version_number: number } } }> }> } };

    /** An Incoming with one counted lot of 150 under a PCS snapshot. */
    const seedLot = async (): Promise<string> => {
        const seeded = await seedPlanIncoming([pcsItem(countedLot("150"))]);
        return `${BASE}/${seeded.slug}`;
    };

    /** The version number of the plan that GET returns at `instant`: the clock and the token both start at that instant. */
    const versionAt = async (path: string, instant: string): Promise<number | undefined> => {
        setSystemTime(new Date(instant));
        const res = await app.request(path, { headers: auth(await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.categoryLocalRead])) });
        setSystemTime();
        expect(res.status).toBe(200);
        const body = (await res.json()) as PlanBody;
        expect(ResponseQCIncomingSchema.safeParse(body.data).success).toBe(true);
        const plan = body.data.items?.[0]?.lots[0]?.sampling_plan;
        return plan?.state === "APPLICABLE" ? plan.standard?.version_number : undefined;
    };

    test("T47.6 at 2026-12-09 23:59:59 Asia/Jakarta (16:59:59 UTC) the detail plan uses the default version 1", async () => {
        await publishPlanVersion(observer, 1, { effective_from: "2026-07-13" });
        await publishPlanVersion(observer, 2, { effective_from: "2026-12-10" });
        const path = await seedLot();

        expect(await versionAt(path, "2026-12-09T16:59:59.000Z")).toBe(1);
    });

    test("T47.7 at 2026-12-10 00:00:00 Asia/Jakarta (2026-12-09 17:00:00 UTC), the effective date of version 2, the detail plan still uses the default version 1", async () => {
        await publishPlanVersion(observer, 1, { effective_from: "2026-07-13" });
        await publishPlanVersion(observer, 2, { effective_from: "2026-12-10" });
        const path = await seedLot();

        expect(await versionAt(path, "2026-12-09T17:00:00.000Z")).toBe(1);
    });

    test("T47.8 with versions 2 and 3 both effective 2026-12-10, the detail plan uses version 1 until the default moves to version 3", async () => {
        await publishPlanVersion(observer, 1, { effective_from: "2026-07-13" });
        await publishPlanVersion(observer, 2, { effective_from: "2026-12-10" });
        const three = await publishPlanVersion(observer, 3, { effective_from: "2026-12-10" });
        const path = await seedLot();
        expect(await versionAt(path, "2026-12-10T03:00:00.000Z")).toBe(1);

        await commitDefaultMove(observer, three);

        expect(await versionAt(path, "2026-12-10T03:00:00.000Z")).toBe(3);
    });
});

// ─── T12 (plan 2026-12-09-qc-sampling-standard-simplify): the plans of a chosen version through the route ──────
// api.md → GET /api/app/qc/incoming/:slug/sampling-plans?standard: qc:incoming:sampling-choose + qc:incoming:read + the
// PO category grant; 200, 401, 403, 404, 409, 422. The service cases are "T11 AC14" of incoming.sampling-plan.test.ts.

describe("T12 GET /qc/incoming/:slug/sampling-plans?standard (AC14, BR12, S01, S05)", () => {
    let observer: Client;
    beforeAll(async () => {
        observer = await connectTestClient();
    });
    afterAll(async () => {
        await observer.end();
    });

    type PlansBody = { data: ResponseQCIncomingSamplingPlansDTO };
    type ErrorBody = { code?: string };

    /**
     * The default "Umum AQL 4,0" as version 1 and "Kritis AQL 1,0" as version 2, both Level II with their ISO matrix, and
     * an Incoming of the LOCAL category with one counted lot of 1.000 under a PCS snapshot.
     */
    const seedChoice = async () => {
        await publishNamedVersion(observer, 1, { name: "Umum AQL 4,0", aql: 4 });
        const kritis = await publishNamedVersion(observer, 2, { name: "Kritis AQL 1,0", aql: 1 });
        const seeded = await seedPlanIncoming([pcsItem(countedLot("1000"))]);
        const plansPath = (standard: string, incomingSlug = seeded.slug) => `${BASE}/${incomingSlug}/sampling-plans?standard=${standard}`;
        return { kritis, seeded, plansPath };
    };

    /** A staff token (not a system account) with the choose key, the Incoming read key, and the LOCAL category grant. */
    const chooserToken = () => token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingSamplingChoose, PERMISSIONS.qc.categoryLocalRead]);

    test("T12 AC14: a staff token with the choose key, the read key, and the grant gets 200 with 'Kritis AQL 1,0': 80 pcs, Ac 2 / Re 3 for the lot of 1.000", async () => {
        const { kritis, seeded, plansPath } = await seedChoice();

        const res = await app.request(plansPath(kritis.slug), { headers: auth(await chooserToken()) });

        expect(res.status).toBe(200);
        const body = (await res.json()) as PlansBody;
        expect(ResponseQCIncomingSamplingPlansSchema.safeParse(body.data).success).toBe(true);
        expect(body.data.standard).toEqual({ slug: kritis.slug, version_number: 2, name: "Kritis AQL 1,0", is_default: false });
        expect(body.data.lots).toEqual([{
            lot_slug: seeded.lot_slugs[0]!,
            sampling_plan: expect.objectContaining({
                state: "APPLICABLE", level: "II", lot_qty: 1000, sample_size: 80, ac: 2, re: 3, plan_key: expect.stringMatching(/^[0-9a-f]{64}$/),
            }),
        }]);
    });

    test("T12 key refusal: 401 without a token; 403 without qc:incoming:sampling-choose and 403 without qc:incoming:read; the positive control reads the plans", async () => {
        const { kritis, plansPath } = await seedChoice();
        const path = plansPath(kritis.slug);

        const anonymous = await app.request(path);
        const withoutChoose = await app.request(path, {
            headers: auth(await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingDecide, PERMISSIONS.qc.categoryLocalRead])),
        });
        const withoutRead = await app.request(path, { headers: auth(await token([PERMISSIONS.qc.incomingSamplingChoose, PERMISSIONS.qc.categoryLocalRead])) });

        expect(anonymous.status).toBe(401);
        expect(withoutChoose.status).toBe(403);
        expect(await withoutChoose.text()).not.toContain("plan_key");
        expect(withoutRead.status).toBe(403);
        expect(await withoutRead.text()).not.toContain("plan_key");
        expect((await app.request(path, { headers: auth(await chooserToken()) })).status).toBe(200);
    });

    test("T12 scope refusal (AB4, S05): both keys without the PO category grant give 403 without a plan; the positive control reads the plans", async () => {
        const { kritis, plansPath } = await seedChoice();
        const path = plansPath(kritis.slug);

        const withoutGrant = await app.request(path, { headers: auth(await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingSamplingChoose])) });

        expect(withoutGrant.status).toBe(403);
        expect(await withoutGrant.text()).not.toContain("plan_key");
        expect((await app.request(path, { headers: auth(await chooserToken()) })).status).toBe(200);
    });

    test("T12 BR12: an archived version and the draft answer 409 SAMPLING_STANDARD_NOT_PUBLISHED", async () => {
        const { kritis, plansPath } = await seedChoice();
        await commitArchive(observer, kritis);
        const draft = await commitTemplateDraft(observer, { name: "Draft" });
        const chooser = await chooserToken();

        const archived = await app.request(plansPath(kritis.slug), { headers: auth(chooser) });
        const drafted = await app.request(plansPath(draft.slug), { headers: auth(chooser) });

        expect(archived.status).toBe(409);
        expect(((await archived.json()) as ErrorBody).code).toBe("SAMPLING_STANDARD_NOT_PUBLISHED");
        expect(drafted.status).toBe(409);
        expect(((await drafted.json()) as ErrorBody).code).toBe("SAMPLING_STANDARD_NOT_PUBLISHED");
    });

    test("T12 an unknown version answers 404 SAMPLING_STANDARD_NOT_FOUND, an unknown Incoming 404 QC_DOCUMENT_NOT_FOUND, and a missing standard 422", async () => {
        const { kritis, seeded, plansPath } = await seedChoice();
        const chooser = await chooserToken();

        const unknownVersion = await app.request(plansPath("qcs-unknown"), { headers: auth(chooser) });
        const unknownIncoming = await app.request(plansPath(kritis.slug, "qcsp-in-unknown"), { headers: auth(chooser) });
        const withoutStandard = await app.request(`${BASE}/${seeded.slug}/sampling-plans`, { headers: auth(chooser) });

        expect(unknownVersion.status).toBe(404);
        expect(((await unknownVersion.json()) as ErrorBody).code).toBe("SAMPLING_STANDARD_NOT_FOUND");
        expect(unknownIncoming.status).toBe(404);
        expect(((await unknownIncoming.json()) as ErrorBody).code).toBe("QC_DOCUMENT_NOT_FOUND");
        expect(withoutStandard.status).toBe(422);
        expect(((await withoutStandard.json()) as ErrorBody).code).toBe("VALIDATION_ERROR");
    });
});
