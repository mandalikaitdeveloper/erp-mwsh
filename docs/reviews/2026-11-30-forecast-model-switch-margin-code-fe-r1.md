# CODE review fe r1 — forecast-model-switch-margin

- Reviewed commit: `3e61bb4b5` (diff `63ba60560..3e61bb4b5 -- apps/web/`)
- Reviewer: codex (Orca 1.4.283 worker `ctx_4fd3bceb5a63`), model `gpt-6.1-sol`, effort `medium`
- Review worktree: detached `msm-review` at `3e61bb4b5`; `git status --short` empty before and after
- Builder: claude:sonnet (fe track)

Verdict: REVISE
Summary: [Certain] Ditemukan dua temuan medium dan enam temuan low pada commit 3e61bb4b5. Izin tombol, DTO shared, pengiriman margin, pemetaan 422, dan invalidasi setelah run sesuai kontrak.

Findings:
- id: F1
  severity: medium
  rule: FU10; ui.md → List loading mode
  path: apps/web/src/features/forecast/rm/rm.queries.ts:77
  evidence: Factory modelHistory hanya menetapkan queryKey dan queryFn. Akibatnya, staleTime mengikuti 15 menit dari apps/web/src/lib/query.ts:16, sedangkan ui.md menetapkan 30 detik. Skenario: buka riwayat, tutup, pengguna lain menjalankan forecast, lalu buka kembali setelah satu menit; cache lama tetap dianggap fresh tanpa request baru. Invalidasi run pada tab sendiri tidak mencakup run pengguna lain. Tes memakai QueryClient tanpa konfigurasi produksi sehingga perbedaan ini tidak terdeteksi.
  fix: Tetapkan staleTime: 30_000 pada factory modelHistory. Tambahkan tes buka kembali setelah 30 detik memakai konfigurasi cache produksi.

- id: F2
  severity: medium
  rule: FF01
  path: apps/web/src/features/forecast/settings/components/engine-settings-section.tsx:346
  evidence: Field baru memakai InputGroupInput dan form.setValue secara manual, tanpa InputForm atau wrapper *Form. Input tidak menerima ref, name, atau onBlur dari registrasi React Hook Form. Nilai dan pesan error berfungsi, tetapi React Hook Form tidak dapat memfokuskan input tersebut ketika validasi submit gagal. FF01 dan T14 mewajibkan wrapper form yang tersedia.
  fix: Gunakan InputForm dengan control, name auto_switch_margin, suffix, dan pesan error Indonesia. Pertahankan konversi angka, fallback tersimpan, serta payload yang selalu menyertakan margin.

- id: F3
  severity: low
  rule: DS-T02; DS-G03; ui.md → Display rules
  path: apps/web/src/features/forecast/rm/components/model-history-dialog.tsx:56
  evidence: Tiga kolom model merender angka MAPE setelah nama model dengan perataan kiri. Span MAPE hanya memakai font-mono tabular-nums. Nama dengan panjang berbeda membuat angka 18,50% dan 16,00% tidak sejajar, meskipun kontrak meminta angka rata kanan.
  fix: Pisahkan nama dan MAPE dalam layout dua bagian. Ratakan nama ke kiri dan angka MAPE ke kanan secara konsisten.

- id: F4
  severity: low
  rule: FU08; BR9; AC23; AC29
  path: apps/web/src/features/forecast/rm/components/model-history-dialog.tsx:95
  evidence: Deskripsi menyatakan "Model yang dipakai Forecast RM Auto per periode", tetapi tabel juga menampilkan keputusan manual. Skenario AC29 menampilkan alasan "Model dipilih manual" di bawah penjelasan khusus Auto.
  fix: Hilangkan kata Auto atau sebutkan bahwa riwayat mencakup pilihan otomatis dan manual.

- id: F5
  severity: low
  rule: FU07
  path: apps/web/src/features/forecast/rm/components/model-history-dialog.tsx:26
  evidence: REASON_LABELS merupakan pemetaan enum baru di dalam komponen. Tipenya sudah memakai ForecastModelDecisionReasonDTO, tetapi FU07 mewajibkan pemetaan enum berada dalam file <feature>.labels.ts.
  fix: Pindahkan pemetaan ke rm.labels.ts dan impor ke dialog. Pertahankan Record dengan tipe enum shared.

- id: F6
  severity: low
  rule: FT06
  path: apps/web/src/features/forecast/rm/components/model-history-dialog.tsx:76
  evidence: ModelHistoryDialog mendeklarasikan props sebagai object type inline pada baris 79–82. ModelWithMape pada baris 43 dan DecisionRow pada baris 52 memakai pola sama. FT06 mewajibkan named Props type atau interface.
  fix: Deklarasikan tipe props bernama untuk ketiga komponen baru tersebut.

