# RM candidate category total — CODE review round 1

- Reviewed commit: `acd72794816c6c56614f61857d297ddf7c90768b`
- Base commit: `3b77427691eaba734f2b2bb15c5646c961aba328`
- PR: https://github.com/mandalikaitdeveloper/erp-flamboyan/pull/85
- Author: Claude Code
- Reviewer: Codex CLI, `gpt-6.1-sol`, new ephemeral session with `--sandbox read-only`
- Reviewer session: `01a12ae3-c92a-7d63-a474-a6e14231d633`
- Review date: 2026-10-11

## Full reviewer response

Verdict: REVISE

Ringkasan: Review CODE ronde 1 untuk commit `acd72794816c6c56614f61857d297ddf7c90768b`, base `3b77427691eaba734f2b2bb15c5646c961aba328`. Rumus, sumber harga preferred supplier, pemisahan currency, dan penanganan kurs sesuai requirement; identitas currency pada UI ambigu dan bukti browser belum lengkap.

Findings:

- id: F1
  severity: medium
  path: apps/web/src/features/purchase/po/candidates/components/candidates-list.tsx:139
  evidence: Total hanya menampilkan `formatCurrencyAmount(bucket.amount, bucket.currency)`. Formatter existing (`apps/web/src/lib/utils/currency.ts:6–8`) memakai `¥` untuk CNY maupun JPY. Kandidat CNY bernilai 100 dan JPY bernilai 200 menghasilkan `¥100,00` dan `¥200,00`, tanpa penanda currency. Estimasi per baris pada baris 110 mengalami ambiguitas sama. Pengguna tidak bisa membedakan yuan dan yen pada ringkasan pembayaran baru.
  fix: Tampilkan kode currency bersama nominal pada estimasi per baris dan total, misalnya `CNY ¥100,00` serta `JPY ¥200,00`. Tambahkan regresi untuk kategori berisi kedua currency.

- id: F2
  severity: medium
  path: docs/superpowers/reviews/2026-10-11-rm-candidate-category-total-security-evidence.md:21
  evidence: Ledger hanya mencatat test dan checks; bukti visual/browser blok baru tidak tersedia. `docs/conventions/testing-policy.md:15,21` mensyaratkan verifikasi layar/interaksi, responsive, fokus/keyboard, kontras, dan state relevan. Test jsdom yang diinspeksi tidak membuktikan aspek tersebut.
  fix: Coordinator melengkapi bukti browser terikat commit untuk Draft Fragrance/Local/Import: estimasi dan total, campuran currency, loading/kurs gagal atau nol, empty state, responsive, serta interaksi Detail dan pembaruan setelah approval.

Coverage: Seluruh 14 file berubah diperiksa melalui `git show` pada SHA tersebut: 4 file produksi, 6 file test penuh, serta seluruh diff dan bagian dokumentasi terkait pada 4 file docs. Dependency diperiksa: exchange-rate schema/service/controller/route/query, formatter, candidates service/query/hooks, integrasi tiga Draft, guard RBAC, supplier comparison, invariant preferred supplier, serta jalur koreksi/approval. Mandatory instructions, conventions, dan skill review/type/security/RBAC dibaca.

Limitations: Tidak mengubah file, menjalankan test/gate/browser, atau mengirim komentar GitHub. Angka PASS merupakan laporan author yang diinspeksi, bukan hasil eksekusi reviewer; raw log dan status CI tidak diverifikasi. Spec/plan absen tidak memblokir scope CODE yang sudah diperjelas. `docs/DESIGN.md` tidak tersedia pada commit.

## Coordinator verification and disposition

- F1 verified against committed `candidates-list.tsx:110,139-141` and `lib/utils/currency.ts:6-8`: both CNY and JPY use the same visible symbol; neither new estimate surface adds a currency code. Accepted as a concrete presentation defect. Remediation pending author; no production changes made during review.
- F2 verified against the PR body (`Browser verification: not run (not requested).`) and committed testing policy. Accepted as missing required evidence. Verification pending author; reviewer did not run tests, gates, or browser actions.
- This review covers only the named commit. Any subsequent code change requires another round.

## Remote state inspected by coordinator

GitHub PR #85 was open and unmerged, targeting `main`, with the exact reviewed head and base above. Workflow run `38138434847` reported `failure` for SECURITY QUALITY, frontend-ui, sop-gate, backend-integration, and backend-migration. The sop-gate job log endpoint returned 404 `BlobNotFound`; failure cause is not confirmed. This is not a CI PASS or merge-readiness claim. No comments or review submissions were sent to GitHub.

At final inspection, six local source/test files had new uncommitted changes from concurrent work. Those changes are outside this review; the coordinator added only this report. The remote PR head remained `acd72794816c6c56614f61857d297ddf7c90768b`.


## Author remediation (after round 1)

- F1 — fixed. `formatCandidateAmount` (`apps/web/src/features/purchase/po/candidates/candidates.totals.ts`) appends the currency code to every non-IDR amount (`$25,00 USD`, `¥100,00 CNY`, `¥200,00 JPY`); used by the row estimate, the "Estimasi Pembayaran" buckets, and the Detail sheet's "Estimasi Harga". Regression: `candidates.totals.test.ts` "non-IDR amounts carry the currency code so CNY and JPY are distinguishable"; list/panel tests updated to the new text. Verified: web candidates 72/72, purchase 340/340, `bun run check` 0 error.
- F2 — open. Browser verification is gated behind an explicit user `yes` (`frontend-testing` ask-before-browser); requested from the user, not yet run. The PR stays "Browser verification: not run" until that evidence is attached.
- Remote CI: run `38138434847` jobs have 0 steps and the check-run annotation reads "The job was not started because recent account payments have failed or your spending limit needs to be increased" — GitHub billing, not a code failure. Local lefthook pre-commit/pre-push gates and `bun run check:security` are the available evidence.
- Code added after the reviewed commit (Detail sheet "Estimasi Harga", per-row `≈ Rp`) is not covered by this round and needs round 2.
