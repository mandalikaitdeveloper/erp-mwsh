import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { PERMISSIONS, type PermissionKey } from "@erp/shared/rbac/permissions";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import * as s3Lib from "../../lib/s3.js";
import * as incomingService from "../../modules/application/qc/incoming/incoming.service.js";
import * as issueService from "../../modules/application/qc/issue/issue.service.js";
import { seedAwaitingReceive } from "./incoming/incoming.receive-item.fixture.js";
import { checkItem, decisionBody, defectItem, sendDecision } from "./incoming/incoming.decision-body.fixture.js";
import { jakartaDate } from "./incoming/incoming.fixture.js";
import { auth, sendReceive, token } from "./incoming/incoming.routes.fixture.js";
import { issueInput, SYSTEM_ACTOR, seedCountedLot, type IssueLot } from "./issue/issue.item.fixture.js";
import { cleanupPenyerahan } from "./penyerahan/penyerahan.fixture.js";
import { cleanupQcRows } from "./qc.fixture.js";

// qc/category-scope (plan d, T8): a QC category check needs `qc:category:<category>:read`; the Purchase read key does not open it.
// Each actor holds only the keys its case names. The wire stays the same: a refusal is 403 FORBIDDEN (api.md → Status codes).
const presignSpy = spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://s3.test/${key}`);
const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
afterAll(() => {
    presignSpy.mockRestore();
    putSpy.mockRestore();
});

const QC = PERMISSIONS.qc;
const PO = PERMISSIONS.purchase;
const INCOMING = "/api/app/qc/incoming";
const ATTACHMENT = "/api/app/qc/attachment";

/** User Q of AC2: reads and decides a Fragrance Incoming, and holds no `purchase:po:` key. */
const QC_ONLY_FRAGRANCE: PermissionKey[] = [QC.incomingRead, QC.incomingDecide, QC.categoryFragranceRead];

let fragrance: IssueLot;
let local: IssueLot;
let imported: IssueLot;

// A check writes defect rows, which the Penyerahan cleanup does not remove; `cleanupQcRows` truncates them first.
const cleanup = async (): Promise<void> => {
    await cleanupQcRows();
    await cleanupPenyerahan();
};

beforeEach(async () => {
    await cleanup();
    fragrance = await seedCountedLot({ qty: 10, category: "FRAGRANCE" });
    local = await seedCountedLot({ qty: 10, category: "LOCAL" });
    imported = await seedCountedLot({ qty: 10, category: "IMPORT" });
});
afterEach(cleanup);

const detailOf = async (perms: PermissionKey[], slug: string): Promise<Response> => app.request(`${INCOMING}/${slug}`, { headers: auth(await token(perms)) });

/** The slug of a file of the Incoming. The shipment save stores a Packing List with it. */
const packingListOf = async (incomingId: string): Promise<string> =>
    (await prisma.qCAttachment.findFirstOrThrow({ where: { incoming_id: incomingId, document_type: "PACKING_LIST" }, select: { slug: true } })).slug;

const downloadOf = async (perms: PermissionKey[], lot: IssueLot): Promise<Response> =>
    app.request(`${ATTACHMENT}/INCOMING/${lot.incoming_slug}/${await packingListOf(lot.incoming_id)}/download`, { headers: auth(await token(perms)) });

/** A check body of the whole lot with 2 rejected, on the current versions of the Incoming and the lot. */
const checkBodyOf = async (lot: IssueLot) => {
    const incoming = await incomingService.detail(lot.incoming_slug, SYSTEM_ACTOR);
    const current = incoming.items![0]!.lots[0]!;
    return { incoming, body: decisionBody(incoming, [checkItem(current, { defects: [defectItem(2, "Kemasan rusak")] })]) };
};

