import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Client } from "pg";
import type { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { detail, listApprovals } from "../../../modules/application/purchase/po/po.service.js";
import type { QueryPurchaseOrderApprovalDTO } from "@erp/shared/purchase/po/po.schema";
import type { RequestUser } from "../../../types/index.js";
import { poItemFixture, type PoItemRef } from "./po-item.fixture.js";
import { cleanupUnitFixtures } from "../../forecast/sign-off/sign-off.fixtures.js";

// bun run --cwd apps/api test ./src/test/purchase/po/po.supplier-changes-read.test.ts
// PU2 T36 (BR21, BR23, BR15; AC31 read, AC34 read, AB7 read): the detail `supplier_changes[]`, the approvals `supplier_changed`
// flag (one query for the page, D09), and the detail of a PO with lines of two periods.
const RUN = Date.now().toString(36).slice(-6);
const PREFIX = `SCR${RUN}-`;
const ACTOR = "scr-buyer@test.local";
const NAMED = `scr-named-${RUN}@test.local`;
const fixture = poItemFixture(PREFIX);
const system: RequestUser = { id: "system", role: "staff", perms: [], email: "scr-reader@test.local", is_system: true };
const approver: RequestUser = { id: "approver", role: "staff", perms: ["purchase:po:local:approve"], email: "scr-approver@test.local", is_system: false };
const approvalQuery = (): QueryPurchaseOrderApprovalDTO => ({ page: 1, take: 25 }) as QueryPurchaseOrderApprovalDTO;

const items: PoItemRef[] = [];
let supplierId = 0;
let seq = 0;

async function cleanup(): Promise<void> {
    await fixture.cleanup();
    await prisma.user.deleteMany({ where: { account: { email: NAMED } } });
    await prisma.account.deleteMany({ where: { email: NAMED } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: `${PREFIX.toUpperCase()}S-` } } });
}
beforeEach(async () => {
    await cleanup();
    seq = 0;
    items.length = 0;
    const supplier = await fixture.createSupplier("A");
    supplierId = supplier.id;
    for (const index of [0, 1]) {
        const item = await fixture.createItem(`${PREFIX}${index}`);
        items.push(item);
        await fixture.linkSupplier(item.id, supplier.id, 1500);
    }
});
afterEach(async () => { await cleanupUnitFixtures(); });
afterAll(async () => { await cleanup(); });

/** A DRAFT or PENDING_APPROVAL PO with one line per item; each line has a WO of its own period. */
async function seedPo(status: "DRAFT" | "PENDING_APPROVAL", periods: ReadonlyArray<{ month: number; year: number }>, allocate = true): Promise<{ slug: string; id: string; lineSlugs: string[] }> {
    seq += 1;
    const po = await prisma.purchaseOrder.create({ data: {
        slug: `${PREFIX.toLowerCase()}po-${seq}`, supplier_id: supplierId, source: "MANUAL", status, currency: "IDR", exchange_rate: 1,
        po_date: new Date("2026-12-10T00:00:00.000Z"), total_amount: 1000, total_amount_idr: 1000, supplier_payable_amount: 1000, supplier_payable_amount_idr: 1000,
        created_by: ACTOR, updated_by: ACTOR,
    } });
    const lineSlugs: string[] = [];
    for (const [index, period] of periods.entries()) {
        const item = items[index]!;
        const line = await prisma.purchaseOrderItem.create({ data: {
            slug: `${po.slug}-line-${index}`, po_id: po.id, item_id: item.id, item_type: "RM", unit_id: item.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
            rm_code_snapshot: item.sku, rm_name_snapshot: `Botol ${index}`, ordered_qty: 10, manual_qty: 0, unit_price: 1400,
        } });
        if (allocate) {
            const wo = await fixture.createWorkOrder(item.id, period.month, period.year, 100);
            await prisma.pOWorkOrderAllocation.create({ data: { work_order_id: wo.id, po_item_id: line.id, allocated_qty: 10, created_by: ACTOR } });
        }
        lineSlugs.push(line.slug);
    }
    return { slug: po.slug, id: po.id, lineSlugs };
}

type Side = Record<string, unknown>;
async function addChange(poId: string, type: "SUPPLIER_CHANGED" | "DRAFT_UPDATED", before: Side, after: Side, extra: { reason?: string | null; by?: string; at: Date }): Promise<void> {
    await prisma.purchaseOrderChange.create({ data: {
        po_id: poId, type, before: before as Prisma.InputJsonObject, after: after as Prisma.InputJsonObject, reason: extra.reason ?? null,
        created_by: extra.by ?? ACTOR, created_at: extra.at,
    } });
}
const supplierSide = (slug: string, name: string): Side => ({ id: 1, slug, name, category: "LOCAL" });
const at = (minute: number): Date => new Date(Date.UTC(2026, 11, 10, 8, minute));

