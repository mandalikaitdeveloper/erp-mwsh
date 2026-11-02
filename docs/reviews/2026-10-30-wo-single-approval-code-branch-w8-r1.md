# CODE review whole branch, slice w8-fe-tests-b — wo-single-approval

Reviewed commit: 2b5da2cb (main checkout, branch feature/wo-single-approval) · Reviewer: codex-cli `exec -s read-only` · Model: gpt-6.1-sol · Effort: medium · Mode: read-only · Scope: 19 frontend test files, diff `69ababa8..2b5da2cb`

Earlier attempts of this slice, kept as history and not counted: none (first run of this slice).

## Reviewer reply (verbatim)

Verdict: APPROVED
Summary: [Certain] Seluruh 19 file slice w8 dibaca penuh; hash blob semuanya cocok dengan saved diff `2b5da2cb`. Tidak ada temuan high/medium; satu sisa low pada boundary mock tes.

Findings:

- id: F1
  severity: low
  rule: FQ03
  path: apps/web/src/test/purchase/po/components/po-editor.wo-single-approval.test.tsx:18
  evidence: Tes komponen memakai `vi.mock("@/features/purchase/po/po.service")`, sementara editor menggunakan `useFormPurchaseOrder`. Pola sama pada `components/submit-dialog.test.tsx:14`, melewati boundary `useActionPurchaseOrder` dan `usePurchaseSettings`. Perbaikan selector pada record fe r2/r3 berlaku, tetapi bagian editor/dialog dari s3-F6 belum mengikuti FQ03. Tes komponen tetap bergantung pada query dan mutation internal.
  fix: Mock feature hooks pada tes komponen. Pertahankan tes integrasi lifecycle key secara terpisah agar pembuktian AC18 tetap tersedia.

Coverage:

Seluruh file slice, dibaca sampai akhir:

- apps/web/src/test/purchase/po/components/po-editor.test.tsx: 1966 lines
- apps/web/src/test/purchase/po/components/po-editor.wo-single-approval.test.tsx: 172 lines
- apps/web/src/test/purchase/po/components/po-list.test.tsx: 150 lines
- apps/web/src/test/purchase/po/components/po-print.test.ts: 200 lines
- apps/web/src/test/purchase/po/components/po-timeline.test.tsx: 153 lines
- apps/web/src/test/purchase/po/components/submit-dialog.test.tsx: 199 lines
- apps/web/src/test/purchase/po/fixtures.ts: 130 lines
- apps/web/src/test/purchase/po/form/po-editor-defaults.test.ts: 81 lines
- apps/web/src/test/purchase/po/form/po-incomplete.test.ts: 103 lines
- apps/web/src/test/purchase/po/form/po-line-reason.test.ts: 35 lines
- apps/web/src/test/purchase/po/po-amend-flags.test.ts: 72 lines
- apps/web/src/test/purchase/po/po-flags.test.ts: 48 lines
- apps/web/src/test/purchase/po/po.service.test.ts: 406 lines
- apps/web/src/test/purchase/po/po.settings.service.test.ts: 44 lines
- apps/web/src/test/purchase/po/rbac.test.tsx: 307 lines
- apps/web/src/test/purchase/po/use.po-decision-key.test.tsx: 36 lines
- apps/web/src/test/purchase/po/use.po-settings.test.tsx: 68 lines
- apps/web/src/test/purchase/po/use.po.test.tsx: 459 lines
- apps/web/src/test/rbac/permission-scopes.test.ts: 82 lines

Total: 4711 lines. Manifest dan seluruh saved diff 1329 baris dibaca.

Konteks dibaca:

