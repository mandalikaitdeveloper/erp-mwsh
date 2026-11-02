# CODE review fe r1 — wo-single-approval, slice s3-tests

Reviewed commit: 901e89ff (worktree ERP-FLAMBOYAN-wosa-fe) · Reviewer: codex-cli 0.163.0 · Model: gpt-6.1-sol · Effort: high · Mode: read-only

Verdict: REVISE
Summary: [Certain] Tiga temuan medium dan tiga low pada slice tes `901e89ff`. Cakupan bulk cukup kuat, tetapi beberapa skenario wajib belum menguji sambungan perilaku sebenarnya.

Findings:
- id: F1
  severity: medium
  rule: FQ02, FQ04, AC21, AC22
  path: apps/web/src/test/purchase/po/components/submit-dialog.test.tsx:94
  evidence: Tes flag-off tanpa `publish` hanya merender `SubmitDialog`. Tidak ada tes flag-off pada `PurchaseOrderDetail`. Akibatnya, tombol induk yang tetap bertuliskan “Ajukan Persetujuan” dan tetap terlihat tanpa `publish` tidak terdeteksi; konteksnya `po-detail-actions.tsx:97`.
  fix: Tambahkan tes detail dengan flag on/off, izin publish ada/tidak ada, serta PO pending. Periksa label dan visibilitas tombol sebelum dialog dibuka.

- id: F2
  severity: medium
  rule: FQ01, FQ02, FD05, AC25
  path: apps/web/src/test/forecast/rm/components/recommendation-bulk.test.tsx:43
  evidence: Recommendation memakai tabel buatan dan callback `vi.fn()`, sehingga tidak menjalankan `useRecommendationBulkApprove` atau aksi layar. Tes Purchase Draft juga mempertahankan props DRAFT setelah sukses, lalu memeriksa checkbox approved menjadi unchecked (`candidates-list.bulk.test.tsx:94`). Tidak ada pemeriksaan kedua layar menghasilkan toast, status Approved setelah refetch, dan pesan kegagalan melalui alur yang sama.
  fix: Uji kedua layar melalui hook sebenarnya dengan hasil dua approved dan satu failed. Periksa toast, pembaruan status dari query, serta checkbox dan pesan baris gagal.

- id: F3
  severity: medium
  rule: FS10, FQ07, AC18
  path: apps/web/src/test/purchase/po/use.po-decision-key.test.tsx:22
  evidence: Tes memanggil `reset()` secara manual. Tes dialog hanya memeriksa format UUID (`submit-dialog.test.tsx:105`, `approve-dialog.test.tsx:61`). Menghapus pemanggilan reset setelah sukses, atau membuat key baru setiap klik dialog, tidak ditangkap pemeriksaan lifecycle helper tersebut.
  fix: Bandingkan key pada panggilan service dari masing-masing dialog: retry setelah network error harus sama; perubahan versi, sukses, dan buka ulang harus menghasilkan key baru.

- id: F4
  severity: low
  rule: FF06, FQ02, AC35
  path: apps/web/src/test/purchase/po/components/po-editor.wo-single-approval.test.tsx:118
  evidence: Tes slug mapping memasukkan `completeness_missing` melalui initial props. Tidak ada respons 422 `PO_INCOMPLETE` pada skenario ini. Cabang penanganan error mutation dapat rusak sementara tes tetap lolos.
  fix: Tambahkan skenario respons 422 dengan `details.missing` berisi slug A, saat urutan form B lalu A. Periksa hanya field A mendapat error.

- id: F5
  severity: low
  rule: FQ02, FQ04
  path: apps/web/src/test/purchase/po/rbac.test.tsx:218
  evidence: Assertion mencari `button` bernama “Batalkan Sisa” tanpa membuka menu. Kontrol sebenarnya adalah `DropdownMenuItem` di `po-detail-actions.tsx:165`. Assertion tetap lolos bila izin cancel salah.
  fix: Buka “Aksi lainnya”, lalu periksa `menuitem` “Batalkan Sisa” tidak ada. Pertahankan pembanding positif dengan izin `order`.

