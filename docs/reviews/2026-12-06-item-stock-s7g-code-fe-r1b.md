# Review CODE fe r1 (slice b) — item stock S7g

Reviewed SHA: `d034fd0f0` · Reviewer: codex:gpt-6-luna effort medium, cli row `codex exec -s read-only` · Author: claude:claude-opus-5-5 (docs) or claude:sonnet workers (code)

Verdict: REVISE
Summary: [Certain] Ada pelanggaran aturan FA05 pada impor relatif yang melintasi folder fitur. Permission, kontrak bersama, dan alur pembatalan yang ditinjau sesuai bukti yang tersedia.
Findings:
- id: F1
  severity: medium
  rule: FA05
  path: apps/web/src/features/warehouse/item-stock/outlet-sales/components/outlet-sales-tab.tsx:14
  evidence: `../../outlet/components/outlet-filter-select` melintasi folder fitur dengan impor relatif. Perubahan juga menambahkan pola ini di `card/components/card-columns.tsx:6` (`../../outlet-sales/outlet-sales-view`) dan `outlet-sales-cancel-dialog.tsx` (`../../stock/components/stock-adjust-form`).
  fix: Ganti impor lintas folder fitur dengan alias `@/features/...` sesuai FA05.
Coverage: Seluruh diff; konteks komponen, route, hook, query, schema kontrak, README BR/AC/A, `ui.md` dan `api.md` S7g, plan, aturan front-end, aturan desain, testing policy, checklist review, dan security evidence.
Limitations: Tidak menjalankan tes sesuai instruksi. Route backend tidak tersedia di branch ini, jadi kecocokan `requirePerm` backend belum diverifikasi.

Dispositions: B-F1 accepted, fixed `ae481c734`.
