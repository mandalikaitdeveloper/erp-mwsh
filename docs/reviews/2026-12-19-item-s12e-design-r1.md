# Review DESIGN r1 — item S12e parity fixes

Reviewed commit: `fe0afb66c` · Reviewer: Codex CLI `codex exec -s read-only`, model `gpt-6-luna`, effort `medium` (roster, user 2026-12-19) · Author: Claude Code (claude-opus-5-5) · Slices: d1 (release rules and data), d2 (forecast and issuance deltas), d3 (purchase, QC, other deltas, audit report), run in parallel

## Slice d1

Verdict: REVISE  
Summary: **[Certain]** Ada temuan medium pada cakupan dan keterujian AC. Perubahan aturan utama sudah diperiksa terhadap dokumen dan sumber yang tersedia untuk slice d1.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/item/release/README.md:241
  evidence: AC41 menyebut Sales History bernilai 30 dari `100 × 0.3`, tetapi BR24 juga mensyaratkan recipe safety average memakai BOM usage. AC41 hanya menguji satu nilai history, lalu menyatakan need, safety, dan recommendation tidak berubah tanpa menetapkan masukan atau nilai pembanding untuk menghitungnya. Klaim hand-off bahwa setiap angka AC36–AC46 telah dihitung jadi tidak terpenuhi untuk AC41.
  fix: Pisahkan verifikasi nilai history dari verifikasi tidak berubahnya need, safety, dan recommendation. Tentukan fixture serta nilai sebelum/sesudah untuk safety average, termasuk konfigurasi Others yang disebut pada hand-off.

- id: F2
  severity: medium
  rule: -
  path: docs/modules/item/release/README.md:241
  evidence: AC41 menganggap `100 × 0.3 = 30` sebagai nilai history, tetapi tidak menetapkan konversi unit, periode, atau cara menggabungkan beberapa item FG dan recipe line. BR24 mendefinisikan sumber sebagai “FG item issuance × item recipe line”, sementara kode yang perlu diperiksa untuk perilaku itu tidak termasuk sumber slice yang diberikan.
  fix: Nyatakan unit dan aturan agregasi yang diuji, lalu tautkan atau sertakan fixture yang membuat hasil 30 dapat diverifikasi.

Coverage: Diff desain dibaca terlebih dahulu. Diperiksa README bagian audit, BR22–BR29, AC36–AC46, AB7, SOP, Q43–Q54 dan hand-off; data.md bagian 1, 2, 8; rehearsal.md carried keys. Sumber yang diperiksa: script stage item/supplier-recipe, gate intended relations/logic/report, mapper PO, schema PO kedua build, dan layanan QC incoming.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memverifikasi seluruh klaim lintas modul pada diff, dan sumber utama untuk perilaku Open PO serta RM Forecast FG mode tidak termasuk file yang dapat diperiksa pada slice d1.

## Slice d2

Verdict: REVISE  
Summary: [Certain] Slice d2 has open design inconsistencies in its stated status and acceptance criteria. The forecast and issuance source behavior needs further checking before I can confirm the remaining claims.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/forecast/rm-items/api.md:27
  evidence: The BR23 and BR24 bullets say “planned,” but the `/open-po` endpoint row below says “implemented (S3b-1); open-po lines planned.” BR23 also covers `open_po_monthly` and `work_order_po_gaps`, so the table status does not clearly describe the whole planned change.
  fix: Label each affected endpoint and field consistently as planned under S12e, and distinguish existing `open_po_quantity` behavior from planned additions.

- id: F2
  severity: medium
  rule: -
  path: docs/modules/item/issuance/api.md:7
  evidence: The GET row says the RM list behavior is “planned” while its status cell says “implemented” by the earlier issuance plan. The row does not identify the planned S12e change in the status cell.
  fix: Keep the earlier implementation status, but explicitly mark the S12e RM-list behavior as planned.

- id: F3
  severity: medium
  rule: -
  path: docs/modules/item/issuance-mode/api.md:12
  evidence: The row says “also without rows” but cites BR1. Release BR26 defines this new behavior and points to item/issuance BR10; the slice does not establish that BR1 itself requires zero-cell rows.
  fix: Cite the release BR26 for the zero-row behavior and retain BR1 only for its existing eligibility rule.

Coverage: Read the design diff; AGENTS.md; forecast RM API contract bullets and recommendation row; issuance and issuance-mode API rows; release README BR23, BR24, BR26 and AC39–AC41, AC43. Checked the cited local rule references in the design text.

Limitations: I did not complete the required source-file checks, product-context vocabulary review, forecast RM README checks, or `backend-dev-flow` rule catalog review. No tests or gates were run.

## Slice d3

Verdict: REVISE  
Summary: [Certain] Saya belum dapat menyelesaikan pemeriksaan slice d3. Sesuai batasan pengguna, saya tidak menyimpulkan persetujuan tanpa memeriksa seluruh dokumen, bukti, dan sumber yang ditetapkan.

Findings:
- id: F1
  severity: high
  rule: -
  path: -
  evidence: Pemeriksaan baru mencakup sebagian diff, laporan audit, satu ringkasan bukti, dan sebagian README PO/QC. File lain yang diwajibkan serta sumber kode belum diperiksa.
  fix: Lanjutkan review slice d3 sesuai daftar cakupan dan format baca yang diminta.

Coverage: Diff mulai dibaca; `parity-audit-mandalika.md` §§1–9; `audit/master/summary.md`; bagian awal `purchase/po-qc-items/README.md`.
Limitations: Belum memeriksa AGENTS.md dan product-context.md, aturan backend, dokumen slice lainnya, ringkasan bukti lain, atau sumber kode. Tidak menjalankan git, tes, maupun gate.

## Dispositions

- d1 F1 (medium) — Accepted. AC41 now fixes the fixture (channels, window, unit) and states both display values (history 30, average 7.5). New AC47 proves that the planned values stay equal before and after, an Others item included. Fixed in the next commit.
- d1 F2 (medium) — Accepted, with F1: AC41 names the unit (the `FO-GOR` item unit, no conversion), the period, and the sum over channels.
- d2 F1 (medium) — Accepted. The `/open-po` row status reads "implemented (S3b-1); S12e `/open-po` lines planned"; the bullet marks `open_po_quantity` implemented and the S12e parts planned.
- d2 F2 (medium) — Accepted. The issuance row status cell adds "S12e RM list planned".
- d2 F3 (medium) — Accepted. The issuance-mode row cites BR1 for eligibility and release BR26 for the zero-row rows.
- d3 F1 (high) — Not a finding about the design: the reviewer stopped before it read the slice. Treated as unread (prompt-review rule 8). The slice runs again in round 2, split in two smaller slices.
- d2 limitation — the reviewer did not finish the source checks; round 2 splits d2 and names fewer files per slice.

Candidate lessons: a medium-effort Codex reviewer with 8–10 files per slice stops early (d2, d3); keep DESIGN slices to 3–5 files (lesson check at close-out).
