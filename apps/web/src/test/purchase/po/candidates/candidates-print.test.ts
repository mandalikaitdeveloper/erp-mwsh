import { describe, expect, test, vi } from "vitest";
import type { ResponseExchangeRateDTO } from "@erp/shared/master/exchange-rate/exchange-rate.schema";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { printCandidates, renderCandidatesPrintHtml } from "@/features/purchase/po/candidates/candidates-print";
import { itemFields } from "./item-fixtures";

vi.mock("@/lib/brand", () => ({ brand: { name: "Brand <Uji> & Co" } }));
const host = vi.hoisted(() => ({ printHtmlInHost: vi.fn(async (_load: () => Promise<string>) => undefined) }));
vi.mock("@/lib/utils/print-host", () => ({ printHtmlInHost: host.printHtmlInHost }));
const escapedBrand = "Brand &lt;Uji&gt; &amp; Co";

const idrRow: ResponsePurchaseRmCandidateBucketDTO = {
    ...itemFields("rm-a", "Bergamot Oil", "RM-A", "ML"),
    month: 10, year: 2026, approved_qty: 150_000,
    work_order_id: 1, work_order_version: 1,
    work_order_released: true, work_order_status: "APPROVED", work_order_quantity: 150_000, correction: null,
    supplier_slug: "sup-a", supplier_name: "PT Lokal Jaya", source: "LOCAL",
    unit_price: 0.09, currency: "IDR", min_buy: 500, locked_rate: null,
};
const usdRow: ResponsePurchaseRmCandidateBucketDTO = {
    ...idrRow, ...itemFields("rm-b", "Musk <Synthetic>", "RM-B", "KG"),
    work_order_released: true, work_order_status: "DRAFT", work_order_quantity: 10,
    correction: { quantity: 12.5, reason: "Buffer", version: 1, updated_by: "a@b.c", updated_at: null },
    supplier_name: "Euro & Co", source: "IMPORT", unit_price: 2.5, currency: "USD", min_buy: null, locked_rate: null,
};
const rates: ResponseExchangeRateDTO = {
    id: "9b0f6c2e-1f6a-4c3e-9f0e-2b5f4a7d8c11", base: "IDR",
    rates: { USD: 16000, CNY: 2200, EUR: 17500, JPY: 108 },
    fetched_at: new Date("2026-10-11T00:00:00.000Z"), stale: false,
};
const render = (rows: ResponsePurchaseRmCandidateBucketDTO[], rateSnapshot?: ResponseExchangeRateDTO) =>
    renderCandidatesPrintHtml({
        category: "IMPORT", period: { month: 10, year: 2026 }, rows, rateSnapshot,
        preparedBy: { fullName: "Budi Santoso", position: "Staff Purchasing", division: "Purchasing" },
    });

