import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import type { Prisma, PurchaseOrderChangeType } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { listHistory } from "../../../../modules/application/purchase/po/history/history.service.js";
import type { QueryPurchaseOrderHistoryDTO } from "../../../../modules/application/purchase/po/history/history.schema.js";
import { PO_ITEM_ACTOR as ACTOR } from "../po-item.fixture.js";
import type { RequestUser } from "../../../../types/index.js";

// bun test --serial src/test/purchase/po/history/history.service.test.ts
// draft-po-management T25 (BR13; AC16, AC31, AC35 read part, AB4): the history read of one PO.
const PREFIX = "phist";
const system: RequestUser = { id: "po-history", role: "staff", perms: [], email: ACTOR, is_system: true };
const localReader: RequestUser = { id: "po-history-local", role: "staff", perms: ["purchase:po:local:read"], email: ACTOR, is_system: false };
const query = (extra: Partial<QueryPurchaseOrderHistoryDTO> = {}): QueryPurchaseOrderHistoryDTO => ({ page: 1, take: 20, ...extra }) as QueryPurchaseOrderHistoryDTO;
let localSlug = "";
let importSlug = "";
let poId = "";
let tick = 0;

const cleanup = async (): Promise<void> => {
    await prisma.purchaseOrderSignedDocument.deleteMany({ where: { po: { slug: { startsWith: `${PREFIX}-` } } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po: { slug: { startsWith: `${PREFIX}-` } } } });
    await prisma.purchaseOrder.deleteMany({ where: { slug: { startsWith: `${PREFIX}-` } } });
    await prisma.supplier.deleteMany({ where: { slug: { startsWith: `${PREFIX}-` } } });
    await prisma.account.deleteMany({ where: { email: `${PREFIX}-named@test.local` } });
};

async function seedPo(slug: string, source: "LOCAL" | "IMPORT"): Promise<string> {
    const supplier = await prisma.supplier.create({ data: { code: `${PREFIX.toUpperCase()}-${source}`, slug: `${PREFIX}-supplier-${source.toLowerCase()}`, name: `${PREFIX} ${source}`, source, currency: "IDR", updated_by: ACTOR } });
    const po = await prisma.purchaseOrder.create({ data: {
        slug, supplier_id: supplier.id, source: "MANUAL", status: "DRAFT", currency: "IDR", exchange_rate: 1, po_date: new Date("2027-01-05T00:00:00.000Z"),
        total_amount: 1, total_amount_idr: 1, supplier_payable_amount: 1, supplier_payable_amount_idr: 1, created_by: ACTOR, updated_by: ACTOR,
    } });
    return po.id;
}
/** Each row gets its own minute, so the order is the time order and never the insert order (L293). */
async function addChange(type: PurchaseOrderChangeType, before: Prisma.InputJsonValue, after: Prisma.InputJsonValue, extra: { reason?: string | null; created_by?: string; at?: Date; id?: string } = {}) {
    tick += 1;
    return prisma.purchaseOrderChange.create({ data: {
        ...(extra.id === undefined ? {} : { id: extra.id }), po_id: poId, type, before, after, reason: extra.reason ?? null,
        created_by: extra.created_by ?? ACTOR, created_at: extra.at ?? new Date(Date.UTC(2027, 0, 5, 8, tick)),
    } });
}

beforeEach(async () => {
    await cleanup();
    tick = 0;
    localSlug = `${PREFIX}-po-local`;
    importSlug = `${PREFIX}-po-import`;
    poId = await seedPo(localSlug, "LOCAL");
    await seedPo(importSlug, "IMPORT");
});
afterAll(cleanup);

