# DESIGN review r2 — slice A — termin-tracking S2–S4

- Reviewed SHA: a498f51a3
- Reviewer: codex (Orca structured worker), model gpt-6-luna, effort high
- Author: claude-opus-5-5
- Spec: /tmp/purchase-termin-tracking-s2s4/spec-design-A-r2.txt

## Reply

```text
Verdict: REVISE
Summary: [Certain] Saya menemukan ketidakselarasan constraint backfill dan pelestarian data lama, plus kontrak save S2 yang bertentangan dengan kode aktual. Ini berisiko menggagalkan migrasi atau membuat simpan produksi gagal tanpa cara mengirimkan hari produksi.

Findings:
- id: F1
  severity: high
  rule: D1 / L527
  path: docs/modules/purchase/termin-tracking/data.md:123,149-154
  evidence: Rancangan menambahkan CHECK  tetapi menjanjikan baris lama dengan selisih 0 atau >999 tetap menyimpan tanggal sementara  null. Khusus selisih 0, backfill null tidak membantu: CHECK koherensi hanya menguji days NULL dan lolos; tetapi selisih >999 juga lolos. Tidak fatal bagi CHECK ini, namun backfill langkah 2 mengisi hanya selisih 1–999. Ketidakcocokan nyata muncul bila produksi days terisi tapi start atau finish null: CHECK menolak insert, sedangkan skema lama mengizinkan tanggal parsial dan migrasi mengklaim data dipertahankan. Tetapkan backfill hanya untuk baris lengkap dan pastikan constraint tidak memaksa baris legacy parsial; jelaskan kebijakan data.
- id: F2
  severity: high
  rule: A04 / contract correctness
  path: docs/modules/purchase/termin-tracking/flow.md:138-143; apps/api/src/modules/application/purchase/tracking/tracking.service.ts:527-545,559-575
  evidence: Flow meminta service menulis , menghitung ETA, mempertahankan ETA legacy, dan memperlakukan  sebagai perubahan. Implementasi saat ini membangun  dengan  langsung dari body, hash juga hanya mencakup tanggal finish, dan equality check tidak memasukkan ; schema Prisma yang dibuka belum memiliki kedua kolom baru. Desain menyebut request menghapus planned_finish_date, jadi task harus secara eksplisit mengganti normalization/hash/equality serta membuat no-change save clear flag; sekadar menambahkan field di schema tidak cukup.
- id: F3
  severity: medium
  rule: D1 / migration integrity
  path: docs/modules/purchase/termin-tracking/data.md:149-157
  evidence: Langkah 4 memasang CHECK setelah backfill, tetapi uji migrasi hanya menyebut kasus “gap 0”, negatif, dan tanggal parsial; gap >999 juga dipertahankan sebagai hari null dan harus terbukti lolos constraint. Pisahkan expected hasil tiap bentuk legacy, termasuk partial date dan >999, karena perubahan urutan/constraint dapat membuat migrasi gagal atas data sah yang sudah ada.
- id: F4
  severity: low
  rule: -
  path: docs/modules/purchase/termin-tracking/README.md:235
  evidence: AC18 menyebut dua durasi 28 dan 33 menghasilkan 31 karena 30,5 dibulatkan half-up. Rata-rata tepat 30,5 memang dibulatkan ke 31; contoh ini konsisten. Namun AC16 2027-03-01 + 30 hari = 2027-03-31 dan AC21 2027-03-05 + 30 hari = 2027-04-04 juga konsisten.
  fix: Hapus entri ini sebagai finding; angka acceptance criteria sudah benar.

Coverage: AGENTS.md, CLAUDE.md, .agents/prompt-review.md, docs/product-context.md, backend/frontend rule catalogs, docs/DESIGN.md, docs/lessons/ references via module-doc text, seluruh docs/modules/purchase/termin-tracking/README.md, ui.md, api.md, data.md, flow.md, notification README; schema.prisma; tiga migration SQL bernama; payment-term.service.ts; tracking.service.ts; tracking.shared.ts; shared tracking.schema.ts; po.service.ts; purchase-order.mapper.shared.ts; shared po.schema.ts; po-detail.tsx; record-payment-dialog.tsx; po-list-table.tsx; tracking-production-dialog.tsx; tracking-items-table.tsx; tracking-form.schema.ts; slices.arch.test.ts.
```

## Dispositions

- F1 accepted as a clarification (no failing case exists: the backfill sets days only on rows with both dates and a gap
  of 1–999, and the CHECK accepts every row whose days are null). data.md now states the backfill policy per legacy shape.
- F2 accepted. flow.md → Production save with days: `runSetProduction` replaces its normalization, request hash, and
  equality check (`tracking.service.ts:527-545`, `:559-575`) so they cover `production_days` and the computed finish, and a
  no-change save with `check_required` true is an applied change. Plan T7 names these three points.
- F3 accepted. data.md → migration test: one expected result per legacy shape, the gap above 999 included.
- F4 rejected — no defect; the reviewer's own fix says "remove this entry".