describe("renderCandidatesPrintHtml", () => {
    test("renders the legacy consolidation layout: header, period, columns, zebra table, signatures", () => {
        const html = render([idrRow]);
        expect(html).toContain("Kebutuhan dari WO - Impor");
        expect(html).toContain("Oktober 2026");
        expect(html).toContain("Tanggal Cetak:");
        expect(html).toContain(`${escapedBrand} - AUTO GENERATED`);
        for (const label of ["SKU", "Nama", "Supplier", "Kuantitas WO", "Min. Order", "Harga/Unit", "Estimasi", "Status WO"]) expect(html).toContain(label);
        expect(html).toContain("tbody tr:nth-child(even) td");
        expect(html).toContain("size: A4 landscape;");
        expect(html).toContain("thead { display: table-header-group; }");
        expect(html).toContain("Budi Santoso");
        expect(html).toContain("Staff Purchasing");
        expect(html).toContain("( Head Dept / Manager )");
        expect(html).toContain("( Direktur / CSCO )");
        expect(html).toContain('onclick="window.print()"');
    });

    test("row cells: sub-rupiah unit price, MOQ, status, correction, and the IDR-only grand total", () => {
        const html = render([idrRow]);
        expect(html).toContain("Bergamot Oil");
        expect(html).toContain("RM-A");
        expect(html).toContain("PT Lokal Jaya");
        expect(html).toContain("150.000 ML");
        expect(html).toContain("Rp0,09");
        expect(html).toContain("Rp13.500");
        expect(html).toContain(">500<");
        expect(html).toContain("APPROVED");
        expect(html).toContain("Grand Total Estimasi");
        expect(html).toContain("Total IDR");
        expect(html).not.toContain("Setara IDR");
        expect(html).not.toContain("17.000");
    });

    test("foreign rows add a USD bucket, the IDR equivalent, and name the master rate used", () => {
        const html = render([idrRow, usdRow], rates);
        expect(html).toContain("$2,50 USD");
        expect(html).toContain("$25,00 USD");
        expect(html).toContain("≈ Rp400.000");
        expect(html).toContain("Total USD");
        expect(html).toContain("Setara IDR");
        expect(html).toContain("Rp413.500");
        expect(html).toContain("USD 1 = Rp16.000");
        expect(html).toContain("Usulan koreksi: 12,5 KG");
        expect(html).toContain("DRAFT");
        expect(html).toContain("-"); // MOQ null
    });

    test("a hidden price (null unit_price and currency) prints '-' and stays out of the totals", () => {
        const hiddenRow: ResponsePurchaseRmCandidateBucketDTO = {
            ...idrRow, ...itemFields("rm-h", "Hidden Price Item", "RM-H", "KG"), unit_price: null, currency: null, min_buy: 7,
        };
        const html = render([hiddenRow]);
        expect(html).toContain("Hidden Price Item");
        expect(html).not.toContain("NaN");
        expect(html).not.toContain("null");
        expect(html).not.toContain("Rp0");
        expect(html).not.toContain("Total IDR");
        const row = html.slice(html.indexOf("Hidden Price Item"));
        expect(row.match(/<td class="num">-<\/td>/g)).toHaveLength(1); // Harga/Unit cell
        expect(row).toContain('<td class="num"><strong>-</strong></td>'); // Estimasi cell
        const mixed = render([idrRow, hiddenRow]);
        expect(mixed).toContain("Total IDR");
        expect(mixed).toContain("Rp13.500");
    });

    test("D4: a total that skips a hidden price is the subtotal of the visible prices, with the counts of both groups", () => {
        const hiddenRow: ResponsePurchaseRmCandidateBucketDTO = {
            ...idrRow, ...itemFields("rm-h", "Hidden Price Item", "RM-H", "KG"), unit_price: null, currency: null,
        };
        const mixed = render([idrRow, usdRow, hiddenRow], rates);
        expect(mixed).toContain("Subtotal Estimasi (harga terlihat)");
        expect(mixed).toContain("2 kandidat dihitung");
        expect(mixed).toContain("1 kandidat tanpa harga tidak dihitung");
        expect(mixed).not.toContain("Grand Total Estimasi");
        // No hidden price: the total covers every candidate and keeps its own label.
        const complete = render([idrRow, usdRow], rates);
        expect(complete).toContain("Grand Total Estimasi");
        expect(complete).not.toContain("Subtotal Estimasi");
    });

    test("missing rate says so instead of converting", () => {
        const html = render([usdRow]);
        expect(html).toContain("Kurs USD belum tersedia");
        expect(html).not.toContain("≈ Rp");
    });

    test("locked rows print the locked rate and date; the total note lists every rate source", () => {
        const lockedRow = { ...usdRow, ...itemFields("rm-c", "Oud", "RM-C", "KG"), work_order_status: "APPROVED" as const,
            locked_rate: { rates: { USD: 15000, CNY: 2100, EUR: 17000, JPY: 100 }, fetched_at: new Date("2026-10-09T01:00:00.000Z") } };
        const html = render([idrRow, usdRow, lockedRow], rates);
        expect(html).toContain("≈ Rp375.000");
        expect(html).toContain("kurs terkunci 9/10/2026");
        expect(html).toContain("≈ Rp400.000");
        expect(html).toContain("kurs live 11/10/2026");
        expect(html).toContain("USD 1 = Rp15.000 · kurs terkunci 9/10/2026");
        expect(html).toContain("USD 1 = Rp16.000 · kurs live 11/10/2026");
        expect(html).toContain("PO memakai kurs kesepakatan yang diisi saat Tambah ke PO");
    });

    test("APPROVED row without a snapshot prints belum terkunci, with or without a live rate", () => {
        const unlocked = { ...usdRow, work_order_status: "APPROVED" as const, locked_rate: null };
        expect(render([unlocked], rates)).toContain("kurs live (belum terkunci) 11/10/2026");
        const withoutRate = render([unlocked], undefined);
        expect(withoutRate).toContain(">belum terkunci<");
        expect(withoutRate).toContain("Kurs USD belum tersedia");
    });

    test("a locked row's rate source is still listed when another row lacks a rate", () => {
        const lockedRow = { ...usdRow, ...itemFields("rm-c", "Oud", "RM-C", "KG"), work_order_status: "APPROVED" as const,
            locked_rate: { rates: { USD: 15000, CNY: 2100, EUR: 17000, JPY: 100 }, fetched_at: new Date("2026-10-09T01:00:00.000Z") } };
        const eurDraft = { ...usdRow, ...itemFields("rm-d", "Rose", "RM-D", "KG"), currency: "EUR" as const, work_order_status: "DRAFT" as const };
        const html = render([lockedRow, eurDraft], undefined);
        expect(html).toContain("Kurs EUR belum tersedia");
        expect(html).toContain("USD 1 = Rp15.000 · kurs terkunci 9/10/2026");
        expect(html).not.toContain("Setara IDR");
    });

    test("a stale live snapshot is flagged in the row and the total note", () => {
        const html = render([usdRow], { ...rates, stale: true });
        expect(html).toContain("kurs live 11/10/2026 (stale)");
        expect(html).toContain("USD 1 = Rp16.000 · kurs live 11/10/2026 (stale)");
    });

    test("locked rows need no live snapshot", () => {
        const lockedRow = { ...usdRow, work_order_status: "APPROVED" as const,
            locked_rate: { rates: { USD: 15000, CNY: 2100, EUR: 17000, JPY: 100 }, fetched_at: new Date("2026-10-09T01:00:00.000Z") } };
        const html = render([lockedRow], undefined);
        expect(html).toContain("≈ Rp375.000");
        expect(html).not.toContain("belum tersedia");
    });

    // T21 (AC19 screen part): the print shows the SKU, the name with the type, and the item unit; no RM column.
    test("print shows the SKU column, the item name with its type, and the unit", () => {
        const html = render([idrRow]);
        expect(html).toContain("<th>SKU</th>");
        expect(html).toContain("<th>Nama</th>");
        expect(html).not.toContain("Bahan Baku");
        expect(html).toContain('<td class="mono"><strong>RM-A</strong></td>');
        expect(html).toContain("<strong>Bergamot Oil</strong><span class=\"sub\">RM</span>");
        expect(html).toContain("150.000 ML");
    });

    test("escapes user-controlled text and uses no screen palette classes", () => {
        const html = render([usdRow], rates);
        expect(html).toContain("Musk &lt;Synthetic&gt;");
        expect(html).toContain("Euro &amp; Co");
        expect(html).not.toContain("<Synthetic>");
        expect(html).not.toMatch(/\b(?:bg|text|border)-(?:slate|amber|emerald|blue)-\d{2,3}\b/);
    });

    test("empty rows still render a document with the empty state", () => {
        const html = render([]);
        expect(html).toContain("Tidak ada kebutuhan dari WO untuk dicetak");
        expect(html).not.toContain("Grand Total Estimasi");
    });
});

