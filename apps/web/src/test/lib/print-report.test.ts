import { describe, expect, test, vi } from "vitest";
import { renderCanonicalPrintHtml, renderDocumentPrintHtml } from "@/lib/utils/print-report";

vi.mock("@/lib/brand", () => ({ brand: { name: "Brand <Uji> & Co" } }));
const escapedBrand = "Brand &lt;Uji&gt; &amp; Co";

describe("renderCanonicalPrintHtml (Print Report Standard Canonical)", () => {
    const mockColumns = [
        { key: "code", label: "KODE" },
        { key: "name", label: "NAMA" },
        { key: "stock", label: "STOK" },
    ];

    const mockRows = [
        { code: "RM-001", name: "Fragrance Rose", stock: 150 },
        { code: "RM-002", name: "Alcohol 96%", stock: 500 },
    ];

    test("generates full HTML with 2-column header, auto-generated stamp, and border-b-2", () => {
        const html = renderCanonicalPrintHtml({
            title: "Daftar Raw Material",
            subtitle: "Laporan Master / Inventory Data",
            columns: mockColumns,
            rows: mockRows,
        });

        expect(html).toContain("<!doctype html>");
        expect(html).toContain(`Daftar Raw Material - ${escapedBrand}`);
        expect(html).toContain("Laporan Master / Inventory Data");
        expect(html).toContain(`${escapedBrand} - AUTO GENERATED`);
        expect(html).toContain("Tanggal Cetak:");
        expect(html).toContain("border-b-2 border-slate-900");
    });

    test("generates table structure with # column, header cell styles, and zebra stripe classes", () => {
        const html = renderCanonicalPrintHtml({
            title: "Test Table",
            columns: mockColumns,
            rows: mockRows,
        });

        expect(html).toContain('<th style="width:40px">#</th>');
        expect(html).toContain("<th>KODE</th>");
        expect(html).toContain("<th>NAMA</th>");
        expect(html).toContain("<th>STOK</th>");
        expect(html).toContain("RM-001");
        expect(html).toContain("Fragrance Rose");
        expect(html).toContain("150");
        expect(html).toContain("tbody tr:nth-child(even)");
    });

    test("includes 3-column signature area with PPIC, Head Dept/Manager, and Direktur/CSCO", () => {
        const html = renderCanonicalPrintHtml({
            title: "Test Signatures",
            columns: mockColumns,
            rows: mockRows,
        });

        expect(html).toContain("Dibuat Oleh:");
        expect(html).toContain("( PPIC )");
        expect(html).toContain("Diketahui Oleh:");
        expect(html).toContain("( Head Dept / Manager )");
        expect(html).toContain("Disetujui Oleh:");
        expect(html).toContain("( Direktur / CSCO )");
        expect(html).toContain("break-inside: avoid");
    });

    test("includes canonical @media print CSS rules for A4 landscape and table headers", () => {
        const html = renderCanonicalPrintHtml({
            title: "Test CSS",
            columns: mockColumns,
            rows: mockRows,
        });

        expect(html).toContain("size: A4 landscape;");
        expect(html).toContain("margin: 10mm 5mm;");
        expect(html).toContain("thead { display: table-header-group; }");
        expect(html).toContain("padding-top: 30px !important;");
        expect(html).toContain("break-inside: avoid !important;");
        expect(html).toContain("-webkit-print-color-adjust: exact;");
    });

    test("escapes HTML in data cells and titles to prevent XSS", () => {
        const html = renderCanonicalPrintHtml({
            title: '<script>alert("xss")</script>',
            columns: [{ key: "name", label: "NAMA" }],
            rows: [{ name: '<b>Bad & "Ugly"</b>' }],
        });

        expect(html).not.toContain('<script>alert("xss")</script>');
        expect(html).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
        expect(html).toContain("&lt;b&gt;Bad &amp; &quot;Ugly&quot;&lt;/b&gt;");
    });
});

