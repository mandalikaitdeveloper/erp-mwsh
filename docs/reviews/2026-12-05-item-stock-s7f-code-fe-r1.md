# Review CODE fe r1 — item stock S7f

Reviewed SHA: `94a3be86b` (fe track, base `b7684a3ac`) · Reviewer: codex:gpt-6-luna effort medium, cli row `codex exec -s read-only` (Orca rounds BLOCKED twice per slice without reading files, L343) · Author: claude:sonnet workers

Verdict: REVISE (0 high after disposition, 1 medium, 1 low)

## Slice a

Verdict: REVISE  
Summary: [Certain] Layar dan layanan baru memakai kontrak `@erp/shared`, dan guard UI serta sidebar memakai permission yang sesuai. Tes belum mencakup perilaku guard route, meski FQ04 mewajibkan tes akses untuk setiap layar yang dilindungi.

Findings:
- id: F1
  severity: low
  rule: FQ04
  path: apps/web/src/app/(application)/outlet/item-stock/index.tsx:12
  evidence: `beforeLoad` memanggil `requirePermission`, tetapi tes yang ditambahkan memeriksa filter sidebar dan hook pembaca; tidak ada tes route yang memastikan guard menolak pengguna tanpa key, mengizinkan pengguna dengan key, dan menunggu pemuatan pengguna.
  fix: Tambahkan tes guard untuk route daftar dan route Kartu Stok serta dokumen kondisi, atau uji helper guard bersama dengan ketiga route tersebut.

Coverage: Seluruh diff 3.480 baris pada `/tmp/item-stock-outlet/review-fe-a.diff`; modul `outlet` yang dirujuk; route daftar, Kartu Stok, dan dokumen kondisi; tes outlet yang ditambahkan; baris README BR76–BR87 dan AC144–AC163; bukti security review; rencana tugas T18–T20.  
Limitations: Tidak menjalankan tes sesuai instruksi. Tidak meninjau route backend karena tidak termasuk branch ini. `bun run team:whoami` gagal karena `origin/staging` tidak terjangkau; tidak menjalankan git.

## Slice b

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan pada diff slice ini. Query tab Transfer mengirim `has_outlet_end: true`, dan receipt serta konfirmasi retur meneruskan state dialog ke hook idempotensi sesuai SEC-1.  
Findings:
- None.
Coverage: Seluruh 16 file pada `/tmp/item-stock-outlet/review-fe-b.diff`; konteks file aktif untuk hunk terkait; `ui.md` bagian S7f, `api.md` bagian S7f, baris BR76–BR87 dan AC144–AC163, ledger T21/T24, katalog aturan frontend, dan `docs/DESIGN.md`.  
Limitations: Tes tidak dijalankan sesuai instruksi. Rute backend tidak diperiksa karena tidak termasuk branch ini.

## Slice c

Verdict: REVISE
Summary: The outlet receipt mutation does not follow FS12’s uncertain-outcome handling. The destination grouping, kind-prefixed values, labels, form conversion, and shared Select changes show no other finding in this slice.
Findings:
- id: F1
  severity: medium
  rule: FS12
  path: apps/web/src/features/warehouse/transfer/use.transfer.ts:229
  evidence: `useActionTransferOutletReceipt` uses `useTransferAction`; its mutation sends through `transferService.outletReceipt`, which calls `apiFetch` without `throwOnUnknownOutcome`. The hook has no uncertain state or read-only guard. If a receipt request commits but its response is lost, changing the received quantities changes the fingerprint and generates a new key, allowing a second command instead of resolving the first attempt.
  fix: Route outlet receipt through the shared command outcome layer. Keep the form read-only and preserve the same key and payload until the outcome is resolved; add tests for a lost response and an attempted payload change.
Coverage: All 18 files in `/tmp/item-stock-outlet/review-fe-c.diff`; destination and transfer UI requirements in `docs/modules/warehouse/item-stock/ui.md` and `api.md`; BR76–BR87 and AC144–AC163 in the README; relevant plan ledger entries; frontend rules, design rules, testing policy, and frontend security/auth checklists; every other `SelectForm` caller found by `rg`. No regressions found in those other callers.
Limitations: Did not run tests or inspect backend routes, as requested.

## Slice d

Verdict: REVISE  
Summary: [Certain] Jalur create lama sudah dihapus; Alert, redirect, daftar, dokumen, pembalikan, dan unduh tetap terhubung. Namun bukti gate `frontend-security-review` yang diwajibkan untuk perubahan source belum tersedia, dan ledger masih mencatat hasil security `OPEN`.  
Findings:
- id: F1
  severity: high
  rule: FS01
  path: docs/plans/2026-12-05-item-stock-s7f-outlet.md:59
  evidence: T24 mewajibkan `docs/reviews/2026-12-05-item-stock-s7f-fe-security.md` dengan `Status: PASS`. Ledger T23–T24 pada baris 139 mencatat `check:security` menghasilkan `Status OPEN`; bukti security tersebut tidak ada di `docs/reviews/`.
  fix: Jalankan dan selesaikan `frontend-security-review`, lalu simpan bukti gate sesuai T24 sebelum menyatakan review keamanan lulus.
Coverage: Seluruh `/tmp/item-stock-outlet/review-fe-d.diff` dibaca dalam bagian 300 baris. Saya memeriksa file rute retur, list, detail, service, hook, tes retur yang tersisa, `routeTree.gen.ts`, serta bagian S7f UI/API docs, README BR76–BR87 dan AC144–AC163, plan T22–T24, aturan frontend, checklist review/auth/security, `docs/DESIGN.md`, dan testing policy.
Limitations: Backend routes tidak termasuk scope. Tes dan git tidak dijalankan sesuai instruksi. Screenshot visual dan isi laporan security yang tidak tersedia tidak dapat diperiksa.

## Dispositions

- a-F1 (low, FQ04): **accepted**. Add route guard tests for `/outlet/item-stock`, `/$itemId`, `/condition/$slug`, and the transfer routes. Fix dispatch to fe.
- c-F1 (medium, FS12): **accepted**. The outlet receipt posts stock at once (BR77), like `reduceReservation`, which already uses `throwOnUnknownOutcome` (`apps/web/src/features/warehouse/transfer/transfer.service.ts:75`). Fix dispatch to fe: shared command outcome layer, read-only form, same key and payload until resolved, tests for a lost response and a payload change.
- d-F1 (high, FS01): **rejected**. Evidence: `docs/reviews/2026-12-05-item-stock-s7f-fe-security.md` exists at `94a3be86b` with `Status: PASS` (line 38) and a `Re-review:` line (line 12). The reviewer read the T23–T24 ledger row of the fe branch copy of the plan, which predates the continuation; the feature-branch ledger records the PASS.

Candidate lessons: an Orca codex reviewer at effort medium stopped unread four times on 30–56 file slices; the cli row with saved diffs of 16–34 files completed (extends L343).