- `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, `.agents/prompt-review.md`.
- Lima dokumen `docs/modules/purchase/wo-single-approval/`: `README.md`, `data.md`, `flow.md`, `api.md`, `ui.md`.
- Seluruh `docs/plans/2026-10-28-wo-single-approval.md`, termasuk T1–T18, ownership, N7, Execution Context, dan ledger.
- `docs/DESIGN.md`; `docs/conventions/testing-policy.md`.
- Katalog frontend dan backend `references/rules.md`; seluruh delapan berkas backend `references/rules/*.md`.
- Keenam checklist `SKILL.md`: backend/frontend code-review, security-review, dan auth.
- Record fe s3-tests r1, fe r2–r4 beserta dispositions; be r4.
- Evidence keamanan BE 29 Oktober dan FE 28 Oktober.
- Konfirmasi F1: `components/actions/submit-dialog.tsx:1–150` dan `components/form/po-editor.tsx:1–150`.

Cakupan perilaku: AC10, AC18, AC22, AC28–AC30, AC35–AC36, AC45; flags yang dihilangkan versus `false`; enam field T18; escaping alasan print; izin amend terpisah dari order.

Coverage (owasp.md):

- Idempotency: not found — retry network memakai key sama; versi berubah, sukses, dan buka ulang menghasilkan key baru. Assertion membaca panggilan service dialog.
- Race conditions: not found dalam perubahan slice — skenario editor menerima 409 lalu reload memakai versi baru; respons setelah unmount diperiksa. Transaksi backend di luar slice.
- N+1: not found dalam perubahan slice — settings/submit/approve memeriksa daftar panggilan HTTP lengkap. Skenario daftar PO memuat detail hanya ketika dialog item dibuka.
- A01 Access control / API1 / API5 / API7: not found pada assertion baru — publish tanpa izin disembunyikan; amend dan order diuji terpisah. Tenant isolation n/a, S09; enforcement backend di luar slice.
- A02 Misconfiguration / API8: n/a — slice tidak mengubah transport atau konfigurasi keamanan.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: n/a — tidak mengubah token, secret, atau implementasi kriptografi.
- A05 Injection: not found — alasan print memeriksa escaping tag, ampersand, dan kutip; alasan item lain tidak tercetak.
- A06 Insecure design / API6: not found dalam slice — checklist mengikuti server; self-publish AB6 merupakan keputusan diterima.
- A07 Authentication / API2: n/a — tidak mengubah login, refresh, atau credential handling.
- A08 Data integrity: not found pada assertion baru — key, versi, flags, dan alasan berdasarkan slug diperiksa. Atomicity serta audit backend tidak dibuktikan tes frontend.
- A09 Logging and alerting: n/a — tidak mengubah logging atau alerting.
- A10 Exceptional conditions: not found — settings loading/error/retry, `PO_INCOMPLETE`, konflik flags, dan pemetaan error slug diperiksa.
- API3 Object properties: not found — payload baru memeriksa versi, key, flags berubah, dan alasan; tidak menambahkan authority fields.
- API4 Resource consumption: n/a — batas bulk dan biaya query server berada di slice lain.
- API9 Inventory: n/a — endpoint/Postman tidak berubah dalam slice; T16/T17 tetap di luar scope.
- API10 Third-party APIs: n/a — tidak ada perubahan konsumsi API eksternal.

Limitations: Review statis; tanpa git, tes, gates, browser, atau perubahan file. Identitas commit mengikuti input author; kecocokan konten dibuktikan melalui hash target saved diff. `RTK.md` dan evidence FE bertanggal 29 Oktober tidak tersedia; evidence FE 28 Oktober dibaca sebagai konteks terdahulu. Approval hanya untuk slice w8, bukan seluruh branch atau kesiapan merge.
## Dispositions (author, checked against the code at 2b5da2cb; fixed in `ba1eb8fc`)

Verdict APPROVED, no high or medium finding. The low finding is accepted and fixed, with one decision recorded.

- F1 (low, FQ03) — **accepted, confirmed, fixed.** FQ03 (`frontend-dev-flow/references/rules.md:133`) requires a component test to
  mock the feature hook, not the service below it. `submit-dialog.test.tsx` and `po-editor.wo-single-approval.test.tsx` now mock
  `use.po`, `use.po-supplier-options`, `use.warehouse`, `use.exchange-rate`, `use.rm`, and the charge-category picker (one fake
  per hook in `fixtures.ts`). The reviewer's suggested fix said to keep the key-lifecycle proof in the existing hook tests; that
  would have dropped the proof that the dialog sends the key of the hook for the right payload id. Decision (user, 2026-10-30,
  option 1): the proofs that need the real hooks moved, unchanged, to two integration files that mock the service on purpose:
  `submit-dialog.integration.test.tsx` (key lifecycle FS10/AC18, 422 gate BR5) and
  `po-editor.wo-single-approval.integration.test.tsx` (the sent body AC36, the real 422 mapping AC35 and BR11). RED proof for the
  editor: with `manual_reason` forced to `null` in `po-form-payload.ts` the integration test "a notes-only edit sends the stored
  reason" fails; the file was restored. Counts: submit dialog 9 component + 6 integration; editor 11 component + 5 integration.
