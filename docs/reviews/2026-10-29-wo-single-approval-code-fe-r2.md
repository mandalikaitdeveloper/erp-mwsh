# CODE review fe r2 — wo-single-approval, fix-only

Reviewed commit: eedb0c39 (worktree ERP-FLAMBOYAN-wosa-fe) · Reviewer: codex-cli 0.165.0 `exec -s read-only` · Model: gpt-6.1-sol · Effort: medium (user choice 2026-10-29) · Mode: read-only · Scope: fix diff 901e89ff..eedb0c39 (36 files)

## Reviewer reply (verbatim)

Verdict: REVISE
Summary: [Certain] Review `eedb0c39`: 17 temuan awal fixed, empat partly. Dua medium masih terbuka: seleksi mengikuti versi WO baru tanpa pemilihan ulang, dan kegagalan settings mengunci CTA detail tanpa akses retry.

Round-1 status:

- s1-F1: fixed — `apps/web/src/features/purchase/po/components/form/po-charges-editor.tsx:41`: picker kategori, defaults, treatment, rekonsiliasi flags, dan error kategori tersedia.
- s1-F2: fixed — `apps/web/src/features/purchase/po/components/po-detail-actions.tsx:90`: flag-off membutuhkan `publish`; label dan catatan akses mengikuti mode.
- s1-F3: fixed — `apps/web/src/features/purchase/po/components/actions/submit-dialog.tsx:64`: refetch setelah `PO_INCOMPLETE`; `form/po-line-editor.tsx:332` menampilkan alasan berdasarkan error server.
- s1-F4: fixed — `apps/web/src/features/purchase/po/components/form/po-form-path.ts:5`: path gudang diterima; `po-editor.tsx:285` menyimpan pesan tanpa field.
- s1-F5: fixed — `apps/web/src/features/purchase/po/components/charge-flag-switches.tsx:5`: named `PoChargeFlagSwitchesProps`.
- s2-F1: fixed — `apps/web/src/features/purchase/po/candidates/components/candidates-card.tsx:51`: kategori/periode masuk `viewKey`; `use.candidates.ts:143` mereset seleksi.
- s2-F2: fixed — `apps/web/src/features/purchase/po/candidates/use.candidates.ts:129`: perubahan seleksi dibekukan saat pending; baris 158 menolak respons generasi lama.
- s2-F3: partly — `apps/web/src/features/purchase/po/candidates/candidates.bulk.ts:104`: kandidat tidak eligible dikeluarkan, tetapi versi berubah tetap terpilih otomatis; lihat F1.
- s2-F4: partly — `apps/web/src/features/purchase/po/components/actions/submit-dialog.tsx:142`: konfirmasi menunggu settings; CTA detail menghalangi akses pemulihan error; lihat F2.
- s2-F5: fixed — `apps/web/src/features/purchase/po/use.po.ts:89`: count belum tersedia menjadi `null`; `sidebar.config.ts:747` menyembunyikan inbox hanya untuk nol.
- s2-F6: fixed — `apps/web/src/features/purchase/po/candidates/components/bulk-approve.tsx:56`: kategori header mengikuti seleksi atau kandidat berizin.
- s2-F7: fixed — `apps/web/src/components/layout/sidebar-nav.tsx:240`: settings query digate permission purchase-read.
- s2-F8: fixed — `apps/web/src/features/forecast/rm/use.recommendation-bulk.ts:4`: tipe diimpor dari logika bulk, bukan komponen.
- s2-F9: fixed — `apps/web/src/features/purchase/po/candidates/components/bulk-approve.tsx:17`: ketiga komponen memakai named Props.
- s2-F10: partly — `apps/web/src/features/purchase/po/candidates/components/table/columns.tsx:7`: impor baru memakai alias, tetapi impor `candidateBulkCandidate` pada baris 6 masih relatif.
- s3-F1: fixed — `apps/web/src/test/purchase/po/components/po-detail-cta.test.tsx:57`: detail menguji kombinasi flag dan permission `publish`.
- s3-F2: fixed — `apps/web/src/test/forecast/rm/components/recommendation-bulk.flow.test.tsx:75` dan `apps/web/src/test/purchase/po/candidates/components/candidates-list.bulk.test.tsx:90`: alur memakai hook asli; toast, hasil parsial, dan pembaruan baris diperiksa.
- s3-F3: fixed — `apps/web/src/test/purchase/po/components/submit-dialog.test.tsx:114` dan `approve-dialog.test.tsx:113`: key dibandingkan untuk retry, perubahan versi, sukses, dan buka ulang.
- s3-F4: fixed — `apps/web/src/test/purchase/po/components/po-editor.wo-single-approval.test.tsx:152`: respons 422 menguji pemetaan slug A pada urutan B–A.
- s3-F5: fixed — `apps/web/src/test/purchase/po/rbac.test.tsx:220`: menu dibuka; assertion memakai `menuitem`, dengan pembanding positif pada baris 199.
- s3-F6: partly — `apps/web/src/test/purchase/po/candidates/use.candidates.bulk.test.tsx:18`: hook kini mock service; tes komponen masih mock service, termasuk tambahan pada `components/po-charges-editor.test.tsx:17`.