- id: F6
  severity: low
  rule: FQ03
  path: apps/web/src/test/purchase/po/candidates/use.candidates.bulk.test.tsx:14
  evidence: Tes hook memalsukan `apiFetch`, melewati boundary service yang diwajibkan FQ03. Pola serupa muncul pada tes komponen `candidates-list.bulk.test.tsx:12`. Tes komponen baru editor, submit, dan amend memalsukan service, bukan feature hook.
  fix: Pisahkan tes per layer sesuai FQ03: service memalsukan `apiFetch`, hook memalsukan service, komponen memalsukan feature hook. Pertahankan pemeriksaan request lengkap pada tes service.

Coverage: Seluruh 27 berkas slice dibaca penuh, satu berkas per command, maksimal 150 baris per pembacaan:

- `apps/web/src/test/forecast/rm/`: `components/recommendation-bulk.test.tsx`, `recommendation-bulk.test.ts`.
- `apps/web/src/test/layout/`: `sidebar-nav.test.tsx`.
- `apps/web/src/test/purchase/po/candidates/`: `candidates.bulk.selection.test.ts`, `candidates.bulk.service.test.ts`, `candidates.bulk.summary.test.ts`, `components/bulk-approve.test.tsx`, `components/candidates-list.bulk.test.tsx`, `use.candidates.bulk.test.tsx`.
- `apps/web/src/test/purchase/po/components/`: `amend-drawer.flags.test.tsx`, `approve-dialog.test.tsx`, `charge-flag-switches.test.tsx`, `po-actions.test.tsx`, `po-detail.test.tsx`, `po-editor.wo-single-approval.test.tsx`, `po-print.test.ts`, `po-timeline.test.tsx`, `submit-dialog.test.tsx`.
- `apps/web/src/test/purchase/po/form/`: `po-editor-defaults.test.ts`, `po-incomplete.test.ts`, `po-line-reason.test.ts`.
- `apps/web/src/test/purchase/po/`: `po-amend-flags.test.ts`, `po-flags.test.ts`, `po.settings.service.test.ts`, `rbac.test.tsx`, `use.po-decision-key.test.tsx`.
- `apps/web/src/test/rbac/`: `permission-scopes.test.ts`.

Dibaca juga: `AGENTS.md`, `CLAUDE.md`, product context, lima dokumen modul, plan termasuk T11–T15/ownership/N3/N7, DESIGN, testing policy, checklist review/security/auth, security evidence, serta diff yang diberikan. Konteks sumber diperiksa pada hook, query factory, service bulk, dialog, editor, detail/actions, sidebar, fixtures, dan schema item.

Cakupan keamanan sesuai batas slice:

- Idempotency: found — F3, celah pembuktian lifecycle dialog.
- Race conditions: n/a — transaksi dan concurrency backend di luar slice; assertion pending diperiksa.
- N+1: not found — tes bulk/settings memeriksa daftar panggilan API lengkap.
- A01 Access control / API1 / API5 / API7: found — F1/F5, celah tes izin; otorisasi backend belum diverifikasi.
- A02 Misconfiguration / API8: n/a — konfigurasi transport di luar slice.
- A03 Supply chain: n/a — tidak ada perubahan dependency pada slice.
- A04 Cryptography: n/a — implementasi kriptografi di luar slice.
- A05 Injection: not found — tes print memeriksa escaping alasan dari `item_extras`.
- A06 Insecure design / API6: n/a — kontrol penyalahgunaan backend di luar slice.
- A07 Authentication / API2: n/a — plumbing autentikasi di luar slice.
- A08 Data integrity: found — F2/F3, celah pembuktian hasil mutation dan lifecycle key.
- A09 Logging and alerting: n/a — logging backend di luar slice.
- A10 Exceptional conditions: found — F4, respons 422 belum diuji pada sambungan editor.
- API3 Object properties: not found — assertion payload memeriksa flags, alasan, id/version, dan key.
- API4 Resource consumption: not found — batas 100 dan penolakan 101 baris diperiksa.
- API9 Inventory: n/a — inventaris endpoint/Postman di luar slice.
- API10 Third-party APIs: n/a — tidak ada integrasi eksternal baru pada slice.

Limitations: Tes, gates, browser, dan git tidak dijalankan sesuai instruksi. Ikatan commit mengikuti diff yang diberikan. Backend belum digabung; route permission dan perilaku server perlu diperiksa setelah merge. `RTK.md` tidak ditemukan. Review ini tidak menetapkan kesiapan merge atau kelulusan gates.


## Dispositions

All findings checked against the code; all accepted. Fix dispatch to the fe owner (`claude:sonnet`).
