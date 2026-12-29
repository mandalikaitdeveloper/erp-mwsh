import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import type { PurchaseOrderChangeType, PurchaseOrderStatus, RmPlanningGroup } from "@prisma/client";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { statementsOf } from "../../../fixtures/statements.js";
import { poItemFixture } from "../po-item.fixture.js";

// T27 (BR7, BR8; AC10): `GET /:slug/approval-progress`. The steps come from rows that already exist: the sign-off rows of the
// allocations, `purchase_approvals`, the signed document, `ordered_at`, and the SPLIT_CREATED change row of a split PO B (D10).

const PREFIX = "APG-";
const SUBMITTER = "apg-submitter@test.local";
const APPROVER = "apg-approver@test.local";
const MAKER_NAME = "Sari PPIC";
const CHECKER_NAME = "Budi Manager SC";
const fixture = poItemFixture(PREFIX);
const WO_YEAR = 2075;
const URL = (slug: string) => `/api/app/purchase/po/${slug}/approval-progress`;

const tokens = { read: "", otherCategory: "", none: "" };
const bearer = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } });
const get = async (slug: string, token: string | null = tokens.read) => app.request(URL(slug), token === null ? {} : bearer(token));

async function cleanup(): Promise<void> {
    const mine = { po: { supplier: { code: { startsWith: `${PREFIX.toUpperCase()}S-` } } } };
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: mine } });
    await prisma.purchaseOrderSignedDocument.deleteMany({ where: mine });
    await prisma.purchaseOrderChange.deleteMany({ where: mine });
    await prisma.purchaseApproval.deleteMany({ where: { purchase_order: { supplier: { code: { startsWith: `${PREFIX.toUpperCase()}S-` } } } } });
    await fixture.cleanup();
    await prisma.supplier.deleteMany({ where: { code: { startsWith: `${PREFIX.toUpperCase()}S-` } } });
    // The APPROVER rows point at the MAKER rows (Restrict), so they go first.
    await prisma.recommendationSignOff.deleteMany({ where: { signer_email: { startsWith: "apg-" }, role: "APPROVER" } });
    await prisma.recommendationSignOff.deleteMany({ where: { signer_email: { startsWith: "apg-" } } });
}
beforeAll(async () => {
    await cleanup();
    tokens.read = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read"], is_system: false, email: APPROVER });
    tokens.otherCategory = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:import:read"], is_system: false, email: APPROVER });
    tokens.none = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: APPROVER });
});
afterEach(cleanup);
afterAll(cleanup);

type Unit = { group: RmPlanningGroup; month: number };
type SeedOptions = {
    status?: PurchaseOrderStatus;
    units?: Unit[];
    lines?: number;
    approval?: { decision: "PENDING" | "APPROVED"; decidedBy?: string };
    document?: boolean;
    ordered?: boolean;
    splitFromPoId?: string;
    splitCreated?: boolean;
    endUnits?: boolean;
};

const at = (day: number) => new Date(`2027-01-${String(day).padStart(2, "0")}T03:00:00.000Z`);