Findings:

- id: F1
  severity: medium
  rule: FD05, AC25; s2-F3
  path: apps/web/src/features/purchase/po/candidates/candidates.bulk.ts:104
  evidence: "`fresh.version !== row.version` hanya menandai perubahan; `next.set(key, fresh)` mempertahankan pilihan dengan versi baru. Pilih WO v1 qty 100, lalu refetch membawa v2 qty 200. Approve mengirim v2 tanpa pemilihan ulang, sehingga perubahan kuantitas melewati konflik versi."
  fix: Keluarkan kandidat ketika versinya berubah. Pertahankan pesan konflik secara terpisah. Wajibkan pemilihan ulang sebelum approve versi baru.

- id: F2
  severity: medium
  rule: FU04; s2-F4
  path: apps/web/src/features/purchase/po/components/po-detail-actions.tsx:110
  evidence: "Kegagalan awal settings membuat `settingsReady=false`, sehingga tombol pembuka dialog disabled. Detail hanya meneruskan `poApprovalEnabled` dan `isReady` pada `po-detail.tsx:181`. Pesan error dan retry tersedia di dalam SubmitDialog yang belum bisa dibuka."
  fix: Tampilkan loading, error, dan retry settings pada detail. Alternatif: izinkan dialog dibuka, lalu blokir konfirmasi sampai settings tersedia.

- id: F3
  severity: low
  rule: FA05; s2-F10
  path: apps/web/src/features/purchase/po/candidates/components/table/columns.tsx:6
  evidence: "Sisa temuan awal: `import { candidateBulkCandidate } from \"../../candidates.bulk\"` belum diperbaiki. Fix diff mengganti impor tipe dan komponen di sebelahnya saja."
  fix: Gabungkan impor helper dan tipe melalui alias `@/features/purchase/po/candidates/candidates.bulk`.

- id: F4
  severity: low
  rule: FQ03; s3-F6
  path: apps/web/src/test/purchase/po/components/po-charges-editor.test.tsx:17
  evidence: "Tambahan tes komponen memalsukan `charge-category.service`, melewati boundary `useChargeCategorySelector`. Tes editor dan dialog juga tetap memalsukan service, sehingga koreksi boundary round 1 belum lengkap."
  fix: Mock feature hook pada tes komponen. Uji hook melalui mock service, dan pertahankan assertion HTTP pada tes service.

Coverage: Seluruh 36 file dalam `/tmp/wosa-review/fe-r2-files.txt` dibaca penuh dari worktree, satu file per command, maksimal 150 baris per pembacaan. Seluruh fix diff dan 21 temuan awal diperiksa. Dibaca: AGENTS.md, CLAUDE.md, product context, empat module docs, plan T11–T15, rule catalog frontend, checklist code/security/auth, DESIGN, testing policy, serta konteks helper, query, service, dan pemakai terkait.