- id: F7
  severity: low
  rule: FD08; AGENTS.md → Reuse before you write
  path: apps/web/src/features/forecast/rm/components/model-history-dialog.tsx:36
  evidence: Dialog membuat dua Intl.NumberFormat lokal. marginFormatter menduplikasi formatQuantity(value, 2) yang tersedia di apps/web/src/lib/utils/index.ts:57. FD08 mewajibkan penggunaan helper format bersama. Format MAPE membutuhkan minimum dua desimal yang belum disediakan helper tersebut.
  fix: Gunakan formatQuantity untuk margin. Tambahkan opsi minimumFractionDigits yang kompatibel pada helper bersama untuk MAPE, atau dokumentasikan pengecualian lokal yang disetujui.

- id: F8
  severity: low
  rule: Plan → Ownership fe
  path: apps/web/src/features/forecast/model-label.ts:15
  evidence: Diff juga mengubah file ini dan menambah apps/web/src/test/forecast/model-label.test.ts. Keduanya berada di luar empat direktori May write pada Ownership fe di docs/plans/2026-11-30-forecast-model-switch-margin.md:164. Ekstraksi helper mendukung reuse dan tidak mengubah label lama, tetapi cakupan kepemilikan belum mencatatnya.
  fix: Rekonsiliasi Ownership fe dan daftar file task dengan kedua path tersebut melalui koordinator. Pertahankan helper bersama yang menghindari duplikasi.

Coverage: Dibaca seluruh 19 file frontend yang berubah: model-label.ts; rm/components/{column-cells,columns,index,model-history-dialog}.tsx; rm/{rm.queries,rm.service,use.rm}.ts; settings/components/{engine-settings-section,global-settings-panel,history-snapshot-diff}.tsx; serta delapan file tes terkait. Dibaca AGENTS.md, CLAUDE.md, product-context, seluruh module docs, plan T13–T16, Ownership fe, N5, bukti security, katalog FA/FT/FD/FF/FU/FS/FQ beserta machine IDs, DESIGN, testing-policy, dan checklist ketiga skill review. Setiap Elements row dan permission-matrix line ditelusuri terhadap komponen, route guard, sidebar, atau kontrak API. Diperiksa BR8/BR10/BR13, AC15/AC16/AC23–AC26/AC29, kondisi FG Forecast dan Master RM, urutan tombol, tujuh alasan, null, dua desimal, loading/empty/error/404, helper model, payload margin, dan snapshot diff. N5 benar: key berada di forecastRmKeys.all dan predicate invalidasi run mencakup model-history. Tidak ditemukan local wire mirror atau mutation hook baru dengan nama salah. Idempotency: penambahan field pada PUT settings yang sudah ada tidak memerlukan key baru menurut FS10/FS12; request shared tidak memiliki idempotency_key dan nilai setting bersifat replacement. Race conditions: tidak ditemukan race baru dalam perubahan FE; konflik draft dan respons save memakai mekanisme existing. HTTP N+1: tidak ada request per baris; getModelHistory membuat satu request dan tes service memeriksa jumlah satu serta argumen tepat. Tes tidak memock unit yang sedang diuji; perilaku izin, payload, error, parser, dan invalidasi diperiksa. Masa fresh cache produksi belum diuji, sebagaimana F1.

Limitations: Tidak menjalankan tes, gate, browser, atau command yang menulis file, sesuai instruksi. Hasil gate dalam bukti security dibaca sebagai laporan author, bukan verifikasi baru. Endpoint model-history backend belum tersedia pada fork FE ini; requirePerm aktual, transaksi, dan konkurensi database harus diperiksa setelah merge BE. Layout, fokus keyboard, dan perilaku cache disimpulkan dari kode tanpa eksekusi browser.
## Dispositions (orchestrator, 2026-11-30)

- F1 (medium): accepted. Verified the default `staleTime` 15 min (`apps/web/src/lib/query.ts:15`) against ui.md (30 s). Fix: `staleTime: 30_000` on the `modelHistory` factory and a test.
- F2 (medium): accepted. Verified `InputForm` supports `suffix` (`apps/web/src/components/ui/form/input.tsx:16`). Fix: the margin field uses `InputForm` (FF01). The neighbor threshold field keeps its pre-existing pattern (out of scope).
- F3 (low): accepted. Fix: name left, MAPE right-aligned in the model cells.
- F4 (low): accepted. Fix: the dialog description covers Auto and manual decisions.
- F5 (low): accepted. Fix: reason labels move to `apps/web/src/features/forecast/rm/model-history.labels.ts` (FU07).
- F6 (low): accepted. Fix: named Props types (FT06).
- F7 (low): accepted. Fix: margin with `formatQuantity`; MAPE with a new shared `formatPercent` in `apps/web/src/lib/utils/index.ts` (FD08; fe ownership extended for that helper and its test).
- F8 (low): rejected. The fe ownership was extended for `model-label.ts` and its test in plan commit `b7a454266` on `feature/forecast-model-switch-margin`; the fe branch carries the plan of the fork SHA.