/** A PO of `lines` lines. A line takes the allocation of the next unit of `units`, stamped with that unit's APPROVER row. */
async function seed(options: SeedOptions = {}): Promise<{ poId: string; slug: string }> {
    const tag = crypto.randomUUID().slice(0, 8);
    const supplier = await fixture.createSupplier(tag);
    const item = await fixture.createItem(`${PREFIX}${tag}`);
    await fixture.linkSupplier(item.id, supplier.id, 1000);
    const unit = await prisma.unit.findUniqueOrThrow({ where: { id: item.unitId } });
    const units = options.units ?? [];
    const signOffs = [];
    for (const [index, entry] of units.entries()) {
        const base = {
            scope: "RM_GROUP" as const, month: entry.month, year: WO_YEAR, planning_group: entry.group, fingerprint: "f".repeat(64),
            signer_account_id: `apg-${tag}-${index}`,
        };
        const maker = await prisma.recommendationSignOff.create({
            data: { ...base, role: "MAKER", signer_email: `apg-maker-${tag}-${index}@test.local`, signer_name: `${MAKER_NAME} ${index}`, signed_at: at(2 + index) },
        });
        const approver = await prisma.recommendationSignOff.create({
            data: { ...base, role: "APPROVER", signer_email: `apg-checker-${tag}-${index}@test.local`, signer_name: `${CHECKER_NAME} ${index}`, signed_at: at(3 + index), maker_sign_off_id: maker.id },
        });
        if (options.endUnits === true) {
            await prisma.recommendationSignOff.updateMany({ where: { id: { in: [maker.id, approver.id] } }, data: { ended_at: at(20), ended_by: "apg-revise@test.local", end_reason: "REVOKED" } });
        }
        signOffs.push(approver);
    }
    const lineCount = options.lines ?? 1;
    // One PO holds one line per item and unit, so each further line needs its own item.
    const items = [item];
    for (let index = 1; index < lineCount; index += 1) items.push(await fixture.createItem(`${PREFIX}${tag}-${index}`));
    const lines = items.map((lineItem, index) => ({
        slug: `${PREFIX}line-${tag}-${index}`.toLowerCase(), item_id: lineItem.id, item_type: "RM" as const, unit_id: lineItem.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
        rm_code_snapshot: lineItem.sku, rm_name_snapshot: `${PREFIX}${tag}`, rm_uom_snapshot: unit.name, ordered_qty: 10, cancelled_qty: 0, manual_qty: 0, unit_price: 1000,
    }));
    const status = options.status ?? "PENDING_APPROVAL";
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `${PREFIX}po-${tag}`.toLowerCase(), supplier_id: supplier.id, source: units.length > 0 ? "FORECAST_WORK_ORDER" : "MANUAL", status, currency: "IDR", exchange_rate: 1,
            version: 3, po_date: new Date(), total_amount: 10_000, total_amount_idr: 10_000, supplier_payable_amount: 10_000, supplier_payable_amount_idr: 10_000,
            created_by: SUBMITTER, updated_by: SUBMITTER,
            ...(options.ordered === true ? { ordered_by: APPROVER, ordered_at: at(10) } : {}),
            ...(options.splitFromPoId === undefined ? {} : { split_from_po_id: options.splitFromPoId, split_base_number: `B-${tag}`.slice(0, 20), split_suffix: "B" }),
            items: { create: lines },
        },
        include: { items: { select: { id: true } } },
    });
    for (const [index, line] of po.items.entries()) {
        const signOff = signOffs.length === 0 ? undefined : signOffs[index % signOffs.length];
        const wo = await prisma.rMWorkOrder.create({
            data: { item_id: items[index]!.id, item_type: "RM", month: units[index % Math.max(units.length, 1)]?.month ?? 1, year: WO_YEAR, quantity: 100, status: "APPROVED", approved_by: SUBMITTER, approved_at: new Date(), created_by: SUBMITTER },
        });
        await prisma.pOWorkOrderAllocation.create({
            data: {
                work_order_id: wo.id, po_item_id: line.id, allocated_qty: 10, created_by: SUBMITTER,
                ...(signOff === undefined ? {} : { recommendation_sign_off_id: signOff.id, work_order_priority: "NON_PRIORITY" as const }),
            },
        });
    }
    if (options.approval !== undefined) {
        await prisma.purchaseApproval.create({
            data: {
                purchase_order_id: po.id, submission_no: 1, po_version: 3, submitted_by: SUBMITTER, submitted_at: at(5), decision: options.approval.decision,
                ...(options.approval.decision === "APPROVED" ? { decided_by: options.approval.decidedBy ?? APPROVER, decided_at: at(8) } : {}),
            },
        });
    }
    if (options.document === true) {
        const key = crypto.randomUUID().slice(0, 10);
        await prisma.purchaseOrderSignedDocument.create({
            data: {
                slug: `${PREFIX}doc-${key}`.toLowerCase(), po_id: po.id, revision_no: 0, source: "APPROVE", file_key: `purchase-signed-documents/${po.id}/${key}.pdf`,
                original_name: "po-ttd-csco.pdf", mime_type: "application/pdf", size_bytes: 64, sha256: "a".repeat(64), uploaded_by: APPROVER, uploaded_at: at(8),
            },
        });
    }
    if (options.splitCreated === true) {
        const type: PurchaseOrderChangeType = "SPLIT_CREATED";
        await prisma.purchaseOrderChange.create({ data: { po_id: po.id, type, reason: "Pisah kiriman", before: {}, after: {}, created_by: SUBMITTER, created_at: at(6) } });
    }
    return { poId: po.id, slug: po.slug };
}

