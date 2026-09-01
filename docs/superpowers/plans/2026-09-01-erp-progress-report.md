# ERP Progress Report Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Produce an editable DOCX and a share-ready PDF management report covering the ERP project from inception through the active working tree on 1 September 2026, including a module-by-status progress mind map.

**Architecture:** Use one self-contained, print-styled HTML document as the canonical report source. Generate the final editable DOCX as native OpenXML with a one-off Python stdlib rebuild/post-processing step so Word tables, styles, bookmark navigation, headers/footers, page fields, and content remain faithful to the canonical HTML/PDF; generate PDF with the already-installed headless Google Chrome. DOCX pagination and field results are renderer-dependent and are not required to equal the PDF. No project/runtime dependency is added. Keep evidence and business-milestone scoring in a separate Markdown matrix so every management claim and percentage is traceable.

**Tech Stack:** Bahasa Indonesia, Markdown, semantic HTML/CSS, macOS `textutil`, Google Chrome headless CLI, Git/Bash verification.

---

## Global Constraints

- Project name in every visible output is **ERP**, with no brand name.
- Report date and cutoff are **1 September 2026**.
- Authors are **Mikael — Fullstack Developer** and **Ragel — QA & Security**.
- Audience is management/owner; emphasize business capability, readiness, risks, and next steps.
- Scope includes committed history plus all active uncommitted changes on `feature/po-fragrance-split`; uncommitted work is labeled **Dalam Pengerjaan/Belum Final**.
- Percentages use business-milestone readiness, not commit or file counts.
- QA Testing formal and Security Review formal appear only as future progress. Existing repository tests may be described only as internal development validation.
- Planned modules: Produksi/Manufaktur, QC Manufaktur, QC Incoming, and Rekomendasi Inventory Control.
- Visual palette is white with restrained gold/ochre accents; status colors remain secondary.
- No cost, work-hour, or effort-duration reporting.
- No new dependency and no changes under application source directories.
- Because the branch has extensive unrelated changes, stage/commit only report-specific files if the user explicitly requests a commit.

## File Structure

- Create: `docs/reports/erp-progress-2026-09-01/evidence.md` — traceable evidence, milestone score, and claim-status matrix.
- Create: `docs/reports/erp-progress-2026-09-01/report.html` — canonical report content and print styling.
- Generate: `docs/reports/erp-progress-2026-09-01/Laporan-Progres-ERP-2026-09-01.docx` — editable deliverable.
- Generate: `docs/reports/erp-progress-2026-09-01/Laporan-Progres-ERP-2026-09-01.pdf` — share-ready deliverable.

### Task 1: Build the Evidence and Milestone Matrix

**Files:**
- Create: `docs/reports/erp-progress-2026-09-01/evidence.md`

- [ ] **Step 1: Create the report directory after verifying its parent**

Run:

```bash
ls "docs" && mkdir -p "docs/reports/erp-progress-2026-09-01"
```

Expected: `docs` exists and the report directory is created without error.

- [ ] **Step 2: Capture repository evidence without modifying the working tree**

Run:

```bash
git log --reverse --date=short --format='%ad|%h|%s' > "/var/folders/b2/jb6kg_2x4hx5cdj5vnv_768w0000gn/T/opencode/erp-report-git-history.txt" && git status --short > "/var/folders/b2/jb6kg_2x4hx5cdj5vnv_768w0000gn/T/opencode/erp-report-working-tree.txt"
```

Expected: both temporary evidence files exist; Git history begins in June 2026 and the working-tree capture contains the active Purchase-category changes.

- [ ] **Step 3: Write the evidence matrix**

Write `evidence.md` with these exact columns:

