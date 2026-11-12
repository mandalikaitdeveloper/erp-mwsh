# PLAN review r3 — rm-paired-fg-stock

- Reviewed SHA: 81dc4814
- Reviewer: codex:gpt-6-luna, effort high, `codex exec -s read-only` (Codex 0.167.0)
- Author: claude:claude-opus-5-5

```text
Verdict: REVISE  
Summary: [Certain] Plan sudah menutup temuan ronde 2 dan mengurutkan contract sebelum tugas frontend. Verifikasi F1 belum mencakup FG baru dari import yang harus memakai nilai default off.

Findings:
- id: F1
  severity: medium
  rule: L007
  path: docs/plans/2026-11-12-rm-paired-fg-stock.md:20
  evidence: F1 di `docs/modules/inventory/fg/README.md:96` menetapkan bahwa FG baru dari import mulai off. Verifikasi T2 hanya menyebut “FG import update keeps the value”; T6 memeriksa default UI, tetapi tidak memastikan default API atau import create.
  fix: Tambahkan verifikasi bahwa create API tanpa field dan import create menghasilkan nilai off. Pastikan migrasi juga membuat FG yang sudah ada bernilai off.

Coverage: Memeriksa disposisi ronde 2, plan, seluruh dokumen modul yang diminta, aturan feature-plan/backend/frontend, alur §§2, 6, 7, package scripts, serta jalur kode dan pemanggil `current_stock`, `loadBomProjection`, dan `loadRmPlanningSource`. HEAD cocok dengan commit `81dc4814`.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. CodeGraph tidak memiliki indeks repo; pemeriksaan pemanggil dilakukan melalui pembacaan kode dan pencarian langsung.```

## Dispositions

- F1 (medium): accepted. T2 adds: `POST /inventory/fg` without the field writes off, and FG import create writes off. T1 adds a check on the contract dev db after the migration: no existing FG has the setting on.