describe("detail supplier_changes (BR21, AC31 read)", () => {
    test("returns [] when the PO has no SUPPLIER_CHANGED row", async () => {
        const po = await seedPo("DRAFT", [{ month: 12, year: 2026 }]);
        await addChange(po.id, "DRAFT_UPDATED", { version: 1, header: { notes: "a" } }, { version: 2, header: { notes: "b" } }, { at: at(1) });

        const response = await detail(po.slug, system);

        expect(response.supplier_changes).toEqual([]);
    });

    test("AC31: one change gives both suppliers, the prices before and after, the note, the actor name, and the time", async () => {
        const role = await prisma.role.findFirstOrThrow({ where: { slug: "staff" } });
        const account = await prisma.account.create({ data: { email: NAMED, password: "x", status: "ACTIVE", role_id: role.id } });
        await prisma.user.create({ data: { account_id: account.id, first_name: "Budi", last_name: "Santoso" } });
        const po = await seedPo("PENDING_APPROVAL", [{ month: 12, year: 2026 }]);
        const lineSlug = po.lineSlugs[0]!;
        await addChange(po.id, "SUPPLIER_CHANGED",
            { version: 1, header: { supplier: supplierSide("heliconia", "HELICONIA") }, lines: { [lineSlug]: { unit_price: "1500.0000" } } },
            { version: 2, header: { supplier: supplierSide("sinar", "SINAR") }, lines: { [lineSlug]: { unit_price: "1400.0000" } } },
            { reason: "Harga lebih murah", by: NAMED, at: at(5) });

        const response = await detail(po.slug, system);

        expect(response.supplier_changes).toEqual([{
            created_at: at(5), actor: NAMED, actor_name: "Budi Santoso",
            from_supplier: { slug: "heliconia", name: "HELICONIA" }, to_supplier: { slug: "sinar", name: "SINAR" },
            note: "Harga lebih murah", moved_from: null, moved_to: null, currency_before: "IDR", currency_after: "IDR",
            lines: [{ line_slug: lineSlug, item_name: "Botol 0", unit_price_before: 1500, unit_price_after: 1400 }],
        }]);
    });

    test("returns the changes oldest first and carries moved_to and a moved line with price after null", async () => {
        const po = await seedPo("DRAFT", [{ month: 12, year: 2026 }]);
        const lineSlug = po.lineSlugs[0]!;
        await addChange(po.id, "SUPPLIER_CHANGED",
            { version: 3, header: { supplier: supplierSide("b", "B") }, lines: { "gone-line": { unit_price: "900.0000" } } },
            { version: 4, header: { supplier: supplierSide("c", "C") }, lines: { "gone-line": null }, moved_lines: [{ line_slug: "gone-line", item_name: "Tutup", ordered_qty: "5.00" }], moved_to: "dpo-new" },
            { reason: "Kedua", at: at(9) });
        await addChange(po.id, "SUPPLIER_CHANGED",
            { version: 1, header: { supplier: supplierSide("a", "A") }, lines: { [lineSlug]: { unit_price: "1500.0000" } } },
            { version: 2, header: { supplier: supplierSide("b", "B") }, lines: { [lineSlug]: { unit_price: "1400.0000" } } },
            { reason: "Pertama", at: at(2) });

        const changes = (await detail(po.slug, system)).supplier_changes ?? [];

        expect(changes.map((change) => change.note)).toEqual(["Pertama", "Kedua"]);
        expect(changes[1]).toMatchObject({
            moved_to: "dpo-new", moved_from: null,
            lines: [{ line_slug: "gone-line", item_name: "Tutup", unit_price_before: 900, unit_price_after: null }],
        });
    });

    test("AC31: a whole-draft change IDR to USD shows currency_before IDR and currency_after USD", async () => {
        const po = await seedPo("DRAFT", [{ month: 12, year: 2026 }]);
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { currency: "USD" } });
        await addChange(po.id, "SUPPLIER_CHANGED",
            { version: 1, header: { supplier: supplierSide("a", "A"), currency: "IDR" } },
            { version: 2, header: { supplier: supplierSide("b", "B"), currency: "USD" } },
            { reason: "Ganti mata uang", at: at(1) });

        const changes = (await detail(po.slug, system)).supplier_changes ?? [];

        expect(changes[0]).toMatchObject({ currency_before: "IDR", currency_after: "USD" });
    });

    test("AC31: a row without a currency change shows the currency of its time; only the older of two rows changed it", async () => {
        const po = await seedPo("DRAFT", [{ month: 12, year: 2026 }]);
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { currency: "USD" } });
        await addChange(po.id, "SUPPLIER_CHANGED",
            { version: 1, header: { supplier: supplierSide("a", "A"), currency: "IDR" } },
            { version: 2, header: { supplier: supplierSide("b", "B"), currency: "USD" } },
            { reason: "Lama", at: at(1) });
        await addChange(po.id, "SUPPLIER_CHANGED",
            { version: 2, header: { supplier: supplierSide("b", "B") } },
            { version: 3, header: { supplier: supplierSide("c", "C") } },
            { reason: "Baru", at: at(2) });

        const changes = (await detail(po.slug, system)).supplier_changes ?? [];

        expect(changes.map((change) => [change.note, change.currency_before, change.currency_after])).toEqual([
            ["Lama", "IDR", "USD"],
            ["Baru", "USD", "USD"],
        ]);
    });

    test("LQ1: a target row (moved_from) lists the moved lines with the price before, and its currency does not leak to older rows", async () => {
        const po = await seedPo("DRAFT", [{ month: 12, year: 2026 }]);
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { currency: "USD" } });
        // Older row of this draft: a whole-draft change IDR to USD.
        await addChange(po.id, "SUPPLIER_CHANGED",
            { version: 1, header: { supplier: supplierSide("a", "A"), currency: "IDR" } },
            { version: 2, header: { supplier: supplierSide("b", "B"), currency: "USD" } },
            { reason: "Lama", at: at(1) });
        // Newer row: a line move into this draft; the lines came from an IDR draft.
        await addChange(po.id, "SUPPLIER_CHANGED",
            { version: 2, header: { supplier: supplierSide("a", "A"), currency: "IDR" }, lines: { "moved-line": { unit_price: "22000.0000" } } },
            { version: 3, header: { supplier: supplierSide("b", "B"), currency: "USD" }, lines: { "moved-line": { unit_price: "1.4000" } },
                moved_lines: [{ line_slug: "moved-line", item_name: "Glitter", ordered_qty: "5.00" }], moved_from: "origin-draft" },
            { reason: "Pindah", at: at(2) });

        const changes = (await detail(po.slug, system)).supplier_changes ?? [];

        expect(changes.map((change) => [change.note, change.currency_before, change.currency_after])).toEqual([
            ["Lama", "IDR", "USD"],
            ["Pindah", "IDR", "USD"],
        ]);
        expect(changes[1]).toMatchObject({
            moved_from: "origin-draft",
            lines: [{ line_slug: "moved-line", item_name: "Glitter", unit_price_before: 22000, unit_price_after: 1.4 }],
        });
    });

    test("LQ1: an older row of a target draft that was USD keeps USD after a moved_from row from an IDR draft", async () => {
        const po = await seedPo("DRAFT", [{ month: 12, year: 2026 }]);
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { currency: "USD" } });
        await addChange(po.id, "SUPPLIER_CHANGED",
            { version: 1, header: { supplier: supplierSide("a", "A") } },
            { version: 2, header: { supplier: supplierSide("b", "B") } },
            { reason: "Lama", at: at(1) });
        await addChange(po.id, "SUPPLIER_CHANGED",
            { version: 2, header: { supplier: supplierSide("a", "A"), currency: "IDR" }, lines: { "moved-line": { unit_price: "22000.0000" } } },
            { version: 3, header: { supplier: supplierSide("b", "B"), currency: "USD" }, lines: { "moved-line": { unit_price: "1.4000" } },
                moved_lines: [{ line_slug: "moved-line", item_name: "Glitter", ordered_qty: "5.00" }], moved_from: "origin-draft" },
            { reason: "Pindah", at: at(2) });

        const changes = (await detail(po.slug, system)).supplier_changes ?? [];

        expect(changes.map((change) => [change.note, change.currency_before, change.currency_after])).toEqual([
            ["Lama", "USD", "USD"],
            ["Pindah", "IDR", "USD"],
        ]);
    });

    test("a broken SUPPLIER_CHANGED row is skipped and the detail still answers", async () => {
        const po = await seedPo("DRAFT", [{ month: 12, year: 2026 }]);
        await addChange(po.id, "SUPPLIER_CHANGED", { version: 1 }, { version: 2 }, { reason: "rusak", at: at(1) });

        const response = await detail(po.slug, system);

        expect(response.supplier_changes).toEqual([]);
    });

    test("a row with a non-numeric or negative stored price is skipped, and the detail and the other rows still show", async () => {
        const po = await seedPo("DRAFT", [{ month: 12, year: 2026 }]);
        const lineSlug = po.lineSlugs[0]!;
        const sideOf = (supplier: Side, price: unknown): Side => ({ version: 1, header: { supplier }, lines: { [lineSlug]: { unit_price: price } } });
        await addChange(po.id, "SUPPLIER_CHANGED", sideOf(supplierSide("a", "A"), "oops"), sideOf(supplierSide("b", "B"), "1400.0000"), { reason: "Rusak teks", at: at(1) });
        await addChange(po.id, "SUPPLIER_CHANGED", sideOf(supplierSide("a", "A"), "1500.0000"), sideOf(supplierSide("b", "B"), "-5.0000"), { reason: "Rusak negatif", at: at(2) });
        await addChange(po.id, "SUPPLIER_CHANGED", sideOf(supplierSide("a", "A"), "1500.0000"), sideOf(supplierSide("b", "B"), "1400.0000"), { reason: "Sehat", at: at(3) });

        const response = await detail(po.slug, system);

        expect((response.supplier_changes ?? []).map((change) => change.note)).toEqual(["Sehat"]);
    });
});