describe("listHistory", () => {
    test("AC16: a price change maps to one change with the line slug, before 1500.0000, and after 1450.0000", async () => {
        await addChange("DRAFT_UPDATED", { version: 1, lines: { "line-a": { unit_price: "1500.0000" } } }, { version: 2, lines: { "line-a": { unit_price: "1450.0000" } } });
        const { items, total } = await listHistory(localSlug, query(), system);
        expect(total).toBe(1);
        expect(items[0]).toMatchObject({
            type: "DRAFT_UPDATED", actor: ACTOR, reason: null,
            changes: [{ field: "unit_price", line_slug: "line-a", before: "1500.0000", after: "1450.0000" }],
        });
        expect(items[0]?.created_at).toBeInstanceOf(Date);
    });

    test("AC31: an ETA change without a reason keeps reason null and holds the two dates", async () => {
        await addChange("DRAFT_UPDATED", { version: 1, header: { expected_delivery_date: "2027-01-10" } }, { version: 2, header: { expected_delivery_date: "2027-01-15" } });
        const row = (await listHistory(localSlug, query(), system)).items[0];
        expect(row?.reason).toBeNull();
        expect(row?.changes).toEqual([{ field: "expected_delivery_date", line_slug: null, before: "2027-01-10", after: "2027-01-15" }]);
    });

    test("a stored reason is returned as it is", async () => {
        await addChange("DRAFT_UPDATED", { version: 1, header: { notes: "a" } }, { version: 2, header: { notes: "b" } }, { reason: "Koreksi catatan" });
        expect((await listHistory(localSlug, query(), system)).items[0]?.reason).toBe("Koreksi catatan");
    });

    test("AC35: a DRAFT_GENERATED row has unit_label and approver_name; other rows have neither key", async () => {
        await addChange("DRAFT_GENERATED", { version: 0 }, {
            version: 1, header: { supplier: "PHIST" }, unit_label: "FP_LOCAL · Desember 2026", recommendation_sign_off_id: "sign-off-1", approver: { email: "manager@test.local", name: "Manager SC" },
        }, { created_by: "system" });
        await addChange("DRAFT_UPDATED", { version: 1, header: { notes: "a" } }, { version: 2, header: { notes: "b" } });
        const { items } = await listHistory(localSlug, query(), system);
        const generated = items.find((row) => row.type === "DRAFT_GENERATED");
        expect(generated).toMatchObject({ unit_label: "FP_LOCAL · Desember 2026", approver_name: "Manager SC", actor: "system" });
        const updated = items.find((row) => row.type === "DRAFT_UPDATED");
        expect(updated).not.toHaveProperty("unit_label");
        expect(updated).not.toHaveProperty("approver_name");
    });

    test("an old SUBMITTED row and a row that does not parse give changes [] and keep their type", async () => {
        await addChange("SUBMITTED", { status: "DRAFT", version: 1 }, { status: "PENDING_APPROVAL", version: 2 });
        await addChange("DRAFT_UPDATED", "broken", { lines: [1, 2] });
        const { items } = await listHistory(localSlug, query(), system);
        expect(items.map((row) => [row.type, row.changes])).toEqual([["DRAFT_UPDATED", []], ["SUBMITTED", []]]);
    });

    test("orders rows by created_at desc, then id desc", async () => {
        const same = new Date("2027-02-01T00:00:00.000Z");
        // The id order is opposite to the time order for the first pair (L481).
        await addChange("DRAFT_UPDATED", { version: 1 }, { version: 2 }, { id: "00000000-0000-4000-8000-000000000001", at: same });
        await addChange("DRAFT_UPDATED", { version: 2 }, { version: 3 }, { id: "00000000-0000-4000-8000-000000000002", at: same });
        await addChange("DRAFT_CREATED", { version: 0 }, { version: 1 }, { id: "ffffffff-0000-4000-8000-000000000000", at: new Date("2027-01-01T00:00:00.000Z") });
        const { items } = await listHistory(localSlug, query(), system);
        expect(items.map((row) => row.id)).toEqual(["00000000-0000-4000-8000-000000000002", "00000000-0000-4000-8000-000000000001", "ffffffff-0000-4000-8000-000000000000"]);
    });

    test("pages the rows: total counts all, take limits, page 2 holds the rest", async () => {
        for (let index = 0; index < 5; index += 1) await addChange("DRAFT_UPDATED", { version: index }, { version: index + 1 });
        const first = await listHistory(localSlug, query({ take: 2 }), system);
        const third = await listHistory(localSlug, query({ take: 2, page: 3 }), system);
        expect([first.total, first.items.length, first.page, first.take]).toEqual([5, 2, 1, 2]);
        expect(third.items).toHaveLength(1);
        expect((await listHistory(localSlug, query(), system)).items).toHaveLength(5);
    });

    test("actor_name is the account name when found, else null", async () => {
        const email = `${PREFIX}-named@test.local`;
        const role = await prisma.role.findFirstOrThrow({ where: { slug: "staff" } });
        const account = await prisma.account.create({ data: { email, password: "x", status: "ACTIVE", role_id: role.id } });
        await prisma.user.create({ data: { account_id: account.id, first_name: "Siti", last_name: "Rahma" } });
        await addChange("DRAFT_UPDATED", { version: 1 }, { version: 2 }, { created_by: email });
        await addChange("DRAFT_UPDATED", { version: 2 }, { version: 3 }, { created_by: "nobody@test.local" });
        const { items } = await listHistory(localSlug, query(), system);
        expect(items.find((row) => row.actor === email)?.actor_name).toBe("Siti Rahma");
        expect(items.find((row) => row.actor === "nobody@test.local")?.actor_name).toBeNull();
        await prisma.user.deleteMany({ where: { account_id: account.id } });
    });

    test("PU2 T36 (BR15, AC24, AC33): the three new types map to changes[] and a broken row of a new type gives []", async () => {
        await addChange("SUPPLIER_CHANGED", { version: 1, header: { supplier: { slug: "a", name: "A" } } }, { version: 2, header: { supplier: { slug: "b", name: "B" } }, moved_to: "dpo-new" }, { reason: "Murah" });
        await addChange("DRAFT_MERGED", { version: 1 }, { version: 2, merged_from: [{ po_id: "p2", slug: "dpo-002", po_label: "DPO-002" }], lines: { "line-b": { ordered_qty: "10.00", origin_slug: "dpo-002" } } });
        await addChange("DRAFT_SPLIT", { version: 0 }, { version: 1, split_from: { slug: "dpo-010", po_label: "DPO-010" } });
        await addChange("DRAFT_SPLIT", { version: 1 }, { version: 2, lines: 7 });

        const { items } = await listHistory(localSlug, query(), system);

        const byType = (type: string) => items.filter((row) => row.type === type);
        // JSONB stores object keys in its own order, so the supplier text is compared after a parse.
        const supplierChanges = byType("SUPPLIER_CHANGED")[0]?.changes ?? [];
        expect(byType("SUPPLIER_CHANGED")[0]?.reason).toBe("Murah");
        expect(supplierChanges.map((change) => change.field)).toEqual(["supplier", "moved_to"]);
        expect(JSON.parse(String(supplierChanges[0]?.before))).toEqual({ slug: "a", name: "A" });
        expect(JSON.parse(String(supplierChanges[0]?.after))).toEqual({ slug: "b", name: "B" });
        expect(supplierChanges[1]).toEqual({ field: "moved_to", line_slug: null, before: null, after: "dpo-new" });
        expect(byType("DRAFT_MERGED")[0]?.changes.map((change) => change.field)).toEqual(["merged_from", "ordered_qty", "origin_slug"]);
        const splits = byType("DRAFT_SPLIT");
        expect(splits.map((row) => row.changes.map((change) => change.field))).toEqual([[], ["split_from"]]);
    });

    // QA BB25 (AC37, ui.md → Riwayat): the APPROVED row names the signed document; the web reads the change `signed_document_name`.
    test("an APPROVED row adds a signed_document_name change with the original name of the document; a missing document adds none", async () => {
        await prisma.purchaseOrderSignedDocument.create({ data: {
            slug: `${PREFIX}-doc-1`, po_id: poId, revision_no: 0, source: "APPROVE", file_key: `${PREFIX}/key-1.pdf`, original_name: "po-signed-rev0.pdf",
            mime_type: "application/pdf", size_bytes: 10, sha256: "a".repeat(64), uploaded_by: ACTOR,
        } });
        await addChange("APPROVED", { status: "PENDING_APPROVAL", version: 2 }, { status: "ORDERED", version: 3, po_number: "POL-1", signed_document_slug: `${PREFIX}-doc-1` });
        await addChange("APPROVED", { status: "PENDING_APPROVAL", version: 2 }, { status: "ORDERED", version: 3, po_number: "POL-1", signed_document_slug: `${PREFIX}-gone` });

        const rows = (await listHistory(localSlug, query(), system)).items;

        const names = rows.map((row) => row.changes.filter((change) => change.field === "signed_document_name").map((change) => change.after));
        expect(names).toEqual([[], ["po-signed-rev0.pdf"]]);
        expect(rows[1]!.changes).toContainEqual({ field: "signed_document_name", line_slug: null, before: null, after: "po-signed-rev0.pdf" });
    });

    test("an unknown slug answers 404", async () => {
        await expect(listHistory(`${PREFIX}-missing`, query(), system)).rejects.toMatchObject({ statusCode: 404 });
    });

    test("AB4: a reader of the local category reads a LOCAL PO and gets 403 on an IMPORT PO", async () => {
        await expect(listHistory(localSlug, query(), localReader)).resolves.toMatchObject({ total: 0 });
        await expect(listHistory(importSlug, query(), localReader)).rejects.toMatchObject({ statusCode: 403 });
    });
});