describe("printCandidates (wo-single-approval AC47)", () => {
    test("sends the rendered list to the noopener print host, never a sized popup", async () => {
        host.printHtmlInHost.mockClear();
        const options = { category: "IMPORT" as const, period: { month: 10, year: 2026 }, rows: [idrRow], rateSnapshot: rates };
        await printCandidates(options);
        expect(host.printHtmlInHost).toHaveBeenCalledTimes(1);
        expect(await host.printHtmlInHost.mock.lastCall?.[0]()).toBe(renderCandidatesPrintHtml(options));
    });

    test("rejects with the print host error", async () => {
        host.printHtmlInHost.mockRejectedValueOnce(new Error("Pop-up diblokir browser."));
        await expect(printCandidates({ category: "LOCAL", period: { month: 10, year: 2026 }, rows: [] })).rejects.toThrow("Pop-up diblokir browser.");
    });
});

describe("candidates print with approver boxes (AC24, AC25)", () => {
    // The approver sign-off of the main group (BR15, BR20), not a per-WO approval.
    const approver = (name: string, url: string | null = null) => ({ signer_name: name, signature_url: url, signed_at: new Date("2026-11-22T03:00:00.000Z") });
    const signed = { status: "VALID" as const, signer_name: "Nama P", signature_url: "https://files.example.com/p.png", signed_at: new Date("2026-11-23T03:15:00.000Z") };
    const unsigned = { status: "UNSIGNED" as const, signer_name: null, signature_url: null, signed_at: null };
    const withApprovers = (approverSignOff: ReturnType<typeof approver> | null, sign_off: typeof signed | typeof unsigned = signed) =>
        renderCandidatesPrintHtml({
            category: "IMPORT", period: { month: 10, year: 2026 }, rows: [idrRow], approvals: { approvers: [], sign_off, approver_sign_off: approverSignOff, units: [] },
            preparedBy: { fullName: "Budi Santoso", position: "Staff Purchasing", division: "Purchasing" },
        });

    test("AC36: Dibuat Oleh is the sign-off of the main group, Diketahui Oleh the approver sign-off (AC49), Disetujui Oleh the fixed text", () => {
        const html = withApprovers(approver("Nama C", "https://files.example.com/c.png"));

        expect(html).toContain("Nama P");
        expect(html).toContain("23 Nov 2026");
        expect(html).toContain('<img class="sign-img" src="https://files.example.com/p.png"');
        expect(html).not.toContain("Budi Santoso");
        expect(html).not.toContain("Staff Purchasing");
        expect([...html.matchAll(/class="sign-title">([^<]*)</g)].map((m) => m[1])).toEqual(["Dibuat Oleh:", "Diketahui Oleh:", "Disetujui Oleh:"]);
        expect(html).toContain("Nama C");
        expect(html).toContain('<img class="sign-img" src="https://files.example.com/c.png"');
        expect(html).toContain("repeat(3");
        expect(html).toContain("( Direktur / CSCO )");
        expect(html).not.toContain("( Head Dept / Manager )");
    });

    test("AC25: without an approver sign-off Diketahui Oleh has the caption and no name", () => {
        const html = withApprovers(null, unsigned);

        expect(html.match(/Diketahui Oleh/g)).toHaveLength(1);
        expect(html).toContain("( Head Dept / Manager )");
        expect(html).toContain("( Direktur / CSCO )");
        expect(html).not.toContain("<img");
    });

    test("AC37: an unsigned or stale unit shows Belum ditandatangani in Dibuat Oleh", () => {
        expect(withApprovers(approver("Nama C"), unsigned)).toContain("Belum ditandatangani");
        expect(withApprovers(approver("Nama C"), { ...unsigned, status: "STALE" as never })).toContain("Belum ditandatangani — isi berubah setelah ditandatangani");
        expect(withApprovers(approver("Nama C"), unsigned)).not.toContain("Nama P");
    });

    test("escapes the approver names and drops an unsafe image URL", () => {
        const html = withApprovers(approver("<script>alert(1)</script>", "javascript:alert(1)"), { ...signed, signer_name: "<b>P</b>" });

        expect(html).not.toContain("<script>alert(1)");
        expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
        expect(html).not.toContain("javascript:");
        expect(html).toContain("&lt;b&gt;P&lt;/b&gt;");
    });

    test("printCandidates loads the approvers right before the print opens and prints them", async () => {
        host.printHtmlInHost.mockClear();
        const loadApprovals = vi.fn(async () => ({ approvers: [], sign_off: signed, approver_sign_off: approver("Nama C"), units: [] }));

        await printCandidates({ category: "IMPORT", period: { month: 10, year: 2026 }, rows: [idrRow] }, loadApprovals);
        expect(loadApprovals).not.toHaveBeenCalled();
        const html = await host.printHtmlInHost.mock.calls[0]![0]();

        expect(loadApprovals).toHaveBeenCalledTimes(1);
        expect(html).toContain("Nama C");
        expect(html).toContain("Nama P");
    });

    test("printCandidates opens the print without a loader as before", async () => {
        host.printHtmlInHost.mockClear();

        await printCandidates({ category: "IMPORT", period: { month: 10, year: 2026 }, rows: [idrRow] });
        const html = await host.printHtmlInHost.mock.calls[0]![0]();

        expect(html).toContain("( Direktur / CSCO )");
    });

    test("F2: a partial print adds the note; a whole print does not", () => {
        const base = { category: "IMPORT" as const, period: { month: 10, year: 2026 }, rows: [idrRow], approvals: { approvers: [], sign_off: signed, approver_sign_off: approver("Nama C"), units: [] } };

        expect(renderCandidatesPrintHtml({ ...base, partial: true })).toContain("Tanda tangan berlaku untuk seluruh Rekomendasi, bukan hanya baris yang dicetak.");
        expect(renderCandidatesPrintHtml(base)).not.toContain("Tanda tangan berlaku");
    });
});