describe("QC category scope routes (qc/category-scope)", () => {
    test("AC2: user Q with qc:incoming:read and qc:category:fragrance:read opens a Fragrance Incoming (200) and downloads its Packing List (200)", async () => {
        const detail = await detailOf([QC.incomingRead, QC.categoryFragranceRead], fragrance.incoming_slug);
        const download = await downloadOf([QC.incomingRead, QC.categoryFragranceRead], fragrance);

        expect(detail.status).toBe(200);
        expect(((await detail.json()) as { data: { slug: string } }).data.slug).toBe(fragrance.incoming_slug);
        expect(download.status).toBe(200);
        expect(((await download.json()) as { data: { url?: string } }).data.url).toStartWith("https://s3.test/");
    });

    test("AC3: user Q of AC2 gets 403 on GET /purchase/po/:slug of that PO", async () => {
        const slug = (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: fragrance.flow.po.po_id }, select: { slug: true } })).slug;

        const res = await app.request(`/api/app/purchase/po/${slug}`, { headers: auth(await token(QC_ONLY_FRAGRANCE)) });

        expect(res.status).toBe(403);
    });

    test("AB2: a QC-only user calls the Purchase Order detail and gets 403; the body holds no price", async () => {
        const slug = (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: local.flow.po.po_id }, select: { slug: true } })).slug;

        const res = await app.request(`/api/app/purchase/po/${slug}`, { headers: auth(await token([QC.incomingRead, QC.categoryLocalRead])) });

        expect(res.status).toBe(403);
        expect(await res.text()).not.toContain("unit_price");
    });

    test("AC4: user Q of AC2 with qc:incoming:decide saves a check of a Fragrance lot (201)", async () => {
        const { body } = await checkBodyOf(fragrance);

        const res = await sendDecision(await token(QC_ONLY_FRAGRANCE), `${INCOMING}/${fragrance.incoming_slug}/decisions`, body);

        expect(res.status).toBe(201);
        expect(await prisma.qCDecision.count({ where: { incoming_id: fragrance.incoming_id } })).toBe(1);
    });

    test("AC5: user R with qc:incoming:read and purchase:po:fragrance:read only gets 403 on a Fragrance Incoming; no body detail leaks", async () => {
        const res = await detailOf([QC.incomingRead, PO.fragranceRead], fragrance.incoming_slug);

        expect(res.status).toBe(403);
        expect(((await res.json()) as { message?: string }).message).toBe("Permission required: qc:category:fragrance:read");
    });

    test("AC6: user Q of AC2 sees only the Fragrance Incoming in the list; a user with Purchase category keys only sees none (BR4)", async () => {
        const slugsOf = async (perms: PermissionKey[]): Promise<string[]> => {
            const res = await app.request(INCOMING, { headers: auth(await token(perms)) });
            expect(res.status).toBe(200);
            return ((await res.json()) as { data: { items: Array<{ slug: string }> } }).data.items.map(({ slug }) => slug);
        };

        const q = await slugsOf([QC.incomingRead, QC.categoryFragranceRead]);
        const purchaseOnly = await slugsOf([QC.incomingRead, PO.fragranceRead, PO.importRead, PO.localRead]);

        expect(q).toContain(fragrance.incoming_slug);
        expect(q).not.toContain(local.incoming_slug);
        expect(q).not.toContain(imported.incoming_slug);
        expect(purchaseOnly).toEqual([]);
    });

    test("AC7: user Q of AC2 downloads a file of an Import Incoming and gets 403 (AB5 answers 403 today)", async () => {
        const res = await downloadOf([QC.incomingRead, QC.categoryFragranceRead], imported);

        expect(res.status).toBe(403);
    });

    test("AB1: a user with only qc:category:fragrance:read gets 403 for the id, the file, and the Goods Issue of a Local Incoming; none is in the list", async () => {
        const perms = [QC.incomingRead, QC.issueRead, QC.categoryFragranceRead];
        const issue = (await issueService.create(await issueInput(local, { type: "CONSUMPTION", qty: 1, condition: "HOLD" }), SYSTEM_ACTOR)).issue;

        const detail = await detailOf(perms, local.incoming_slug);
        const file = await downloadOf(perms, local);
        const issueDetail = await app.request(`/api/app/qc/issue/${issue.slug}`, { headers: auth(await token(perms)) });
        const issueList = await app.request("/api/app/qc/issue", { headers: auth(await token(perms)) });

        expect(detail.status).toBe(403);
        expect(file.status).toBe(403);
        expect(issueDetail.status).toBe(403);
        expect(issueList.status).toBe(200);
        expect(((await issueList.json()) as { data: { items: Array<{ slug: string }> } }).data.items.map(({ slug }) => slug)).not.toContain(issue.slug);
    });

    test("AC8: user S with qc:incoming:receive, qc:category:local:read, and purchase:po:local:receive receives a Local Incoming; without the QC key it is 403", async () => {
        const flow = await seedAwaitingReceive({ qty: 100, coverage_rule: "COUNT" });
        const path = `${INCOMING}/${flow.incoming_slug}/receive`;
        const poVersion = (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: flow.po.po_id }, select: { version: true } })).version;
        const payload = () => ({
            expected_version: flow.version, expected_po_version: poVersion, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
            items: [{ po_item_slug: flow.po.po_item_slugs[0], received_qty: 100 }],
        });

        const withoutQcKey = await sendReceive(await token([QC.incomingReceive, PO.localRead, PO.localReceive]), path, payload());
        const withoutReceiveKey = await sendReceive(await token([QC.incomingReceive, QC.categoryLocalRead, PO.localRead]), path, payload());
        const received = await sendReceive(await token([QC.incomingReceive, QC.categoryLocalRead, PO.localReceive]), path, payload());

        expect(withoutQcKey.status).toBe(403);
        expect(withoutReceiveKey.status).toBe(403);
        expect(received.status).toBe(201);
    });

    test("AB4: a replay of an idempotent QC write after the actor lost the QC category key gets 403", async () => {
        const { body } = await checkBodyOf(fragrance);
        const path = `${INCOMING}/${fragrance.incoming_slug}/decisions`;
        const first = await sendDecision(await token(QC_ONLY_FRAGRANCE), path, body);

        const replayWithoutKey = await sendDecision(await token([QC.incomingRead, QC.incomingDecide, PO.fragranceRead]), path, body);
        const replayWithKey = await sendDecision(await token(QC_ONLY_FRAGRANCE), path, body);

        expect(first.status).toBe(201);
        expect(replayWithoutKey.status).toBe(403);
        expect(replayWithKey.status).toBe(200);
        expect(await prisma.qCDecision.count({ where: { incoming_id: fragrance.incoming_id } })).toBe(1);
    });
});