type Step = { key: string; group: string | null; label: string; status: string; actor_name: string | null; at: string | null; detail: string | null };
const stepsOf = async (slug: string, token: string | null = tokens.read): Promise<Step[]> => {
    const response = await get(slug, token);
    expect(response.status).toBe(200);
    return ((await response.json()) as { data: { steps: Step[] } }).data.steps;
};
const keysOf = (steps: Step[]) => steps.map((step) => step.key);

describe("auth (S01, S05)", () => {
    test("no token gives 401", async () => {
        const po = await seed();
        expect((await get(po.slug, null)).status).toBe(401);
    });

    test("a token without a read key gives 403", async () => {
        const po = await seed();
        expect((await get(po.slug, tokens.none)).status).toBe(403);
    });

    test("a read key of another category gives 403, and an unknown slug gives 404", async () => {
        const po = await seed();
        expect((await get(po.slug, tokens.otherCategory)).status).toBe(403);
        expect((await get("po-none")).status).toBe(404);
    });
});

describe("AC10, BR7: a Recommendation PO that waits for approval", () => {
    test("returns both signatures per source unit, Submit done, the approval waiting, and Ordered pending", async () => {
        const po = await seed({ units: [{ group: "FFO", month: 1 }, { group: "FP_LOCAL", month: 2 }], lines: 2, approval: { decision: "PENDING" } });
        const steps = await stepsOf(po.slug);
        expect(keysOf(steps)).toEqual(["PPIC_SIGNATURE", "MANAGER_SC_SIGNATURE", "PPIC_SIGNATURE", "MANAGER_SC_SIGNATURE", "SUBMIT", "PO_APPROVAL_DOCUMENT", "ORDERED"]);
        const signatures = steps.slice(0, 4);
        expect(signatures.map((step) => step.group)).toEqual(Array(4).fill("RECOMMENDATION_APPROVAL"));
        expect(signatures.map((step) => step.detail)).toEqual(["FFO Januari 2075", "FFO Januari 2075", "FP Local Februari 2075", "FP Local Februari 2075"]);
        expect(signatures[0]).toMatchObject({ status: "DONE", actor_name: `${MAKER_NAME} 0`, at: at(2).toISOString() });
        expect(signatures[1]).toMatchObject({ status: "DONE", actor_name: `${CHECKER_NAME} 0`, at: at(3).toISOString() });
        expect(steps[4]).toMatchObject({ key: "SUBMIT", group: null, status: "DONE", actor_name: SUBMITTER, at: at(5).toISOString(), detail: null });
        expect(steps[5]).toMatchObject({ key: "PO_APPROVAL_DOCUMENT", group: null, status: "WAITING", actor_name: null, at: null, detail: null });
        expect(steps[6]).toMatchObject({ key: "ORDERED", group: null, status: "PENDING", actor_name: null, at: null });
        expect(steps.every((step) => step.label.length > 0)).toBe(true);
    });

    test("a manual PO has no Recommendation step", async () => {
        const po = await seed({ approval: { decision: "PENDING" } });
        expect(keysOf(await stepsOf(po.slug))).toEqual(["SUBMIT", "PO_APPROVAL_DOCUMENT", "ORDERED"]);
    });

    test("a draft has Submit pending", async () => {
        const po = await seed({ status: "DRAFT" });
        const steps = await stepsOf(po.slug);
        expect(steps.map((step) => step.status)).toEqual(["PENDING", "PENDING", "PENDING"]);
    });

    test("a unit that a revise ended still shows its rows", async () => {
        const po = await seed({ units: [{ group: "FFO", month: 1 }], approval: { decision: "PENDING" }, endUnits: true });
        const steps = await stepsOf(po.slug);
        expect(steps.slice(0, 2).map((step) => [step.key, step.status, step.actor_name])).toEqual([
            ["PPIC_SIGNATURE", "DONE", `${MAKER_NAME} 0`], ["MANAGER_SC_SIGNATURE", "DONE", `${CHECKER_NAME} 0`],
        ]);
    });
});