describe("renderDocumentPrintHtml (document print: metadata, items, watermark, signatures)", () => {
    const base = {
        title: "Dokumen QC",
        documentNumber: "QCH-2026-0001",
        revision: 2,
        status: "Menunggu Kepala QC",
        fields: [
            { label: "Supplier", value: "PT Pemasok" },
            { label: "Catatan", value: null },
        ],
        columns: [
            { key: "rm", label: "Material" },
            { key: "qty", label: "Jumlah", align: "right" as const },
        ],
        rows: [{ rm: "Alkohol", qty: 80 }],
        signatures: [
            { title: "Dibuat oleh", role: "Petugas QC", name: "Ani", detail: "ani@example.com" },
            { title: "Disetujui", role: "Kepala QC", name: null, detail: null },
            { title: "Disetujui", role: "Kepala Gudang RM", name: null, detail: null },
            { title: "Diserahkan oleh", role: "Petugas penyerah", name: null, detail: null },
            { title: "Diterima oleh", role: "Petugas gudang RM", name: null, detail: null },
        ],
        generatedAt: new Date("2026-10-19T03:00:00.000Z"),
    };

    test("prints the number, revision, status, metadata, and item rows", () => {
        const html = renderDocumentPrintHtml(base);
        expect(html).toContain("QCH-2026-0001");
        expect(html).toContain("Revisi 2");
        expect(html).toContain("Menunggu Kepala QC");
        expect(html).toContain("PT Pemasok");
        expect(html).toContain("<th>Material</th>");
        expect(html).toContain('<td class="num">80</td>');
        // A blank metadata value prints a dash, not "null".
        expect(html).not.toContain(">null<");
    });

    test("lays out five signatures in a three-column grid and keeps the identity block on one page", () => {
        const html = renderDocumentPrintHtml(base);
        expect(html.match(/class="sig-box"/g)).toHaveLength(5);
        expect(html).toContain("grid-template-columns: repeat(3, 1fr)");
        expect(html).toContain('class="doc-meta"');
        expect(html).toMatch(/\.doc-meta \{[^}]*break-inside: avoid/);
        expect(html).toContain("thead { display: table-header-group; }");
        expect(html).toContain("size: A4 landscape;");
        expect(html).toContain("Ani");
        expect(html).toContain("ani@example.com");
    });

    test("prints the watermark only when one is given", () => {
        expect(renderDocumentPrintHtml(base)).not.toContain('class="watermark"');
        const marked = renderDocumentPrintHtml({ ...base, watermark: "BELUM DISETUJUI" });
        expect(marked).toContain('<div class="watermark" aria-hidden="true">BELUM DISETUJUI</div>');
    });

    test("escapes every free-text value, including fields, rows, signatures, and the watermark", () => {
        const evil = '<img src=x onerror="alert(1)">';
        const html = renderDocumentPrintHtml({
            ...base,
            title: evil,
            documentNumber: evil,
            status: evil,
            watermark: evil,
            fields: [{ label: evil, value: evil }],
            rows: [{ rm: evil, qty: 1 }],
            signatures: [{ title: evil, role: evil, name: evil, detail: evil }],
            footnote: evil,
        });
        expect(html).not.toContain("<img");
        expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    });

    test("does not change the canonical list print", () => {
        const before = renderCanonicalPrintHtml({ title: "Daftar", columns: [{ key: "a", label: "A" }], rows: [{ a: 1 }] });
        expect(before).toContain("( Direktur / CSCO )");
        expect(before).not.toContain('class="doc-meta"');
    });

    test("a document with sections prints one titled table per section, and one table without them", () => {
        const count = (html: string) => html.match(/<table>/g)?.length;
        expect(count(renderDocumentPrintHtml(base))).toBe(1);
        const html = renderDocumentPrintHtml({ ...base, tableTitle: "Barang", sections: [{ title: "Cacat <b>", columns: base.columns, rows: [{ rm: "Tutup", qty: 3 }] }] });
        expect(count(html)).toBe(2);
        expect(html).toContain('<h2 class="table-title">Barang</h2>');
        expect(html).toContain('<h2 class="table-title">Cacat &lt;b&gt;</h2>');
        expect(html.indexOf("Tutup")).toBeLessThan(html.indexOf('class="signature-area"'));
    });

    test("a form print is A4 portrait; other prints stay landscape", () => {
        expect(renderDocumentPrintHtml(base)).toContain("size: A4 landscape");
        expect(renderDocumentPrintHtml({ ...base, orientation: "portrait" })).toContain("size: A4 portrait");
    });

    test("intro, blocks, photos, and statement print in form order, escaped", () => {
        const html = renderDocumentPrintHtml({
            ...base,
            intro: "Pada hari <Senin>",
            photos: { title: "III. Dokumentasi", items: [{ src: "https://files.example.com/a.jpg?x=1&y=2", caption: "Foto 1. Tutup <bocor>" }] },
            blocks: [
                { title: "IV. Tindakan", lines: [{ label: "Tindakan Perbaikan", text: null }] },
                { title: "V. Kesimpulan", lines: [{ text: "Supplier <kirim> ulang" }] },
            ],
            statement: "Demikian <BA> ini",
        });
        const order = ["Pada hari &lt;Senin&gt;", "<table>", "III. Dokumentasi", "IV. Tindakan", "V. Kesimpulan", "Demikian &lt;BA&gt; ini", 'class="signature-area"'];
        const positions = order.map((text) => html.indexOf(text));
        expect(positions.every((position) => position >= 0)).toBe(true);
        expect([...positions].sort((a, b) => a - b)).toEqual(positions);
        expect(html).toContain('<img src="https://files.example.com/a.jpg?x=1&amp;y=2" alt="Foto 1. Tutup &lt;bocor&gt;"');
        expect(html).toContain("Supplier &lt;kirim&gt; ulang");
        expect(html).toContain('<span class="block-label">Tindakan Perbaikan</span><span class="block-blank"></span>');
    });

    // form-templates N11: only a block that asks for it gets its label at the top. Every other document keeps its markup and its CSS.
    test("longText puts the label of a text at the top and wraps a long word; a block without it, and an empty line, print as before", () => {
        const lines = [{ label: "Akar <Masalah>", text: "Baris 1\nBaris <2>" }, { label: "Tindakan", text: null }];
        const plain = renderDocumentPrintHtml({ ...base, blocks: [{ title: "IV", lines }] });
        const long = renderDocumentPrintHtml({ ...base, blocks: [{ title: "IV", lines, longText: true }] });
        const asBefore = '<p class="block-line"><span class="block-label">Akar &lt;Masalah&gt;</span><span class="block-text">Baris 1\nBaris &lt;2&gt;</span></p>';
        const empty = '<p class="block-line"><span class="block-label">Tindakan</span><span class="block-blank"></span></p>';

        expect(plain).toContain(asBefore + empty);
        expect(plain).toContain(".block-line { display: flex; gap: 8px; align-items: flex-end; margin: 6px 0; min-height: 16px; }");
        for (const html of [plain, renderDocumentPrintHtml(base)]) expect(html).not.toContain("long-text");

        expect(long).toContain(asBefore.replace('"block-line"', '"block-line long-text"') + empty);
        expect(long).toMatch(/\.long-text \{ align-items: flex-start; \}/);
        expect(long).toMatch(/\.long-text \.block-text \{ overflow-wrap: anywhere; \}/);
        // The rest of the page is the same document.
        const rest = (html: string) => html.replace(/\n *\.(long-text|sig-document)[^\n]*/g, "").replaceAll(" long-text", "").replace(/<p class="sig-document">[^<]*<\/p>/, "");
        expect(rest(long)).toBe(plain);
    });

    // Long texts can push the signatures to a page of their own. That page then names its document.
    test("only a document with a longText block names itself at its signatures, escaped, inside the part that does not break", () => {
        const block = { title: "IV", lines: [{ label: "Tindakan", text: null }] };
        const document = { ...base, title: "Berita <Acara>", documentNumber: "BA-<1>" };
        const long = renderDocumentPrintHtml({ ...document, blocks: [{ ...block, longText: true }] });
        expect(long).toContain('<div class="signature-area"><p class="sig-document">Tanda tangan untuk Berita &lt;Acara&gt; BA-&lt;1&gt;</p><div class="sig-box">');
        expect(long).toMatch(/\.signature-area \{[^}]*break-inside: avoid/);
        expect(long).toMatch(/\.sig-document \{ grid-column: 1 \/ -1;/);
        for (const html of [renderDocumentPrintHtml(document), renderDocumentPrintHtml({ ...document, blocks: [block] })]) {
            expect(html).not.toMatch(/sig-document|Tanda tangan untuk/);
        }
    });

    // CODE review branch r2 F3 (I17): an opt-in field or column keeps every whitespace run of its value; the others collapse as before.
    test("keepSpaces prints its metadata value and its cells with white-space: pre-wrap, escaped; other values stay plain", () => {
        const html = renderDocumentPrintHtml({
            ...base,
            fields: [{ label: "Batch", value: "B\t 1 <b>", keepSpaces: true }, { label: "Supplier", value: "PT  Pemasok" }],
            columns: [{ key: "batch", label: "Batch", keepSpaces: true }, { key: "qty", label: "Jumlah", align: "right" as const, keepSpaces: true }, { key: "rm", label: "Material" }],
            rows: [{ batch: "B\n 1", qty: 80, rm: "Alkohol  A" }],
        });
        expect(html).toMatch(/\.keep-spaces \{ white-space: pre-wrap; \}/);
        expect(html).toContain('<span class="meta-value keep-spaces">B\t 1 &lt;b&gt;</span>');
        expect(html).toContain('<span class="meta-value">PT  Pemasok</span>');
        expect(html).toContain("<th>Batch</th>");
        expect(html).toContain('<td class="keep-spaces">B\n 1</td>');
        expect(html).toContain('<td class="num keep-spaces">80</td>');
        expect(html).toContain("<td>Alkohol  A</td>");
        expect(renderDocumentPrintHtml(base)).not.toContain('class="keep-spaces"');
    });

    test("a document without photos prints two empty paste boxes; an unsafe photo address prints none", () => {
        const empty = renderDocumentPrintHtml({ ...base, photos: { title: "Dokumentasi", items: [] } });
        expect(empty.match(/class="photo-paste"/g)).toHaveLength(2);
        expect(empty).toContain("Foto 1. ……………………");
        const unsafe = renderDocumentPrintHtml({ ...base, photos: { title: "Dokumentasi", items: [{ src: "javascript:alert(1)", caption: "Foto 1" }] } });
        expect(unsafe).not.toContain("javascript:");
        expect(unsafe.match(/class="photo-paste"/g)).toHaveLength(1);
    });
});
