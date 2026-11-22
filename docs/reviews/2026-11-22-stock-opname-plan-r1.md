# Stock opname — PLAN review r1

- Reviewed commit: `5b82651d835994f35352e569bf9c088d4acb8c21`
- Reviewer: Codex CLI 0.169.0, model `gpt-6-luna`, effort `high`, `codex exec -s read-only`
- Author: Claude Code (`claude-opus-5-5`)
- Target: `docs/plans/2026-11-22-stock-opname-gudang.md` and `docs/modules/warehouse/stock-opname/` (copies in `/tmp/stock-opname/plan-r1/`)

## Reply

Verdict: REVISE  
Summary: [Certain] Plan belum siap disetujui. Saya menemukan empat celah medium pada idempotensi, urutan perubahan kontrak, verifikasi contract lock, dan batas unggahan CSV.

Findings:
- id: F1
  severity: medium
  rule: S11, FS10
  path: /tmp/stock-opname/plan-r1/api.md:37
  evidence: Endpoint `post` dan `approve` tidak mencantumkan `idempotency_key`; README:266 menetapkan replay keduanya menghasilkan 409, sedangkan S11 mewajibkan replay mengembalikan hasil pertama. T15 hanya memverifikasi satu key per dialog, tanpa key baru saat payload berubah atau reset setelah sukses.
  fix: Tambahkan key dan penyimpanan scope, request hash, serta constraint unik untuk posting dan approval. Ubah perilaku serta tes replay. Verifikasi siklus key create sesuai FS10.

- id: F2
  severity: medium
  rule: flow §6.2
  path: /tmp/stock-opname/plan-r1/plan.md:57
  evidence: T12 menghapus kontrak import bersama setelah T6. T15–T18 dapat berjalan setelah T6, sementara T19—penghapusan consumer FE—baru bergantung pada T16. N3:86–89 menyatakan FE tidak perlu jeda. Flow §6.2:334–336 mewajibkan FE jeda setelah perubahan kontrak sampai rebase dan typecheck lulus.
  fix: Tambahkan dependensi dari perubahan kontrak T12 ke jeda/rebase FE dan verifikasi typecheck terhadap kontrak yang sudah dihapus sebelum FE melanjutkan.

- id: F3
  severity: medium
  rule: flow §6.2
  path: /tmp/stock-opname/plan-r1/plan.md:49
  evidence: Verifikasi T4 menjalankan migration, Prisma generate, shared gate, dan parity, tetapi tidak menjalankan `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`, yang diwajibkan flow §6.2:329.
  fix: Tambahkan perintah typecheck API dan web ke Verifikasi contract lock.

- id: F4
  severity: medium
  rule: S06
  path: /tmp/stock-opname/plan-r1/plan.md:56
  evidence: `api.md:91,113` menetapkan batas CSV 1 MB dan respons 413. Verifikasi T9/T11 tidak menyebut pengujian file di atas batas atau pembatasan `bodyLimit`; Rules T11 juga tidak mencantumkan S06.
  fix: Cantumkan S06 pada T11 dan verifikasi route menolak file lebih dari 1 MB sebelum parsing, dengan respons 413.

Coverage: Plan dan dokumen modul commit-pinned: README, ui, api, data, flow; pemetaan BR1–BR27, AC1–AC39, AB1–AB9; kepemilikan dan dependensi T1–T27; contract lock dan §6.3; permission scopes, warehouse access, permission selection; stock ledger; worker dan queue; skrip API/web dan glob Vitest; rule catalogs backend/frontend; pencarian referensi import FG/RM. OWASP: idempotency found (F1); race conditions dan N+1 not found berdasarkan lock, constraint, tes race, batch snapshot, dan exact-call test yang direncanakan; A01/API1/API5/API7 not found, tenant n/a; A02/API8 not found; A03 dan A04 n/a; A05 not found berdasarkan aturan CSV dan SQL; A06 not found; A07 n/a; A08/A09/A10 not found berdasarkan activity log dan alur error yang direncanakan; API3 not found; API4 found (F4); API6 not found; API9 not found; API10 n/a.
Limitations: Saya tidak menjalankan test atau gate sesuai instruksi. Implementasi belum ditinjau karena tahap ini hanya menilai plan dan dokumen desain.
## Dispositions

- F1 (medium): accepted. S11 (`backend-dev-flow/references/rules.md:148`) requires a stored key for a
  stock post. Fix: post and approve carry `idempotency_key` (`api.md` → Idempotency, `data.md`
  `post_idempotency_key`, `flow.md`, README SOP, `ui.md` confirm dialogs); plan T4, T10, T11, T15
  test the replay, the conflict, and the FS10 key lifecycle. AB2 still holds ("same result or 409").
  Lesson L226.
- F2 (medium): accepted. Flow §6.2 pauses `fe` after a contract change. Fix: T12 and T19 remove only
  their own consumers; the new T22 (`be`) removes the shared import schemas on the feature branch
  after both tracks merge (N3). Tasks T22–T27 renumbered to T23–T28. Lesson L227.
- F3 (medium): accepted. Fix: T4 runs `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`.
  The plan template had the same gap and now names it. Lesson L228.
- F4 (medium): accepted. Fix: `api.md` → Count CSV names `bodyLimit` and 413 before parsing; T9 and T11
  cite S06; T11 tests the 413. No lesson: one missing rule citation, fixed at once.

Candidate lessons: L226, L227, L228.