describe("approvals supplier_changed (BR21, AB7 read, D09)", () => {
    test("is true only for the PO with a SUPPLIER_CHANGED row", async () => {
        const changed = await seedPo("PENDING_APPROVAL", [{ month: 12, year: 2026 }], false);
        const plain = await seedPo("PENDING_APPROVAL", [{ month: 12, year: 2026 }], false);
        await addChange(changed.id, "SUPPLIER_CHANGED",
            { version: 1, header: { supplier: supplierSide("a", "A") } }, { version: 2, header: { supplier: supplierSide("b", "B") } }, { reason: "Murah", at: at(1) });
        await addChange(plain.id, "DRAFT_UPDATED", { version: 1, header: { notes: "a" } }, { version: 2, header: { notes: "b" } }, { at: at(2) });

        const page = await listApprovals(approvalQuery(), approver);

        const flag = (slug: string): boolean | undefined => page.items.find((row) => row.slug === slug)?.supplier_changed;
        expect(flag(changed.slug)).toBe(true);
        expect(flag(plain.slug)).toBe(false);
    });

    test("D09: a page of 25 reads the flag with one extra query, as a page of 1 does", async () => {
        const countQueries = async (): Promise<number> => {
            const spy = spyOn(Client.prototype, "query");
            try {
                await listApprovals(approvalQuery(), approver);
                return spy.mock.calls.length;
            } finally {
                spy.mockRestore();
            }
        };
        const first = await seedPo("PENDING_APPROVAL", [{ month: 12, year: 2026 }], false);
        await addChange(first.id, "SUPPLIER_CHANGED", { version: 1, header: { supplier: supplierSide("a", "A") } }, { version: 2, header: { supplier: supplierSide("b", "B") } }, { reason: "x", at: at(1) });
        const one = await countQueries();

        for (let index = 0; index < 24; index += 1) {
            const po = await seedPo("PENDING_APPROVAL", [{ month: 12, year: 2026 }], false);
            if (index % 2 === 0) await addChange(po.id, "SUPPLIER_CHANGED", { version: 1, header: { supplier: supplierSide("a", "A") } }, { version: 2, header: { supplier: supplierSide("b", "B") } }, { reason: "x", at: at(1) });
        }
        const page = await listApprovals(approvalQuery(), approver);
        expect(page.items.length).toBe(25);
        const many = await countQueries();

        expect(many).toBe(one);
    });

    test("S22: the flag read is bounded by the page: it groups by po_id and fetches no row per change", async () => {
        const po = await seedPo("PENDING_APPROVAL", [{ month: 12, year: 2026 }], false);
        for (const minute of [1, 2, 3]) {
            await addChange(po.id, "SUPPLIER_CHANGED", { version: 1, header: { supplier: supplierSide("a", "A") } }, { version: 2, header: { supplier: supplierSide("b", "B") } }, { reason: "x", at: at(minute) });
        }
        const spy = spyOn(Client.prototype, "query");
        let flagSql = "";
        try {
            await listApprovals(approvalQuery(), approver);
            const texts = spy.mock.calls.map((call) => (typeof call[0] === "string" ? call[0] : (call[0] as { text?: string } | undefined)?.text ?? ""));
            flagSql = texts.find((text) => text.includes("purchase_order_changes") && text.includes("po_id") && !text.includes("purchase_orders\"")) ?? "";
        } finally {
            spy.mockRestore();
        }
        expect(flagSql).toMatch(/GROUP BY/i);
    });
});

describe("detail of lines of two periods (BR23, AC34 read)", () => {
    test("returns the allocations of both periods, each with its own month and year", async () => {
        const po = await seedPo("DRAFT", [{ month: 12, year: 2026 }, { month: 1, year: 2027 }]);

        const response = await detail(po.slug, system);

        const periods = (response.items ?? []).flatMap((line) => line.allocations.map((allocation) => `${allocation.year}-${allocation.month}`));
        expect(periods.sort()).toEqual(["2026-12", "2027-1"]);
    });
});