```markdown
# Evidence Matrix — Laporan Progres ERP per 1 September 2026

| Area | Milestone bisnis yang terbukti | Bukti utama | Status laporan | Skor kesiapan | Dasar skor |
|---|---|---|---|---:|---|
| Fondasi & Administrasi | Autentikasi, pengguna, RBAC, dan log aktivitas tersedia | Git history + route/UI aktif | Selesai secara implementasi; validasi formal mendatang | 90% | Alur inti tersedia; QA formal, security review formal, dan UAT belum dilakukan |
| Master Data | FG, RM, UOM, gudang, outlet, supplier, dan kurs tersedia | Git history + navigasi aktif | Selesai secara implementasi | 90% | Master inti dan integrasi data tersedia; validasi operasional akhir belum dilakukan |
| Inventory | Monitoring stok, summary bulanan, import, dan issuance FG/RM tersedia | Git history + navigasi aktif | Selesai secara implementasi | 88% | Alur stok inti tersedia; rekomendasi inventory control belum dibangun |
| Forecast | Forecast FG/RM, safety stock, settings, BOM, dan work-order planning tersedia | Git history + navigasi aktif | Selesai secara implementasi | 88% | Fungsi inti terintegrasi; validasi hasil dengan data operasional dan UAT belum dilakukan |
| Purchasing | PO lifecycle, receipt/reversal, supplier comparison, dan integrasi forecast/stok tersedia | Git history | Dalam Pengerjaan | 82% | Alur inti tersedia; split Draft Fragrance/Import/Local dan RBAC kategori masih aktif/belum final |
| Produksi/Manufaktur | Roadmap disetujui pengguna | Keputusan pengguna | Terencana | 10% | Ruang lingkup bisnis awal ada; implementasi utama belum dimulai |
| QC Manufaktur | Roadmap disetujui pengguna | Keputusan pengguna | Terencana | 10% | Ruang lingkup awal; implementasi belum dimulai |
| QC Incoming | Roadmap disetujui pengguna | Keputusan pengguna | Terencana | 10% | Ruang lingkup awal; implementasi belum dimulai |
| Rekomendasi Inventory Control | Roadmap disetujui pengguna | Keputusan pengguna | Terencana | 10% | Tujuan awal ada; aturan rekomendasi belum dibangun |
```

Append a short chronology grouped into Foundation (June–mid July), Inventory (mid–late July), Forecast (late July–mid August), Purchasing (mid–end August), and Active Category Split (31 August–1 September). Every claim must cite a commit range, documentation path, active route, or explicit user roadmap decision.

- [ ] **Step 4: Verify conservative scoring and status wording**

Run:

```bash
bun -e 'const s=await Bun.file("docs/reports/erp-progress-2026-09-01/evidence.md").text(); console.assert(!/\|\s*100%\s*\|/.test(s),"No module may claim 100% before formal validation"); console.assert(s.includes("Dalam Pengerjaan")); console.assert(s.includes("QA formal, security review formal, dan UAT belum dilakukan")); console.log("evidence-ok")'
```

Expected: `evidence-ok`.

### Task 2: Write the Canonical Management Report

**Files:**
- Create: `docs/reports/erp-progress-2026-09-01/report.html`
- Read: `docs/reports/erp-progress-2026-09-01/evidence.md`

- [ ] **Step 1: Create a complete self-contained HTML document**

The file must contain these section IDs in this order:

```html
<section id="cover">...</section>
<section id="executive-summary">...</section>
<section id="erp-purpose">...</section>
<section id="overall-progress">...</section>
<section id="progress-mind-map">...</section>
<section id="milestone-timeline">...</section>
<section id="module-progress">...</section>
<section id="active-work">...</section>
<section id="risks">...</section>
<section id="next-progress">...</section>
<section id="conclusion">...</section>
<section id="scoring-appendix">...</section>
```

Use the approved title:

```html
<h1>LAPORAN PROGRES PENGEMBANGAN ERP</h1>
<p>Perjalanan Proyek dan Status Pengembangan</p>
<p>Per 1 September 2026</p>
<p>Mikael — Fullstack Developer<br>Ragel — QA &amp; Security</p>
```

Use a management summary table whose module percentages and rationale exactly match `evidence.md`. Do not describe formal QA or formal security review as completed.

- [ ] **Step 2: Implement the approved gold print design**

Include these minimum design tokens and print controls:

```css
:root {
  --gold: #b8860b;
  --gold-soft: #f3ead2;
  --ink: #222222;
  --muted: #666666;
  --paper: #ffffff;
  --success: #2f6f4e;
  --risk: #a23b3b;
}
@page { size: A4; margin: 16mm 15mm 17mm; }
* { box-sizing: border-box; }
body { margin: 0; color: var(--ink); background: var(--paper); font-family: Arial, Helvetica, sans-serif; }
h1, h2 { break-after: avoid; }
table, .module-card, .mind-node { break-inside: avoid; }
.page-break { break-before: page; }
.gold-rule { border-left: 3px solid var(--gold); }
```

