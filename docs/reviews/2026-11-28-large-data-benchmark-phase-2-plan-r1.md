# Review: large-data benchmark phase 2, DESIGN+PLAN, round 1

- Reviewed commit: `e7dcb65ca`
- Reviewer: Codex CLI via Orca worker (`codex`), model `gpt-6-luna`, effort `high`
- Dispatch: `ctx_5ea439e4961b` (run `run_ce083a57cb53`), detached review worktree `review-ldb-phase-2`
- Targets: `docs/architecture/0020-large-data-benchmark-phase-2.md`, `docs/plans/2026-11-28-large-data-benchmark-phase-2.md`

## Reply

Verdict: REVISE
Summary: [Certain] Saya menemukan satu temuan medium: import benchmark menetapkan 50.000 entries tetapi belum memastikan payload mematuhi batas file 10 MiB atau seluruh sel channel berisi nilai.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/architecture/0020-large-data-benchmark-phase-2.md:47-50
  evidence: ADR menyatakan 2.000 SKU × 25 channel = 50.000 entries, tetapi service membatasi file ke 10 MiB (apps/api/src/modules/application/inventory/issuance/fg/import/import.service.ts:24-25). T9 hanya menguji file kecil dan jumlah target bulan, bukan ukuran payload benchmark (plan:53, N3). Channel yang kosong dilewati saat menghitung entries, sehingga jumlah kolom saja tidak membuktikan 50.000 entries.
  fix: Verifikasi ukuran payload terhadap batas 10 MiB dan pastikan semua 25 channel berisi nilai tiap SKU; ubah bentuk data bila payload terlalu besar.

Coverage: Membaca AGENTS.md, CLAUDE.md, kosakata product-context.md; ADR 0020, seluruh plan dan Discovery; ADR 0014, playbook fase 1; sumber harness, outlet storage/upload, import FG, FGIssuance, report endpoints dan env/server terkait klaim; rules backend-dev-flow, testing policy, feature-plan checklist secara parsial.
Limitations: Tidak menjalankan test atau gate. Tidak memeriksa setiap baris seluruh sumber berurutan; memeriksa klaim path, batas, request, rute, isolasi dan risiko yang relevan.

## Dispositions

- F1: accepted, fixed in `b44d12506`. ADR 0020 §3 now requires every cell to hold a quantity of
  at least 1 (an empty cell is not an entry, and a 0 into an empty month is a no-op in
  `bulk/bulk.upsert.ts`) and an assertion that the file stays under 10 MiB. The file is about
  0.3 MB (2,000 rows × about 160 bytes). T9 Verification and AC7 test both.

## Candidate lessons

- None: the gap came from the spec text, and the T9 test is the guard.