- Idempotency: not found — lifecycle key kedua dialog dan assertion retry/reset diperiksa statis.
- Race conditions: found — F1; pembekuan seleksi dan generasi request diperiksa.
- N+1: not found — bulk tetap satu request; picker kategori dipanggil pada editor, bukan per baris.
- A01 Access control / API1 / API5 / API7: not found pada fix — gating publish, kategori bulk, dan sidebar diperiksa; enforcement backend di luar review.
- A02 Misconfiguration / API8: n/a — konfigurasi transport tidak berubah.
- A03 Supply chain: n/a — dependency tidak berubah.
- A04 Cryptography: n/a — kriptografi dan penyimpanan token tidak berubah.
- A05 Injection: not found — tambahan pesan dirender sebagai teks React.
- A06 Insecure design / API6: found — F1 pada keputusan approval versi baru.
- A07 Authentication / API2: n/a — autentikasi tidak berubah.
- A08 Data integrity: found — F1; payload bulk tetap ID dan expected version.
- A09 Logging and alerting: n/a — logging dan alerting tidak berubah.
- A10 Exceptional conditions: found — F2 pada pemulihan settings.
- API3 Object properties: not found — tidak ada authority field baru.
- API4 Resource consumption: not found — batas 100 tetap tersedia; tidak ada batch otomatis.
- API9 Inventory: not found — pemakaian endpoint sesuai module API docs; inventaris backend tidak diaudit ulang.
- API10 Third-party APIs: n/a — konsumsi API eksternal tidak berubah.

Limitations: Tanpa git, tes, gate, browser, atau perubahan file. Binding commit mengikuti supplied diff; HEAD tidak diverifikasi. Refetch pada tes layar disimulasikan melalui penggantian data. Enforcement backend perlu diperiksa setelah integrasi. `RTK.md` tidak ditemukan.


## Dispositions (author; the user asked to fix every finding, 2026-10-29)

- F1 (medium, FD05, AC25; s2-F3) — **accepted.** `reconcileBulkSelection` now drops a row whose Work Order version changed
  and returns its id; `useBulkApproveSelection` writes the note "Work Order berubah. Pilih lagi untuk approve" on that row.
  The user ticks it again, so approve never sends a version the user did not see. Test first:
  `use.candidates.bulk.test.tsx` "a refetch with a new version …" RED (row kept), then GREEN. The two flow tests
  (Recommendation and Purchase Draft) asserted the old auto-keep behavior; they now assert the drop, the note, and a re-tick
  before the second call.
- F2 (medium, FU04; s2-F4) — **accepted.** The DRAFT detail shows "Gagal memuat pengaturan PO" and a "Coba lagi" button next to
  the disabled primary action when the settings read fails (`po-detail-actions.tsx`, props `settingsError`,
  `onRetrySettings`). Test first: `po-detail-cta.test.tsx` "a failed settings read …" RED (no text), then GREEN; a retry
  that succeeds enables "Terbitkan PO". `po-detail.test.tsx` now mocks `getPurchaseSettings`, so its delete-error alert test
  reads the right alert.
- F3 (low, FA05; s2-F10) — **accepted.** `candidates/components/table/columns.tsx` imports `candidateBulkCandidate` and the type
  through the `@/features/purchase/po/candidates/candidates.bulk` alias in one statement.
- F4 (low, FQ03; s3-F6) — **accepted.** `po-charges-editor`, `charge-flag-switches`, `amend-drawer.flags`, and `po-actions`
  component tests mock `useChargeCategorySelector` through one fake in `src/test/purchase/po/fixtures.ts`
  (`chargeCategorySelectorFake`, which merges `extraOptions` like the real hook) instead of `charge-category.service`.

Round-1 items marked partly: s2-F3 → F1, s2-F4 → F2, s2-F10 → F3, s3-F6 → F4; all four are closed by these fixes.

Verification: `bun run --cwd apps/web gate` 0 error, 2 warn (F003 size on `po/components/index.tsx` 407 and
`anchor-group-form-dialog.tsx` 429 lines; both files are not in this diff and were 406 and 428 lines before it), logic
2074/2074; `test:ui` 1295/1296. The one failure, `qc/handover/handover-receive-dialog.test.tsx` "finds and receives with an
officer account that is not in the first 100 accounts", ran 22 s in the full run and passes alone (4/4, twice); no QC file
is in this diff. Recorded as a load-dependent timeout, not caused by this change.