The cover uses a thin vertical gold rule inspired by the provided image. Use no external images, fonts, scripts, or network resources.

- [ ] **Step 3: Add the two-page mind map**

Implement the mind map with nested semantic lists and CSS-connected cards, not canvas or JavaScript:

```html
<div class="mind-map" aria-label="Peta progres modul ERP">
  <div class="mind-root">ERP</div>
  <div class="mind-grid">
    <!-- Fondasi, Master Data, Inventory, Forecast, Purchasing -->
  </div>
</div>
<div class="page-break"></div>
<div class="mind-map roadmap" aria-label="Peta roadmap ERP">
  <!-- Produksi/Manufaktur, QC Manufaktur, QC Incoming,
       Rekomendasi Inventory Control, QA Testing formal,
       Security Review formal, UAT, kesiapan operasional -->
</div>
```

Every running module shows Selesai/Dalam Pengerjaan/Penyempurnaan as approved. Every future module shows Terencana or Mendatang.

- [ ] **Step 4: Add concise management narratives**

For each module card, include exactly four fields: **Capaian Bisnis**, **Status**, **Progres**, and **Langkah Berikutnya**. The active-work section must explicitly state that the category split is in the current working tree and is not final. The risk section must frame missing formal validation as upcoming work, not as an already discovered security defect.

- [ ] **Step 5: Run the report-content assertions**

Run:

```bash
bun -e 'const p="docs/reports/erp-progress-2026-09-01/report.html"; const s=await Bun.file(p).text(); const ids=["cover","executive-summary","erp-purpose","overall-progress","progress-mind-map","milestone-timeline","module-progress","active-work","risks","next-progress","conclusion","scoring-appendix"]; for(const id of ids) console.assert(s.includes(`id="${id}"`),`missing ${id}`); console.assert(!/Flamboyan|Mandalika/i.test(s),"brand name found"); console.assert(s.includes("QA Testing formal")); console.assert(s.includes("Security Review formal")); console.assert(s.includes("Dalam Pengerjaan/Belum Final")); console.assert(s.includes("#b8860b")); console.log("report-content-ok")'
```

Expected: `report-content-ok`.

### Task 3: Generate and Verify DOCX

**Files:**
- Read: `docs/reports/erp-progress-2026-09-01/report.html`
- Generate: `docs/reports/erp-progress-2026-09-01/Laporan-Progres-ERP-2026-09-01.docx`

- [ ] **Step 1: Convert canonical HTML to DOCX using the native macOS tool**

> **Final implementation note (release-quality):** direct `textutil` conversion was retained only as an initial compatibility experiment. The shipped DOCX is rebuilt/post-processed as native OpenXML by a one-off Python stdlib script outside the repository, using `report.html`/`evidence.md` as canonical content. It uses a static list of native bookmark hyperlinks without fixed page references; footer PAGE/NUMPAGES fields recalculate according to the active renderer. Any cached section/footer field values are non-authoritative compatibility fallbacks. This avoids dependencies while preserving editable native styles, tables, maps, bookmarks, metadata, and fields without claiming DOCX/PDF pagination equality or cross-renderer page preservation.

Run:

```bash
textutil -convert docx -format html -noload -title "Laporan Progres Pengembangan ERP" -author "Mikael; Ragel" -output "docs/reports/erp-progress-2026-09-01/Laporan-Progres-ERP-2026-09-01.docx" "docs/reports/erp-progress-2026-09-01/report.html"
```

Expected: command exits `0` and creates the DOCX without adding a project dependency.

- [ ] **Step 2: Verify the DOCX container and text content**

Run:

```bash
file "docs/reports/erp-progress-2026-09-01/Laporan-Progres-ERP-2026-09-01.docx" && textutil -convert txt -stdout "docs/reports/erp-progress-2026-09-01/Laporan-Progres-ERP-2026-09-01.docx" > "/var/folders/b2/jb6kg_2x4hx5cdj5vnv_768w0000gn/T/opencode/erp-report-docx.txt" && bun -e 'const s=await Bun.file("/var/folders/b2/jb6kg_2x4hx5cdj5vnv_768w0000gn/T/opencode/erp-report-docx.txt").text(); console.assert(s.includes("LAPORAN PROGRES PENGEMBANGAN ERP")); console.assert(s.includes("MIND MAPPING PROGRESS")); console.assert(s.includes("Produksi/Manufaktur")); console.assert(!/Flamboyan|Mandalika/i.test(s)); console.log("docx-ok")'
```