describe("BR8: approved and Ordered POs", () => {
    test("an approved PO shows the approver, the time, and the document name", async () => {
        const po = await seed({ status: "ORDERED", ordered: true, approval: { decision: "APPROVED" }, document: true });
        const steps = await stepsOf(po.slug);
        expect(steps.find((step) => step.key === "PO_APPROVAL_DOCUMENT")).toMatchObject({ status: "DONE", actor_name: APPROVER, at: at(8).toISOString(), detail: "po-ttd-csco.pdf" });
        expect(steps.find((step) => step.key === "ORDERED")).toMatchObject({ status: "DONE", actor_name: APPROVER, at: at(10).toISOString() });
    });

    test("a PO that was Ordered before the release has the document step SKIPPED and no blocker", async () => {
        const po = await seed({ status: "ORDERED", ordered: true, approval: { decision: "APPROVED" } });
        const steps = await stepsOf(po.slug);
        expect(steps.find((step) => step.key === "PO_APPROVAL_DOCUMENT")).toMatchObject({ status: "SKIPPED", actor_name: null, at: null, detail: null });
        expect(steps.find((step) => step.key === "ORDERED")?.status).toBe("DONE");
    });

    test("the actor name comes from the account when one exists", async () => {
        const role = await prisma.role.findFirstOrThrow({ select: { id: true } });
        const account = await prisma.account.create({ data: { email: "apg-named@test.local", password: "x", role_id: role.id, user: { create: { first_name: "Dewi", last_name: "Approver" } } } });
        try {
            const po = await seed({ status: "ORDERED", ordered: true, approval: { decision: "APPROVED", decidedBy: "apg-named@test.local" }, document: true });
            const steps = await stepsOf(po.slug);
            expect(steps.find((step) => step.key === "PO_APPROVAL_DOCUMENT")?.actor_name).toBe("Dewi Approver");
        } finally {
            await prisma.user.deleteMany({ where: { account_id: account.id } });
            await prisma.account.delete({ where: { id: account.id } });
        }
    });
});

describe("a split PO B", () => {
    test("Submit comes from its SPLIT_CREATED row", async () => {
        const parent = await seed({ status: "ORDERED", ordered: true });
        const child = await seed({ status: "PENDING_APPROVAL", splitFromPoId: parent.poId, splitCreated: true });
        const steps = await stepsOf(child.slug);
        expect(steps.find((step) => step.key === "SUBMIT")).toMatchObject({ status: "DONE", actor_name: SUBMITTER, at: at(6).toISOString() });
        expect(steps.find((step) => step.key === "PO_APPROVAL_DOCUMENT")?.status).toBe("WAITING");
    });
});

describe("D09: the read does not grow with the lines", () => {
    test("a PO with 100 lines and 3 units sends the same number of statements as a PO with 1 line and 1 unit", async () => {
        // An active unit has one MAKER row and one APPROVER row, so the small PO takes a unit that the large PO does not use.
        const small = await seed({ units: [{ group: "TESTER", month: 4 }], approval: { decision: "PENDING" } });
        const large = await seed({
            units: [{ group: "FFO", month: 1 }, { group: "FP_LOCAL", month: 2 }, { group: "FP_IMPORT", month: 3 }], lines: 100, approval: { decision: "PENDING" },
        });
        expect((await stepsOf(large.slug)).length).toBe(9);
        const smallCount = await statementsOf(() => get(small.slug));
        const largeCount = await statementsOf(() => get(large.slug));
        expect(largeCount).toBe(smallCount);
    });
});
