# PLAN review r2 — wo-bulk-approve-selection

Reviewed commit: 7d97917d
Reviewer: Codex CLI 0.167.0, model gpt-6-luna, effort high, `codex exec -s read-only` (fresh session, r1 record attached)
Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Empat disposisi r1 sudah diterapkan. Plan masih melewatkan contract lock untuk tier Full dan belum menyatakan beberapa verifikasi sebagai perintah yang dapat dijalankan atau assertion eksplisit.

Findings:
- id: F1
  severity: medium
  rule: feature-plan Task rules §2; ai-development-flow.md §6.2
  path: docs/plans/2026-11-13-wo-bulk-approve-selection.md:15-16
  evidence: Plan menyatakan tier Full dan memiliki frontend track, tetapi semua task ber-track `fe` atau `docs`, serta menetapkan `Contract SHA: n/a`. Aturan meminta contract task lebih dahulu; jika kontrak yang ada sudah memenuhi kebutuhan, catat kontrak yang diperiksa dan alasannya.
  fix: Tambahkan task contract lock pertama yang mencatat pemeriksaan request/response bulk dan permission yang sudah ada, alasan tidak mengubah kontrak, serta SHA yang menjadi dasar frontend.

- id: F2
  severity: medium
  rule: feature-plan Task rules; FQ01
  path: docs/plans/2026-11-13-wo-bulk-approve-selection.md:28-35
  evidence: Beberapa Verification hanya menulis `test:logic ...` atau `test:ui ...`, tanpa pemanggilan script. Contohnya T3 baris 28 dan T4 baris 29. Dari root repo, nama tersebut bukan perintah yang dapat dijalankan.
  fix: Tulis pemanggilan lengkap seperti `bun run --cwd apps/web test:logic <path>` dan `bun run --cwd apps/web test:ui <path>` pada semua task terkait.

- id: F3
  severity: medium
  rule: feature-plan Checklist; AC24
  path: docs/plans/2026-11-13-wo-bulk-approve-selection.md:29
  evidence: AC24 mensyaratkan pilihan 101 WO mengirim tepat 100 dan mencatat satu WO di atas batas. T3 menguji pemisahan di model dan T4 menguji daftar maksimal 100, tetapi Verification T4 tidak menyebut assertion bahwa konfirmasi mengirim tepat 100.
  fix: Tambahkan assertion dialog bahwa konfirmasi mengirim 100 WO pertama dan menampilkan satu WO yang tidak dikirim.

- id: F4
  severity: low
  rule: feature-plan Checklist; AC24
  path: docs/plans/2026-11-13-wo-bulk-approve-selection.md:31-32
  evidence: AC24 mensyaratkan seleksi Purchase Draft tetap terpilih saat berpindah halaman. Verification T6 menyebut reset key dan hasil campuran; T7 tidak menyebut perpindahan halaman sebagai skenario uji.
  fix: Tambahkan skenario UI yang memilih baris, berpindah halaman, lalu memastikan seleksi dan toolbar tetap memuat pilihan tersebut.

- id: F5
  severity: low
  rule: feature-plan Checklist; AB8
  path: docs/plans/2026-11-13-wo-bulk-approve-selection.md:29-31
  evidence: AB8 juga mensyaratkan server menolak body buatan dengan `expected_version` usang. Verification T4 dan T6 hanya mencakup dialog serta rekonsiliasi seleksi frontend. README menyebut tes backend yang sudah ada, tetapi plan tidak mengaitkan tes itu dengan Verification.
  fix: Cantumkan tes backend yang sudah ada sebagai verifikasi AB8, atau catat bukti baseline yang menjaga pemeriksaan server tersebut.

Coverage: AGENTS.md, CLAUDE.md, product-context.md, ai-development-flow.md, feature-plan, frontend rules, testing policy, print-report dan referensi frontend; README dan ui.md target; plan penuh, diff r1, serta disposisi r1; kode Purchase candidates, PO print/detail, Forecast RM, print host, table-report, dan host HTML; konfigurasi Vitest; keberadaan semua jalur tes yang disebut, dengan jalur baru dan pindahan diperiksa.
Limitations: Tes, gate, link checker, dan browser check tidak dijalankan sesuai instruksi.
## Dispositions

- F1 accepted. New T0 (track `contract`) records the inspected bulk request and response schemas and the `candidate-approve` keys, runs the shared gate, parity, and both type checks, and records the base commit as the contract SHA (flow §6.2 step 1, N5). T1 and T3 depend on T0; a contract ownership row writes nothing.
- F2 accepted. Every Verification calls `bun run --cwd apps/web test:logic|test:ui <path>`.
- F3 accepted. T4 asserts that 101 eligible WO send exactly the first 100 and show 1 above the limit.
- F4 accepted. T7 asserts that a row selected on page 1 stays selected after a page move and counts in the toolbar.
- F5 accepted. T6 cites the existing backend test `candidates.bulk-approve.test.ts` (`STALE_RM_WORK_ORDER`) for AB8 server side.