Expected: `file` identifies a Microsoft Word/OpenXML document and Bun prints `docx-ok`.

### Task 4: Generate and Verify PDF

**Files:**
- Read: `docs/reports/erp-progress-2026-09-01/report.html`
- Generate: `docs/reports/erp-progress-2026-09-01/Laporan-Progres-ERP-2026-09-01.pdf`

- [ ] **Step 1: Render PDF with installed headless Chrome**

Run:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --disable-gpu --no-pdf-header-footer --print-to-pdf="$(pwd)/docs/reports/erp-progress-2026-09-01/Laporan-Progres-ERP-2026-09-01.pdf" "file://$(pwd)/docs/reports/erp-progress-2026-09-01/report.html"
```

Expected: command exits `0` and reports that PDF bytes were written.

- [ ] **Step 2: Verify the PDF signature and minimum size**

Run:

```bash
file "docs/reports/erp-progress-2026-09-01/Laporan-Progres-ERP-2026-09-01.pdf" && bun -e 'const f=Bun.file("docs/reports/erp-progress-2026-09-01/Laporan-Progres-ERP-2026-09-01.pdf"); console.assert(f.size>50000,`PDF suspiciously small: ${f.size}`); const b=new Uint8Array(await f.slice(0,5).arrayBuffer()); console.assert(new TextDecoder().decode(b)==="%PDF-","invalid PDF signature"); console.log("pdf-ok",f.size)'
```

Expected: `file` reports a PDF document and Bun prints `pdf-ok` with a size greater than 50 KB.

- [ ] **Step 3: Open both deliverables for visual acceptance**

Run:

```bash
open "docs/reports/erp-progress-2026-09-01/Laporan-Progres-ERP-2026-09-01.docx" && open "docs/reports/erp-progress-2026-09-01/Laporan-Progres-ERP-2026-09-01.pdf"
```

Expected: both documents open. Confirm cover gold rule, readable two-page mind map, consistent tables, no clipped content, and matching wording. If the local default DOCX viewer is unavailable, use Quick Look in Finder; automated text extraction from Task 3 remains the content gate.

### Task 5: Final Consistency Gate

**Files:**
- Verify all files under `docs/reports/erp-progress-2026-09-01/`

- [ ] **Step 1: Compare required management claims across source and deliverables**

Run:

```bash
bun -e 'const html=await Bun.file("docs/reports/erp-progress-2026-09-01/report.html").text(); const evidence=await Bun.file("docs/reports/erp-progress-2026-09-01/evidence.md").text(); for(const term of ["Fondasi & Administrasi","Master Data","Inventory","Forecast","Purchasing","Produksi/Manufaktur","QC Manufaktur","QC Incoming","Rekomendasi Inventory Control"]) { console.assert(html.includes(term),`HTML missing ${term}`); console.assert(evidence.includes(term),`evidence missing ${term}`); } console.log("consistency-ok")'
```

Expected: `consistency-ok`.

- [ ] **Step 2: Inspect only report-related Git changes**

Run:

```bash
git status --short -- "docs/superpowers/specs/2026-09-01-erp-progress-report-design.md" "docs/superpowers/plans/2026-09-01-erp-progress-report.md" "docs/reports/erp-progress-2026-09-01"
```

Expected: only the approved report spec, this plan, and report artifacts are listed. Do not stage or commit unless explicitly requested.

## Self-Review Notes

- **Spec coverage:** Both requested formats, full-project period, management audience, gold palette, module/status mind map, active working-tree status, business scoring, future roadmap, and future-only formal QA/security are each implemented and verified by a specific task.
- **Placeholder scan:** No unresolved marker or deferred implementation instruction remains. Future roadmap entries are intentional report content, not implementation placeholders.
- **Interface consistency:** `evidence.md` is the scoring source, `report.html` is the canonical content source, and both DOCX/PDF are generated from the same HTML to minimize drift.
- **Lazy alternative:** HTML + native conversion avoids adding a document-generation dependency; add a dedicated DOCX library only if pixel-identical Word layout becomes a recurring requirement.
